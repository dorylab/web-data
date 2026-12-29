import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mock } from 'node:test';
import { runInNewContext } from 'node:vm';

// Run the shipped commands, substituting only the host's isolated page. No
// external browser, network, real account or Dory checkout is needed in CI.
export async function verifyBrowser(entry, connection, signal, sites) {
    const { CDPBridge } = createRequire(entry)('@jackwener/opencli/browser/cdp');
    const endpoint = 'ws+unix:///tmp/dory-page-Abc123/channel:/12345678-1234-1234-1234-123456789012';
    let reply;
    let location;
    async function fetch(input) {
        const url = new URL(input);
        if (url.pathname === '/x/web-interface/nav') return Response.json({ code: -101, data: { wbi_img: {} } });
        return reply(url);
    }
    const stub = mock.method(CDPBridge.prototype, 'connect', async (options) => {
        assert.equal(options.cdpEndpoint, endpoint);
        return {
            async goto(url) {
                location = new URL(url);
            },
            async evaluate(expression) {
                return runInNewContext(expression, { URL, location, fetch }, { timeout: 1000 });
            },
        };
    });
    async function collect(operation, response, extra = {}) {
        const site = operation.split('-')[0];
        reply = response;
        location = undefined;
        const args = { site, operation, limit: 2, ...extra };
        const result = await connection.invoke({ method: 'collectWithBrowser', args }, signal, { browser: { site, endpoint } });
        assert.equal(location?.href, sites.find((item) => item.id === site).home);
        return result;
    }
    const search = { query: 'hello', days: 0, type: 'video', page: 1 };
    try {
        for (const [operation, body, params, title] of [
            ['bilibili-hot', { data: { list: [{ title: 'Video', owner: { name: 'Fixture' } }] } }, {}, 'Video'],
            ['zhihu-hot', { data: [{ target: { title: 'Question', id: '12' } }] }, {}, 'Question'],
            ['bilibili-search', { data: { result: [{ title: 'Search' }] } }, search, 'Search'],
            ['bilibili-search', { data: { result: [{ uname: 'User' }] } }, { ...search, type: 'user' }, 'User'],
        ]) {
            const result = await collect(operation, () => Response.json(body), params);
            assert.ok(result.ok, result.error);
            const page = await connection.scan({ table: result.data.id, offset: 0, limit: 2 }, signal);
            assert.equal(page.rows[0].title, title);
        }
        const second = await collect(
            'bilibili-search',
            (url) => {
                assert.equal(url.searchParams.get('page'), '2');
                assert.equal(url.searchParams.get('keyword'), 'hello');
                return Response.json({ data: { result: [{ title: 'Second page' }] } });
            },
            { ...search, page: 2 },
        );
        assert.ok(second.ok, second.error);
        assert.equal(second.data.request.page, 2);
        const empty = await collect('bilibili-search', () => Response.json({ data: { result: [] } }), search);
        assert.equal(empty.data.count, 0);
        const before = await connection.listTables({}, signal);
        const malformed = await collect('bilibili-search', () => Response.json({ code: 0, data: null }), search);
        assert.deepEqual(malformed, { ok: false, error: 'response' });
        for (const code of [-101, -111, -403]) {
            const blocked = await collect('bilibili-search', () => Response.json({ code, data: null }), search);
            assert.deepEqual(blocked, { ok: false, error: 'login' });
        }
        for (const status of [401, 403, 412]) {
            const blocked = await collect('zhihu-hot', () => new Response('Sign in', { status }));
            assert.deepEqual(blocked, { ok: false, error: 'login' });
        }
        const failed = await collect('bilibili-hot', () => new Response('Unavailable', { status: 503 }));
        assert.deepEqual(failed, { ok: false, error: 'response' });
        assert.deepEqual(await connection.listTables({}, signal), before);
    } finally {
        stub.mock.restore();
    }
}
