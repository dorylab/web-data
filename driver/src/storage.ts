import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { access, link, lstat, mkdir, open, readdir, realpath, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import {
    adapters,
    isOperation,
    displayedRows,
    type HistoryPage,
    type RecordRow,
    type RequestSpec,
    type Summary,
} from '../../shared/model.ts';
import { FailureCode, normalize, object, parseRequest } from './adapters.ts';

const pattern = /^([a-z0-9-]+)_\d{8}T\d{9}Z_[a-f0-9-]{36}$/;
const stamp = (time: string) => time.replace(/[-:.]/g, '');
const maxBytes = 3 * 1024 * 1024;

async function readJson(path: string, signal: AbortSignal) {
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
        const info = await file.stat();
        if (!info.isFile() || info.size > maxBytes || info.nlink !== 1) throw new FailureCode('storage');
        return JSON.parse(await file.readFile({ encoding: 'utf8', signal })) as unknown;
    } finally {
        await file.close();
    }
}
async function atomic(dir: string, name: string, data: string, signal: AbortSignal) {
    signal.throwIfAborted();
    const temp = join(dir, '.' + randomUUID() + '.tmp');
    const file = await open(temp, 'wx', 0o600);
    try {
        try {
            await file.writeFile(data, { signal });
            await file.sync();
        } finally {
            await file.close();
        }
        signal.throwIfAborted();
        // Link only a complete file and never replace an existing destination.
        await link(temp, join(dir, name));
    } finally {
        await unlink(temp);
    }
}
function csvCell(value: unknown) {
    let s = String(value ?? '');
    if (typeof value === 'string' && /^(?:\s*[=+@-]|[\t\r\n])/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
}
export function csv(columns: string[], rows: RecordRow[]) {
    return (
        '\uFEFF' +
        [columns, ...rows.map((row) => columns.map((field) => row[field]))].map((cells) => cells.map(csvCell).join(',')).join('\r\n') +
        '\r\n'
    );
}
export class Store {
    constructor(
        readonly root: string,
        readonly partition?: 'live' | 'sample',
    ) {}
    async folder(kind: 'snapshots' | 'exports', create: boolean) {
        let dir = this.root;
        if ((await realpath(dir)) !== dir) throw new FailureCode('storage');
        for (const segment of ['opencli-studio', ...(this.partition ? [this.partition] : []), kind]) {
            dir = join(dir, segment);
            if (create)
                await mkdir(dir, { mode: 0o700 }).catch((e) => {
                    if (e.code !== 'EEXIST') throw e;
                });
            const info = await lstat(dir).catch((e) => {
                if (e.code !== 'ENOENT') throw e;
            });
            if (!info && !create) return null;
            if (!info?.isDirectory() || (await realpath(dir)) !== dir) throw new FailureCode('storage');
        }
        return dir;
    }
    async verify() {
        await access(this.root, constants.R_OK | constants.X_OK);
        await this.folder('snapshots', false);
    }
    async save(request: RequestSpec, data: unknown, signal: AbortSignal, hasMore?: boolean): Promise<Summary> {
        const createdAt = new Date().toISOString();
        const { columns, rows } = normalize(request, data, createdAt);
        const id = request.operation + '_' + stamp(createdAt) + '_' + randomUUID();
        const summary = { id, createdAt, request, count: rows.length, columns, hasMore };
        const body = JSON.stringify({ ...summary, rows });
        if (Buffer.byteLength(body) > maxBytes) throw new FailureCode('large');
        const dir = await this.folder('snapshots', true);
        if (!dir) throw new FailureCode('storage');
        await atomic(dir, id + '.json', body, signal);
        return summary;
    }
    async read(id: unknown, signal: AbortSignal) {
        if (typeof id !== 'string' || !isOperation(pattern.exec(id)?.[1])) throw new FailureCode('invalid');
        const dir = await this.folder('snapshots', false);
        if (!dir) throw new FailureCode('storage');
        const raw = await readJson(join(dir, id + '.json'), signal);
        if (!object(raw) || raw.id !== id || typeof raw.createdAt !== 'string' || !Number.isFinite(Date.parse(raw.createdAt)))
            throw new FailureCode('storage');
        const request = parseRequest(raw.request);
        const { createdAt } = raw;
        const fields: readonly string[] = adapters[request.operation].fields;
        const columns = raw.columns;
        if (
            !id.startsWith(request.operation + '_' + stamp(createdAt) + '_') ||
            !Array.isArray(columns) ||
            !columns.includes(adapters[request.operation].primary) ||
            columns.some((k) => !fields.includes(k)) ||
            new Set(columns).size !== columns.length
        )
            throw new FailureCode('storage');
        const { rows } = normalize(request, raw.rows, createdAt);
        if (
            !Array.isArray(raw.rows) ||
            raw.rows.length !== rows.length ||
            raw.count !== rows.length ||
            rows.some((row) => Object.keys(row).some((k) => !columns.includes(k)))
        )
            throw new FailureCode('storage');
        const summary: Summary = { id, createdAt, request, count: rows.length, columns };
        if (typeof raw.hasMore === 'boolean') summary.hasMore = raw.hasMore;
        return { summary, rows };
    }
    async history(signal: AbortSignal): Promise<HistoryPage> {
        const items: Summary[] = [];
        const dir = await this.folder('snapshots', false);
        let skipped = 0;
        if (dir) {
            const files = (await readdir(dir)).filter((name) => name.endsWith('.json'));
            for (let i = 0; i < files.length; i += 8) {
                signal.throwIfAborted();
                await Promise.all(
                    files.slice(i, i + 8).map(async (name) => {
                        try {
                            items.push((await this.read(name.slice(0, -5), signal)).summary);
                        } catch {
                            signal.throwIfAborted();
                            skipped++;
                        }
                    }),
                );
            }
            items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        }
        return { items, skipped };
    }
    async export(args: RecordRow, signal: AbortSignal) {
        const { id, format, filter, sort } = args;
        const { summary, rows } = await this.read(id, signal);
        if ((format !== 'csv' && format !== 'json') || typeof filter !== 'string' || filter.length > 500) throw new FailureCode('invalid');
        let order;
        if (sort != null) {
            if (!object(sort) || typeof sort.key !== 'string' || !summary.columns.includes(sort.key) || typeof sort.desc !== 'boolean')
                throw new FailureCode('invalid');
            order = { key: sort.key, desc: sort.desc };
        }
        const result = displayedRows(rows, filter, order);
        const name = summary.request.operation + '-' + stamp(new Date().toISOString()) + '-' + randomUUID().slice(0, 8) + '.' + format;
        const dir = await this.folder('exports', true);
        if (!dir) throw new FailureCode('storage');
        await atomic(dir, name, format === 'csv' ? csv(summary.columns, result) : JSON.stringify(result, null, 2), signal);
        return { name, count: result.length, ...(this.partition ? { folder: 'opencli-studio/' + this.partition + '/exports' } : {}) };
    }
}
