import { mkdtemp, readFile, realpath, rm, symlink, writeFile, readdir, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { hello, open, test as probe } from '../../driver/src/index.ts';
import * as cli from '../../driver/src/cli.ts';
import { argv, parseRequest, normalize, FailureCode } from '../../driver/src/adapters.ts';
import { Store, csv } from '../../driver/src/storage.ts';
import { defaults, operations, type Reply, type Summary } from '../../shared/model.ts';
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
    const reply = (await db.invoke!({ method: 'collect', args: defaults('hackernews-top') }, signal)) as Reply<Summary>;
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
test('the four adapters have distinct commands and preserve the declared site fields', () => {
    for (const operation of operations) {
        const spec = parseRequest({ ...defaults(operation), query: 'database && echo foo' });
        const rows = operation === 'bilibili-search' ? samples.video : samples[operation];
        expect(normalize(spec, rows, new Date().toISOString()).rows).toEqual(rows);
        expect(argv(spec).slice(0, 2)).toEqual(operation.split('-'));
        if (spec.operation === 'bilibili-search') {
            expect(argv(spec)).toEqual(['bilibili', 'search', 'database && echo foo', '--type', 'video', '--page', '1', '--limit', '20']);
            expect(normalize({ ...spec, days: 7 }, rows, new Date(1720000000 * 1000).toISOString()).rows).toEqual(rows.slice(1));
            expect(normalize({ ...spec, type: 'user' }, samples.user, new Date().toISOString()).rows).toEqual(samples.user);
        }
    }
    for (const invalid of [
        { operation: 'browser', limit: 5 },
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
    expect(execute).toHaveBeenCalledWith(defaults('zhihu-hot'), expect.anything(), endpoint);
    execute.mockResolvedValue([]);
    expect(await db.invoke!(call, signal, context)).toEqual({ ok: false, error: 'login' });
    expect(await db.listTables!({}, signal)).toHaveLength(1);
    await db.close();
});
