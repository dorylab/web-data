import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { DoryProvider } from '@getdory/app-ui';
import Results from '../../frontend/src/Results';
import App from '../../frontend/src/App';

const { invoke, scan, saveResults, locale, restored } = vi.hoisted(() => ({
    invoke: vi.fn(),
    scan: vi.fn(),
    saveResults: vi.fn(),
    locale: vi.fn(),
    restored: vi.fn(),
}));
vi.mock('@getdory/app-sdk', () => ({
    createDoryApp: async () => ({
        app: {
            ready: async () => {},
            getContext: async () => ({
                locale: locale() ?? 'en',
                canSaveResults: true,
                viewId: 'home',
                methods: ['listSnapshots', 'setDataMode', 'collect', 'checkEnvironment', 'browserSession', 'collectWithBrowser'],
                capabilities: ['data.scan'],
            }),
            onThemeChange() {},
            dispose() {},
        },
        storage: { get: async () => restored() ?? {}, set: async () => {} },
        driver: { invoke },
        workspace: { saveResults },
        data: { scan },
    }),
}));
// jsdom does not implement the pointer and layout APIs used by Radix menus.
Object.assign(HTMLElement.prototype, {
    hasPointerCapture: () => false,
    scrollIntoView: () => {},
});
async function select(user: ReturnType<typeof userEvent.setup>, name: string, option: string) {
    await user.click(screen.getByRole('combobox', { name }));
    await user.click(await screen.findByRole('option', { name: option }));
}
afterEach(() => {
    cleanup();
    vi.resetAllMocks();
});
test('CLI absence does not block history, collection errors are translated', async () => {
    invoke.mockImplementation(async (method: string) =>
        method === 'listSnapshots'
            ? { ok: true, data: { items: [], skipped: 0 } }
            : { ok: false, error: method === 'collect' ? 'login' : 'missing' },
    );
    const user = userEvent.setup();
    render(
        <DoryProvider>
            <App />
        </DoryProvider>,
    );
    expect(await screen.findByText('Reinstall the Web Data plugin to restore the bundled CLI.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Bilibili' }));
    await select(user, 'Browser', 'External Chrome');
    await user.click(screen.getByRole('button', { name: 'Collect' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Sign in');
    expect(screen.getByRole('button', { name: /History/ })).toBeTruthy();
});
test('cancelling an active request aborts the SDK call', async () => {
    invoke.mockImplementation((method: string, _args: unknown, { signal }: { signal: AbortSignal }) =>
        method === 'collect'
            ? new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
            : Promise.resolve({ ok: true, data: { items: [], skipped: 0 } }),
    );
    const user = userEvent.setup();
    render(
        <DoryProvider>
            <App />
        </DoryProvider>,
    );
    await user.click(await screen.findByRole('button', { name: 'Collect' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Cancelled');
});

test('save passes only the requested rows and visible columns in sorted order', async () => {
    const user = userEvent.setup();
    const item = {
        id: 'test',
        createdAt: '2026-01-01',
        request: { operation: 'hackernews-top' as const, limit: 20 },
        count: 12,
        columns: ['title', 'score'],
    };
    const rows = Array.from({ length: 12 }, (_, score) => ({ score, title: score === 0 ? 'other' : 'story', hidden: 'ignored' }));
    scan.mockResolvedValue({ rows, total: rows.length });
    render(
        <DoryProvider>
            <Results item={item} />
        </DoryProvider>,
    );
    await user.type(await screen.findByLabelText('Filter all columns'), 'story');
    await user.click(screen.getByRole('button', { name: 'score' }));
    const save = screen.getByRole('button', { name: 'Save to…' });
    await user.click(save);
    const expected = rows.map(({ title, score }) => ({ title, score }));
    expect(saveResults).toHaveBeenCalledWith({ name: 'hackernews_top', columns: item.columns, rows: expected.slice(1) });
    await select(user, 'rows', 'All rows (12)');
    await user.click(save);
    expect(saveResults).toHaveBeenLastCalledWith({ name: 'hackernews_top', columns: item.columns, rows: expected });
});

test('uses Dory by default, prompts for login, requires confirmation to clear and only uses Chrome on request', async () => {
    const user = userEvent.setup();
    invoke.mockImplementation(async (method: string) => {
        if (method === 'listSnapshots') return { ok: true, data: { items: [], skipped: 0 } };
        if (method === 'browserSession') return { ok: true, data: { available: true } };
        if (method === 'checkEnvironment') return { ok: true, data: { version: '2.1.0', bridge: false } };
        return { ok: false, error: 'login' };
    });
    render(
        <DoryProvider>
            <App />
        </DoryProvider>,
    );
    const button = (name: string) => screen.getByRole('button', { name });
    await user.click(await screen.findByRole('button', { name: 'Zhihu' }));
    await screen.findByText('Built-in browser ready');
    await user.click(button('Collect'));
    await screen.findByText(/Finish signing in/);
    expect(invoke).toHaveBeenCalledWith('collectWithBrowser', expect.objectContaining({ site: 'zhihu' }), expect.anything());
    expect(invoke).toHaveBeenCalledWith('browserSession', { action: 'login', site: 'zhihu' }, expect.anything());
    expect(invoke.mock.calls.some(([m]) => m === 'collect')).toBe(false);
    await user.click(button('Clear sign-in'));
    expect(invoke.mock.calls.some(([, args]) => args.action === 'clear')).toBe(false);
    await user.click(button('Clear sign-in'));
    await screen.findByText('Site data cleared');
    expect(invoke).toHaveBeenCalledWith('browserSession', { action: 'clear', site: 'zhihu' }, expect.anything());
    await select(user, 'Browser', 'External Chrome');
    expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull();
    await user.click(button('Collect'));
    expect(invoke).toHaveBeenCalledWith('collect', expect.objectContaining({ mode: 'chrome' }), expect.anything());
    await screen.findByText(/Sign in on the site in Chrome/);
});

test('an unavailable host does not fall back to external Chrome for browser collections', async () => {
    invoke.mockImplementation(async (method: string) => {
        if (method === 'listSnapshots') return { ok: true, data: { items: [], skipped: 0 } };
        if (method === 'browserSession') return { ok: true, data: { available: false } };
        return { ok: true, data: { version: '2.1.0', bridge: false, demo: false } };
    });
    const user = userEvent.setup();
    render(
        <DoryProvider>
            <App />
        </DoryProvider>,
    );
    expect(await screen.findByRole('button', { name: 'Collect' })).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Browser' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Zhihu' }));
    await screen.findByText(/Update Dory Desktop/);
    expect(screen.queryByRole('button', { name: 'Collect' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull();
    expect(invoke.mock.calls.some(([method]) => method === 'collect' || method === 'collectWithBrowser')).toBe(false);
});

test.each([
    ['zh', '哔哩哔哩', '热门视频'],
    ['zh-CN', '哔哩哔哩', '热门视频'],
    ['zh_TW', '哔哩哔哩', '热门视频'],
    ['en', 'GitHub Trending', 'Trending repositories'],
    ['ja', 'GitHub Trending', '人気リポジトリ'],
    ['es', 'GitHub Trending', 'Repositorios populares'],
])('orders and selects the default source for %s without collecting', async (language, site, operation) => {
    locale.mockReturnValue(language);
    invoke.mockImplementation(async (method: string) => {
        if (method === 'listSnapshots') return { ok: true, data: { items: [], skipped: 0 } };
        if (method === 'browserSession') return { ok: true, data: { available: true } };
        return { ok: true, data: { demo: true } };
    });
    render(
        <DoryProvider>
            <App />
        </DoryProvider>,
    );
    const selected = await screen.findByRole('button', { pressed: true });
    expect(selected.textContent).toBe(operation);
    expect(screen.getAllByRole('heading', { level: 2 })[0].textContent).toBe(site);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(site);
    expect(invoke.mock.calls.some(([method]) => method === 'collect' || method === 'collectWithBrowser')).toBe(false);
});

test.each([
    ['missing', '热门视频', 'cn'],
    ['hn', '热榜', 'hn'],
])('Chinese workspace respects the requested snapshot and falls back by locale for %s', async (table, operation, expectedTable) => {
    locale.mockReturnValue('zh');
    restored.mockReturnValue({ table });
    const items = [
        { id: 'hn', request: { operation: 'hackernews-top', limit: 20 } },
        { id: 'cn', request: { operation: 'bilibili-hot', limit: 20 } },
    ].map((item) => ({ ...item, count: 0, columns: ['title'], createdAt: '2026-01-01' }));
    scan.mockResolvedValue({ rows: [], total: 0 });
    invoke.mockImplementation(async (method: string) =>
        method === 'listSnapshots' ? { ok: true, data: { items, skipped: 0 } } : { ok: true, data: { demo: true } },
    );
    render(
        <DoryProvider>
            <App />
        </DoryProvider>,
    );
    await screen.findByRole('button', { name: '开始采集' });
    expect(screen.getByRole('button', { pressed: true }).textContent).toBe(operation);
    expect(scan).toHaveBeenCalledWith(expect.objectContaining({ table: expectedTable }), expect.anything());
    const user = userEvent.setup();
    if (table === 'hn') await user.click(screen.getByRole('button', { name: '哔哩哔哩' }));
    await user.click(screen.getByRole('button', { name: '搜索' }));
    expect(screen.getByRole('button', { pressed: true }).textContent).toBe('搜索');
});

test('Desktop debug switches explicitly, keeps the requested limit and never opens a real browser for samples', async () => {
    const user = userEvent.setup();
    let active = 'sample';
    invoke.mockImplementation(async (method: string, args: Record<string, unknown>) => {
        if (method === 'setDataMode') active = String(args.mode);
        if (method === 'listSnapshots' || method === 'setDataMode')
            return { ok: true, data: { items: [], skipped: 0, debugMode: active, sample: active === 'sample' } };
        if (method === 'browserSession') return { ok: true, data: { available: false } };
        if (method === 'checkEnvironment') return { ok: true, data: { demo: active === 'sample', bridge: true } };
        return { ok: false, error: 'cancelled' };
    });
    render(
        <DoryProvider>
            <App />
        </DoryProvider>,
    );
    await user.click(await screen.findByRole('button', { name: 'Zhihu' }));
    const limit = screen.getByRole('spinbutton', { name: 'Limit' });
    await user.clear(limit);
    await user.type(limit, '16');
    expect(screen.queryByRole('combobox', { name: 'Browser' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Load sample' }));
    expect(invoke).toHaveBeenCalledWith(
        'collect',
        expect.objectContaining({ dataMode: 'sample', operation: 'zhihu-hot', limit: 16 }),
        expect.anything(),
    );
    expect(invoke.mock.calls.some(([m]) => m === 'browserSession' || m === 'collectWithBrowser')).toBe(false);
    await select(user, 'Data mode', 'Live collection');
    await user.click(await screen.findByRole('button', { name: 'External Chrome' }));
    expect(invoke.mock.calls.filter(([m]) => m === 'collect')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Collect' }));
    expect(invoke).toHaveBeenCalledWith(
        'collect',
        expect.objectContaining({ dataMode: 'live', mode: 'chrome', operation: 'zhihu-hot', limit: 16 }),
        expect.anything(),
    );
    await select(user, 'Data mode', 'Sample data');
    await screen.findByRole('button', { name: 'Load sample' });
    expect(screen.queryByRole('combobox', { name: 'Browser' })).toBeNull();
});
