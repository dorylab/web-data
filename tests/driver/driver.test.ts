import { mkdtemp, readFile, realpath, rm, symlink, writeFile, readdir, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { hello, open, test as probe } from '../../driver/src/index.ts';
import * as cli from '../../driver/src/cli.ts';
import { argv, parseRequest, normalize, FailureCode } from '../../driver/src/adapters.ts';
import { Store, csv } from '../../driver/src/storage.ts';
import { adapters, defaults, operations, siteOrder, type Reply, type Summary } from '../../shared/model.ts';
import definition from '../../dory.manifest.json';
import samples from '../../fixtures/data/samples.json';

const signal = new AbortController().signal;
let directory: string;
beforeEach(async () => {
    directory = await realpath(await mkdtemp(join(tmpdir(), 'opencli-test-')));
});
afterEach(async () => {
    vi.restoreAllMocks();
    await rm(directory, { force: true, recursive: true });
});

test('driver handshake, collection, reopening without CLI, Explorer and export', async () => {
    expect(await hello()).toMatchObject({ protocolVersion: 1, methods: definition.driver.methods });
    await probe({ directory }, signal);
    const db = await open({ directory }, signal);
    const execute = vi.spyOn(cli, 'execute').mockResolvedValue(samples['hackernews-top']);
    const reply = (await db.invoke!({ method: 'collect', args: { ...defaults('hackernews-top'), limit: 20 } }, signal)) as Reply<Summary>;
    if (!reply.ok) throw Error(reply.error);
    const table = reply.data.id;
    expect(reply.data.count).toBe(20);
    await db.close();
    execute.mockRejectedValue(new FailureCode('missing'));
    const again = await open({ directory }, signal);
    expect(await again.listTables!({}, signal)).toEqual([table]);
    expect(await again.describeTable!({ table }, signal)).toContainEqual({ name: 'score', type: 'NUMBER', nullable: false });
    expect(await again.scan!({ table, columns: ['id'], offset: 10, limit: 2 }, signal)).toEqual({
        rows: [{ id: 1010 }, { id: 1011 }],
        total: 20,
        nextOffset: 12,
        hasMore: true,
    });
    await expect(again.scan!({ table, columns: ['bad'], offset: 0, limit: 1 }, signal)).rejects.toThrow();
    const args = { id: table, format: 'json', filter: 'pixel', sort: { key: 'score', desc: false } };
    expect(await again.invoke!({ method: 'exportSnapshot', args }, signal)).toMatchObject({ ok: true, data: { count: 4 } });
    const folder = join(directory, 'opencli-studio/exports');
    expect(JSON.parse(await readFile(join(folder, (await readdir(folder))[0]), 'utf8'))).toEqual(
        samples['hackernews-top'].filter((row) => row.author === 'pixel').reverse(),
    );
    expect(await again.invoke!({ method: 'collect', args: { ...defaults('zhihu-hot'), mode: 'chrome' } }, signal)).toEqual({
        ok: false,
        error: 'missing',
    });
    expect(await again.listTables!({}, signal)).toEqual([table]);
    await again.close();
});
test('every adapter round-trips its own fields and filters, including empty snapshots', async () => {
    const store = new Store(directory);
    expect(operations).toHaveLength(16);
    expect(new Set(siteOrder('zh'))).toEqual(new Set(operations.map((key) => adapters[key].site)));
    for (const operation of operations) {
        const draft = { ...defaults(operation), limit: 20 };
        const spec = parseRequest(
            operation === 'arxiv-search' || operation === 'stackoverflow-search'
                ? { ...draft, params: { query: 'SQL joins' } }
                : { ...draft, query: 'database && echo foo' },
        );
        const rows = operation === 'bilibili-search' ? samples.video : samples[operation];
        expect(normalize(spec, rows, new Date().toISOString()).rows).toEqual(rows);
        expect(argv(spec).slice(0, 2)).toEqual([adapters[operation].site, adapters[operation].command]);
        const saved = await store.save(spec, rows, signal);
        const empty = await store.save(spec, [], signal);
        expect((await store.read(empty.id, signal)).summary.columns).toContain(adapters[operation].primary);
        const read = await store.read(saved.id, signal);
        expect(read.rows).toEqual(rows);
        expect(read.summary.request).toEqual(spec);
        const output = await store.export({ id: saved.id, format: 'json', filter: '', sort: null }, signal);
        expect(output.count).toBe(rows.length);
        expect(() => parseRequest({ ...spec, limit: adapters[operation].max + 1 })).toThrow('invalid');
        if (spec.operation === 'bilibili-search') {
            expect(argv(spec)).toEqual(['bilibili', 'search', 'database && echo foo', '--type', 'video', '--page', '1', '--limit', '20']);
            expect(normalize({ ...spec, days: 7 }, rows, new Date(1720000000 * 1000).toISOString()).rows).toEqual(rows.slice(1));
            expect(normalize({ ...spec, type: 'user' }, samples.user, new Date().toISOString()).rows).toEqual(samples.user);
        }
    }
    for (const invalid of [
        { operation: 'browser', limit: 5 },
        { operation: 'constructor', limit: 1 },
        { ...defaults('github-trending-repos'), params: { since: 'yearly' } },
        { ...defaults('hf-datasets'), params: { pipeline: 'text-generation' } },
        { ...defaults('hf-models'), params: { search: '--help' } },
        { ...defaults('hf-top'), params: { period: 'all' } },
        { ...defaults('arxiv-recent'), params: { category: 'cs.AI&limit=1' } },
        { ...defaults('arxiv-search'), params: { query: '  ' } },
        { ...defaults('stackoverflow-search'), params: { query: '-h' } },
        { ...defaults('juejin-hot'), params: { channel: 'unknown' } },
        { operation: 'zhihu-hot', limit: -1 },
        { operation: 'bilibili-hot', limit: 51 },
        { ...defaults('bilibili-search'), query: ' --help' },
    ])
        expect(() => parseRequest(invalid)).toThrow('invalid');
    expect(() => normalize(defaults('hackernews-top'), [null], '')).toThrow('response');
});
test('empty snapshots remain readable, malformed snapshots and links are isolated', async () => {
    const store = new Store(directory);
    const item = await store.save(defaults('zhihu-hot'), [], signal);
    const folder = join(directory, 'opencli-studio/snapshots');
    await writeFile(join(folder, 'broken.json'), 'not json');
    await symlink(join(folder, item.id + '.json'), join(folder, item.id.slice(0, -36) + 'a'.repeat(36) + '.json'));
    expect(await store.history(signal)).toEqual({ items: [item], skipped: 2 });
    await expect(store.read('../secret', signal)).rejects.toThrow('invalid');
    await symlink(directory, join(directory, 'opencli-studio/exports'));
    await expect(store.export({ id: item.id, format: 'csv', filter: '' }, signal)).rejects.toThrow('storage');
    await expect(store.export({ id: item.id, format: '../test', filter: '' }, signal)).rejects.toThrow('invalid');
    await expect(store.save(defaults('zhihu-hot'), [], AbortSignal.abort())).rejects.toThrow();
    expect((await store.history(signal)).items.length).toBe(1);
});
test('symlinked parent fails before writing anything', async () => {
    await mkdir(join(directory, 'outside'));
    await symlink(join(directory, 'outside'), join(directory, 'opencli-studio'));
    await expect(probe({ directory }, signal)).rejects.toThrow();
    expect(await readdir(join(directory, 'outside'))).toEqual([]);
});
test('CSV quotes text, neutralizes formulas and preserves numbers', () => {
    expect(csv(['a', 'b', 'c'], [{ a: '中文,"test"\n', b: '=SUM(A1)', c: -12 }])).toBe(
        '\uFEFF"a","b","c"\r\n"中文,""test""\n","\'=SUM(A1)","-12"\r\n',
    );
});
test('CLI uses structured output, timeout, abort and bounded stdout', async () => {
    const reply = await cli.run(
        process.execPath,
        ['-e', 'console.log(JSON.stringify({ok:true,data:[{title:process.argv[1]}]}))', 'a;b'],
        signal,
    );
    expect(cli.decode(reply)).toEqual([{ title: 'a;b' }]);
    expect(cli.decode({ status: 66, stdout: '' })).toEqual([]);
    for (const [status, code] of [
        [69, 'bridge'],
        [77, 'login'],
        [75, 'timeout'],
        [78, 'incompatible'],
        [0, 'response'],
    ] as const)
        expect(() => cli.decode({ status, stdout: 'bad' })).toThrow(code);
    await expect(cli.run(process.execPath, ['-e', 'setTimeout(()=>{},5000)'], signal, 10)).rejects.toThrow('timeout');
    const controller = new AbortController();
    const active = cli.run(process.execPath, ['-e', 'setTimeout(()=>{},5000)'], controller.signal);
    controller.abort();
    await expect(active).rejects.toThrow('cancelled');
    await expect(cli.run(process.execPath, ['-e', 'console.log("a".repeat(2300000))'], signal)).rejects.toThrow('large');
});

test('only a matching host session can select an embedded browser endpoint', async () => {
    const db = await open({ directory }, signal);
    const execute = vi.spyOn(cli, 'execute').mockResolvedValue(samples['zhihu-hot']);
    const endpoint = 'ws+unix:///tmp/dory-page-Abc123/channel:/12345678-1234-1234-1234-123456789012';
    const args = { ...defaults('zhihu-hot'), site: 'zhihu', endpoint };
    const call = { method: 'collectWithBrowser', args };
    const denied = { ok: false, error: 'upgradeHost' };
    expect(await db.invoke!(call, signal)).toEqual(denied);
    expect(await db.invoke!({ method: 'collect', args }, signal)).toEqual(denied);
    expect(await db.invoke!(call, signal, { browser: { site: 'bilibili', endpoint } })).toEqual(denied);
    expect(await db.invoke!(call, signal, { browser: { site: 'zhihu', endpoint: 'ws://localhost' } })).toEqual(denied);
    expect(execute).not.toHaveBeenCalled();
    const context = { browser: { site: 'zhihu', endpoint } };
    const result = await db.invoke!(call, signal, context);
    expect(result).toMatchObject({ ok: true });
    expect(JSON.stringify(result)).not.toContain(endpoint);
    expect(execute).toHaveBeenCalledWith({ ...defaults('zhihu-hot'), limit: 11 }, expect.anything(), endpoint);
    execute.mockResolvedValue([]);
    expect(await db.invoke!(call, signal, context)).toEqual({ ok: false, error: 'login' });
    expect(await db.listTables!({}, signal)).toHaveLength(1);
    await db.close();
});

test('public operations pass only declared arguments and keep search terms inside a single parameter', () => {
    function args(operation: string, params: Record<string, string>) {
        return argv(parseRequest({ operation, params, limit: 3 }));
    }
    expect(args('github-trending-repos', { since: 'weekly', language: 'c++' })).toEqual([
        'github-trending',
        'repos',
        '--since',
        'weekly',
        '--language',
        'c++',
        '--limit',
        '3',
    ]);
    expect(args('hf-models', { sort: 'likes', search: 'small', pipeline: 'text-generation' })).toEqual([
        'hf',
        'models',
        '--search',
        'small',
        '--sort',
        'likes',
        '--pipeline',
        'text-generation',
        '--limit',
        '3',
    ]);
    expect(args('arxiv-recent', {})).toEqual(['arxiv', 'recent', 'cs.AI', '--limit', '3']);
    expect(args('stackoverflow-search', { query: 'C++ & SQL#' })).toEqual([
        'stackoverflow',
        'search',
        'C%2B%2B%20%26%20SQL%23',
        '--limit',
        '3',
    ]);
    expect(args('juejin-hot', { channel: 'ai' })).toEqual(['juejin', 'hot', '--category', 'ai', '--limit', '3']);
    expect(() => normalize(defaults('github-trending-repos'), [{ title: 'unexpected' }], '')).toThrow('response');
    expect(() => normalize(defaults('producthunt-today'), [{ name: 'demo', author: {} }], '')).toThrow('response');
});

test('only Desktop dev switches modes, separates snapshots and rejects stale collection requests', async () => {
    await writeFile(join(directory, 'samples.json'), JSON.stringify(samples));
    const setMode = vi.fn();
    const development = { sampleDirectory: directory, mode: 'sample' as const, setMode };
    const db = await open({ directory, development }, signal);
    const args = { ...defaults('zhihu-hot'), limit: 20 };
    const invoke = (method: string, params: Record<string, unknown> = {}) => db.invoke!({ method, args: params }, signal);
    const execute = vi.spyOn(cli, 'execute').mockResolvedValue(
        Array.from({ length: 20 }, (_, i) => ({
            rank: i + 1,
            title: 'Question ' + i,
            url: 'https://www.zhihu.com/question/' + (100 + i),
        })),
    );
    expect(await invoke('setDataMode', { mode: 'sample' })).toMatchObject({ ok: true, data: { debugMode: 'sample' } });
    expect(await invoke('collect', { ...args, dataMode: 'sample' })).toMatchObject({ ok: true, data: { count: 3 } });
    const [sample] = await db.listTables!({}, signal);
    expect(await invoke('setDataMode', { mode: 'live' })).toMatchObject({ ok: true, data: { debugMode: 'live', items: [] } });
    expect(setMode).toHaveBeenCalledWith('live');
    await expect(db.scan!({ table: sample, offset: 0, limit: 50 }, signal)).rejects.toThrow();
    await expect(invoke('snapshotRows', { table: sample })).rejects.toThrow();
    expect(await invoke('collect', { ...args, mode: 'chrome', dataMode: 'sample' })).toMatchObject({ ok: false, error: 'invalid' });
    expect(execute).not.toHaveBeenCalled();
    expect(await invoke('collect', { ...args, mode: 'chrome', dataMode: 'live' })).toMatchObject({ ok: true, data: { count: 20 } });
    const [live] = await db.listTables!({}, signal);
    const page = await db.scan!({ table: live, offset: 0, limit: 50 }, signal);
    expect(page.rows[0].url).toBe('https://www.zhihu.com/question/100');
    expect(await invoke('setDataMode', { mode: 'sample' })).toMatchObject({
        ok: true,
        data: { debugMode: 'sample', items: [{ id: sample }] },
    });
    await expect(db.scan!({ table: live, offset: 0, limit: 50 }, signal)).rejects.toThrow();
    await expect(invoke('describeMetadata', { table: live })).rejects.toThrow();
    expect(await invoke('setDataMode', { mode: 'other' })).toMatchObject({ ok: false, error: 'invalid' });
    await db.close();
    const installed = await open({ directory }, signal);
    expect(await installed.invoke!({ method: 'setDataMode', args: { mode: 'live' } }, signal)).toEqual({ ok: false, error: 'invalid' });
    await installed.close();
});

test('Desktop uses live OpenCLI with isolated history and saves only the requested page', async () => {
    const original = await new Store(directory).save(defaults('hackernews-top'), samples['hackernews-top'], signal);
    const development = { sampleDirectory: directory, mode: 'sample' as const, setMode: vi.fn() };
    const db = await open({ directory, development }, signal);
    const execute = vi.spyOn(cli, 'execute').mockImplementation(async ({ limit }) => samples['hackernews-top'].slice(0, limit));
    const args = { ...defaults('hackernews-top'), dataMode: 'live' };
    const invoke = (params: Record<string, unknown>) => db.invoke!({ method: 'collect', args: params }, signal) as Promise<Reply<Summary>>;
    expect(await db.invoke!({ method: 'listSnapshots', args: {} }, signal)).toMatchObject({
        ok: true,
        data: { debugMode: 'live', sample: false, items: [] },
    });
    await expect(db.scan!({ table: original.id, offset: 0, limit: 10 }, signal)).rejects.toThrow();
    expect(await invoke({ ...args, dataMode: 'sample' })).toEqual({ ok: false, error: 'invalid' });
    expect(execute).not.toHaveBeenCalled();
    const first = await invoke(args);
    expect(first).toMatchObject({ ok: true, data: { count: 10, hasMore: true } });
    const second = await invoke({ ...args, page: 2 });
    if (!second.ok) throw Error(second.error);
    expect(second.data).toMatchObject({ count: 10, hasMore: false, request: { page: 2, limit: 10 } });
    expect(execute.mock.calls.map(([spec]) => spec.limit)).toEqual([11, 21]);
    const page = await db.scan!({ table: second.data.id, offset: 0, limit: 50 }, signal);
    expect(page.rows).toEqual(samples['hackernews-top'].slice(10));
    expect(await db.invoke!({ method: 'listSnapshots', args: {} }, signal)).toMatchObject({
        data: { items: expect.arrayContaining([second.data]) },
    });
    await db.close();
});

test('GitHub Trending caps expanded requests, preserves the query and stops at a partial page', async () => {
    const db = await open({ directory }, signal);
    const execute = vi
        .spyOn(cli, 'execute')
        .mockImplementation(async ({ limit }) => Array.from({ length: Math.min(limit, 25) }, (_, i) => ({ repo: 'repo/' + i })));
    const args = { operation: 'github-trending-repos', params: { since: 'monthly', language: 'Rust' }, limit: 10 };
    const collect = (page: number) => db.invoke!({ method: 'collect', args: { ...args, page } }, signal);
    expect(await collect(3)).toMatchObject({ data: { count: 5, hasMore: false, request: { ...args, page: 3 } } });
    expect(argv(execute.mock.calls[0][0])).toEqual([
        'github-trending',
        'repos',
        '--since',
        'monthly',
        '--language',
        'Rust',
        '--limit',
        '25',
    ]);
    for (const page of [0, 4, 1.2, -1]) expect(await collect(page)).toEqual({ ok: false, error: 'invalid' });
    expect(execute).toHaveBeenCalledTimes(1);
    await db.close();
});

test('Work reads immutable or latest matching snapshots without a browser, with bounded cross-session continuation', async () => {
    const store = new Store(directory);
    const request = { ...defaults('hackernews-top'), limit: 20 };
    const sample = samples['hackernews-top'];
    const { id: table } = await store.save(request, sample, signal);
    const execute = vi.spyOn(cli, 'execute').mockRejectedValue(new Error('must not collect'));
    const { tableMetadataSchema, tableResultSchema } = await import('@getdory/app-protocol');
    async function invoke(method: string, extra: Record<string, unknown> = {}) {
        const db = await open({ directory }, signal);
        try {
            return await db.invoke!({ method, args: { table, ...extra } }, signal);
        } finally {
            await db.close();
        }
    }
    const read = async (extra: Record<string, unknown> = {}) => tableResultSchema.parse(await invoke('snapshotRows', extra));
    expect(definition.driver.reads.map((r) => r.method)).toEqual(['describeMetadata', 'snapshotRows']);
    const metadata = tableMetadataSchema.parse(await invoke('describeMetadata'));
    expect(metadata.origin).toBe('sampled');
    expect(metadata.columns.find((c) => c.name === 'score')?.type).toBe('NUMBER');
    const options = { columns: ['title', 'score'], pageSize: 10, latest: true };
    const first = await read(options);
    expect(first.scope).toBe('partial');
    expect(first.page?.total).toBe(20);
    const doryPage = { cursor: first.page?.nextCursor, version: first.version };
    const last = await read({ ...options, doryPage });
    expect(last.page?.offset).toBe(10);
    expect(last.page?.nextCursor).toBeUndefined();
    expect([...first.rows, ...last.rows].map((row) => row.title)).toEqual(sample.map((row) => row.title));
    await expect(read({ ...options, columns: ['id'], doryPage })).rejects.toThrow();
    await expect(read({ columns: ['no-such-column'] })).rejects.toThrow();
    await expect(read({ pageSize: 51 })).rejects.toThrow();
    await expect(read({ collect: true })).rejects.toThrow();
    const empty = await read({ columns: ['title'], filter: 'missing-unique-string' });
    expect(empty.rows).toEqual([]);
    expect(empty.columns.map((c) => c.name)).toEqual(['title']);
    await store.save(
        request,
        sample.map((row) => ({ ...row, score: 99 })),
        signal,
    );
    await store.save({ ...request, limit: 1 }, sample, signal);
    await expect(read({ ...options, doryPage })).rejects.toThrow('SNAPSHOT_CHANGED');
    const fresh = await read({ latest: true });
    expect(fresh.scope).toBe('complete');
    expect(fresh.rows).toHaveLength(20);
    expect(fresh.rows[0]?.score).toBe(99);
    expect(fresh.replayable).toBe(true);
    expect((await read()).rows[0]?.score).toBe(sample[0]?.score);
    expect(execute).not.toHaveBeenCalled();
});
