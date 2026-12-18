import { readFile, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { AppDriver, Features } from '@getdory/app-protocol';
import { adapters, type Reply, type RequestSpec } from '../../shared/model.ts';
import { FailureCode, parseRequest } from './adapters.ts';
import { environment, execute } from './cli.ts';
import { Store } from './storage.ts';

const features: Features = {
    capabilities: ['catalog.list', 'schema.read', 'data.scan'],
    methods: ['checkEnvironment', 'collect', 'listSnapshots', 'exportSnapshot', 'browserSession', 'collectWithBrowser'],
};
export const hello: AppDriver['hello'] = () => ({ protocolVersion: 1, ...features });
export const test: AppDriver['test'] = async ({ directory }, signal) => {
    signal.throwIfAborted();
    await new Store(await realpath(directory)).verify();
};
export const open: AppDriver['open'] = async ({ directory }, signal) => {
    const root = await realpath(directory);
    const store = new Store(root);
    await store.verify();
    signal.throwIfAborted();
    const demo = root === resolve('fixtures/data');
    const lifetime = new AbortController();
    let running = false;
    async function sample(request: RequestSpec, signal: AbortSignal) {
        const data = JSON.parse(await readFile(join(root, 'samples.json'), { encoding: 'utf8', signal }));
        const key = request.operation === 'bilibili-search' ? request.type : request.operation;
        return data[key];
    }
    return {
        capabilities: () => features,
        async listTables(_, signal) {
            return (await store.history(signal)).items.map((row) => row.id);
        },
        async describeTable({ table }, signal) {
            const { summary, rows } = await store.read(table, signal);
            return summary.columns.map((name) => {
                const values = rows.map((row) => row[name]).filter((v) => v != null);
                return {
                    name,
                    type: values.length && values.every((v) => typeof v === 'number') ? 'NUMBER' : 'TEXT',
                    nullable: values.length < rows.length,
                };
            });
        },
        async scan({ table, columns, offset, limit }, signal) {
            const { summary, rows } = await store.read(table, signal);
            const fields = columns ?? summary.columns;
            if (fields.some((key) => !summary.columns.includes(key))) throw Error('INVALID_REQUEST');
            const page = rows.slice(offset, offset + limit).map((row) => Object.fromEntries(fields.map((key) => [key, row[key] ?? null])));
            const nextOffset = offset + page.length;
            return { rows: page, nextOffset, hasMore: nextOffset < rows.length, total: rows.length };
        },
        async invoke({ method, args }, requestSignal, context): Promise<Reply<unknown>> {
            const signal = AbortSignal.any([lifetime.signal, requestSignal]);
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
                        return { ok: true, data: await store.history(signal) };
                    case 'exportSnapshot':
                        return { ok: true, data: await store.export(args, signal) };
                    case 'collectWithBrowser':
                    case 'collect': {
                        if (running) throw new FailureCode('busy');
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
                            const data = demo
                                ? await sample(request, signal)
                                : await execute(request, signal, embedded ? browser?.endpoint : undefined);
                            // OpenCLI 2.1.0 also returns [] when the Product Hunt feed request fails.
                            if (request.operation === 'producthunt-today' && Array.isArray(data) && !data.length)
                                throw new FailureCode('response');
                            // The hot-list adapters map an authentication error to [].
                            if (embedded && request.operation !== 'bilibili-search' && Array.isArray(data) && data.length === 0)
                                throw new FailureCode('login');
                            return { ok: true, data: await store.save(request, data, signal) };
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
