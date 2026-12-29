import { readFile, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { AppDriver, Features } from '@getdory/app-protocol';
import { adapters, collectionWindow, type RequestSpec } from '../../shared/model.ts';
import { FailureCode, parseRequest } from './adapters.ts';
import { environment, execute } from './cli.ts';
import { describeSnapshot, readSnapshot } from './analysis.ts';
import { Store } from './storage.ts';

const features: Features = {
    capabilities: ['catalog.list', 'schema.read', 'data.scan'],
    methods: [
        'checkEnvironment',
        'collect',
        'listSnapshots',
        'exportSnapshot',
        'browserSession',
        'collectWithBrowser',
        'setDataMode',
        'describeMetadata',
        'snapshotRows',
    ],
};
export const hello: AppDriver['hello'] = () => ({ protocolVersion: 1, ...features });
export const test: AppDriver['test'] = async ({ directory }, signal) => {
    signal.throwIfAborted();
    await new Store(await realpath(directory)).verify();
};
export const open: AppDriver['open'] = async ({ directory, development }, signal) => {
    const root = await realpath(directory);
    const fixtures = development?.sampleDirectory ?? resolve('fixtures/data');
    const defaultDirectory = root === fixtures;
    // Desktop starts live. Keep setDataMode for older development clients,
    // while the browser preview stays offline and installed apps stay live.
    let demo = !development && defaultDirectory;
    // Keep CLI-selected real directories and the existing fixture history intact.
    // Only the alternate mode gets a subdirectory, never visible to browser preview.
    function storage(sample: boolean) {
        return new Store(root, sample === defaultDirectory ? undefined : sample ? 'sample' : 'live');
    }
    let store = storage(demo);
    await store.verify();
    signal.throwIfAborted();
    async function history(source: Store, sample: boolean, signal: AbortSignal) {
        return { ...(await source.history(signal)), sample, ...(development ? { debugMode: sample ? 'sample' : 'live' } : {}) };
    }
    const lifetime = new AbortController();
    let running = false;
    async function sample(request: RequestSpec, signal: AbortSignal) {
        const data = JSON.parse(await readFile(join(fixtures, 'samples.json'), { encoding: 'utf8', signal }));
        if (request.operation !== 'bilibili-search') return data[request.operation];
        const key = request.page === 1 ? request.type : `${request.type}-${request.page}`;
        return data[key] ?? [];
    }
    return {
        capabilities: () => features,
        async listTables(_, signal) {
            return (await store.history(signal)).items.map((row) => row.id);
        },
        async describeTable({ table }, signal) {
            return describeSnapshot(await store.read(table, signal));
        },
        async scan({ table, columns, offset, limit }, signal) {
            const { summary, rows } = await store.read(table, signal);
            const fields = columns ?? summary.columns;
            if (fields.some((key) => !summary.columns.includes(key))) throw Error('INVALID_REQUEST');
            const page = rows.slice(offset, offset + limit).map((row) => Object.fromEntries(fields.map((key) => [key, row[key] ?? null])));
            const nextOffset = offset + page.length;
            return { rows: page, nextOffset, hasMore: nextOffset < rows.length, total: rows.length };
        },
        async invoke({ method, args }, requestSignal, context) {
            const signal = AbortSignal.any([lifetime.signal, requestSignal]);
            if (method === 'describeMetadata' || method === 'snapshotRows') return readSnapshot(store, method, args, signal);
            try {
                signal.throwIfAborted();
                switch (method) {
                    case 'browserSession':
                        // An older host or preview has no isolated Chromium service.
                        return args.action === 'status' ? { ok: true, data: { available: false } } : { ok: false, error: 'upgradeHost' };
                    case 'checkEnvironment':
                        return {
                            ok: true,
                            data: demo ? { version: null, bridge: null, demo: true } : await environment(signal, args.mode === 'chrome'),
                        };
                    case 'listSnapshots':
                        return { ok: true, data: await history(store, demo, signal) };
                    case 'setDataMode': {
                        if (!development || (args.mode !== 'sample' && args.mode !== 'live')) throw new FailureCode('invalid');
                        if (running) throw new FailureCode('busy');
                        running = true;
                        try {
                            const sample = args.mode === 'sample';
                            const next = storage(sample);
                            await next.verify();
                            const data = await history(next, sample, signal);
                            signal.throwIfAborted();
                            development.setMode(args.mode);
                            store = next;
                            demo = sample;
                            return { ok: true, data };
                        } finally {
                            running = false;
                        }
                    }
                    case 'exportSnapshot':
                        return { ok: true, data: await store.export(args, signal) };
                    case 'collectWithBrowser':
                    case 'collect': {
                        if (running) throw new FailureCode('busy');
                        if (development && args.dataMode !== (demo ? 'sample' : 'live')) throw new FailureCode('invalid');
                        const request = parseRequest(args);
                        const adapter = adapters[request.operation];
                        const embedded = method === 'collectWithBrowser';
                        if (embedded && (!adapter.browser || adapter.site !== args.site)) throw new FailureCode('invalid');
                        const browser = context?.browser;
                        if (
                            !demo &&
                            embedded &&
                            (browser?.site !== adapter.site ||
                                !/^ws\+unix:\/\/\/tmp\/dory-page-[a-zA-Z0-9]+\/channel:\/[a-f0-9-]{36}$/.test(browser.endpoint))
                        )
                            throw new FailureCode('upgradeHost');
                        if (!demo && adapter.browser && !embedded && args.mode !== 'chrome') throw new FailureCode('upgradeHost');
                        running = true;
                        try {
                            const { offset, fetchLimit, lastPage } = collectionWindow(request);
                            // Re-run the command on each click. Look ahead one row on
                            // bounded lists, but store only this page and its original limit.
                            const data = demo
                                ? await sample(request, signal)
                                : await execute({ ...request, limit: fetchLimit }, signal, embedded ? browser?.endpoint : undefined);
                            if (!Array.isArray(data)) throw new FailureCode('response');
                            // OpenCLI 2.1.0 also returns [] when the Product Hunt feed request fails.
                            if (request.operation === 'producthunt-today' && !data.length) throw new FailureCode('response');
                            // The hot-list adapters map an authentication error to [].
                            if (embedded && request.operation !== 'bilibili-search' && data.length === 0) throw new FailureCode('login');
                            const end = offset + request.limit;
                            const hasMore =
                                (request.page ?? 1) < lastPage &&
                                (request.operation === 'bilibili-search' ? data.length > 0 : data.length > end);
                            return { ok: true, data: await store.save(request, data.slice(offset, end), signal, hasMore) };
                        } finally {
                            running = false;
                        }
                    }
                    default:
                        throw new FailureCode('invalid');
                }
            } catch (e) {
                return { ok: false, error: signal.aborted ? 'cancelled' : e instanceof FailureCode ? e.code : 'storage' };
            }
        },
        close() {
            lifetime.abort();
        },
    };
};
