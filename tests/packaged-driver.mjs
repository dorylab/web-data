// Smoke-test our own CI build without a global CLI, browser profile or live site.
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { samples } from './packaged-public.mjs';
import { verifyBrowser } from './packaged-browser.mjs';
import { resolveProjectManifest } from '@getdory/app-protocol';
import definition from '../dory.manifest.json' with { type: 'json' };

const local = process.argv.includes('--local');
const manifest = resolveProjectManifest(definition);
if (local) {
    manifest.id = 'local.opencli-studio';
    manifest.driver.id = 'local-opencli-studio';
    manifest.publisher = 'local';
}

const root = await mkdtemp(join(tmpdir(), 'opencli-package-'));
try {
    const archive = `dist/${local ? 'local/' : ''}${manifest.id}-${manifest.version}-darwin-${process.arch}.doryapp`;
    childProcess.execFileSync('tar', ['-xf', archive, '-C', root]);
    const installed = JSON.parse(await readFile(join(root, 'dory.manifest.json'), 'utf8'));
    assert.deepEqual(installed, manifest);
    assert.equal(installed.workspace.standalone, true);
    assert.deepEqual(JSON.parse(await readFile(join(root, 'assets/dory-target.json'), 'utf8')), { platform: 'darwin', arch: 'arm64' });
    const preload = join(root, 'fixture.mjs');
    await writeFile(
        preload,
        `
        import { publicResponse } from ${JSON.stringify(new URL('./packaged-public.mjs', import.meta.url).href)};
        process.versions.electron ??= 'test';
        globalThis.fetch = async uri => {
            if (String(uri).includes('/topstories')) return Response.json([10]);
            if (String(uri).includes('/item/10')) return Response.json({ id: 10, title: 'Fixture', score: 1, by: 'reader', descendants: 2 });
            return publicResponse(new URL(uri.url ?? uri));
        };
    `,
    );
    process.versions.electron ??= 'test';
    const spawn = childProcess.spawn;
    childProcess.spawn = (file, args, options) => {
        assert.equal(file, process.execPath);
        assert.equal(options.env.ELECTRON_RUN_AS_NODE, '1');
        return spawn(file, ['--import', preload, ...args], {
            ...options,
            env: { ...options.env, HOME: root, PATH: '', OPENCLI_CONFIG_DIR: join(root, 'config') },
        });
    };
    const { open } = createRequire(import.meta.url)(join(root, manifest.driver.entry));
    const directory = join(root, 'snapshots');
    await mkdir(directory);
    const signal = new AbortController().signal;
    const connection = await open({ directory }, signal);
    try {
        const reply = await connection.invoke({ method: 'collect', args: { operation: 'hackernews-top', limit: 1 } }, signal);
        assert.equal(reply.ok, true, reply.error);
        const result = await connection.scan({ table: reply.data.id, offset: 0, limit: 1 }, signal);
        assert.equal(result.rows[0].title, 'Fixture');
        const args = { table: reply.data.id };
        const fields = await connection.invoke({ method: 'describeMetadata', args }, signal);
        assert.equal(fields.origin, 'sampled');
        const snapshot = await connection.invoke({ method: 'snapshotRows', args }, signal);
        assert.equal(snapshot.kind, 'dory.table.v1');
        assert.equal(snapshot.scope, 'complete');
        assert.equal(snapshot.rows[0].title, 'Fixture');
        assert.equal(snapshot.replayable, true);
        for (const [operation, params, column, expected] of samples) {
            const snapshot = await connection.invoke({ method: 'collect', args: { operation, params, limit: 3 } }, signal);
            assert.equal(snapshot.ok, true, operation + ' ' + snapshot.error);
            const page = await connection.scan({ table: snapshot.data.id, offset: 0, limit: 1 }, signal);
            assert.equal(page.rows[0]?.[column], expected, operation);
        }
        const trending = { operation: 'github-trending-repos', params: { since: 'daily', language: 'go' }, limit: 10 };
        const first = await connection.invoke({ method: 'collect', args: trending }, signal);
        assert.equal(first.data.count, 10);
        assert.equal(first.data.hasMore, true);
        const second = await connection.invoke({ method: 'collect', args: { ...trending, page: 2 } }, signal);
        assert.equal(second.data.count, 1);
        assert.equal(second.data.hasMore, false);
        const last = await connection.scan({ table: second.data.id, offset: 0, limit: 10 }, signal);
        assert.equal(last.rows[0].repo, 'labs/go10');
        assert.equal(last.rows[0].rank, 11);
        await verifyBrowser(join(root, manifest.driver.entry), connection, signal, installed.driver.browserSites);
    } finally {
        await connection.close();
    }
} finally {
    await rm(root, { recursive: true, force: true });
}
