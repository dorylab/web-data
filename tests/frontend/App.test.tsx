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
                methods: ['listSnapshots', 'collect', 'checkEnvironment', 'browserSession', 'collectWithBrowser'],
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
    locale.mockReturnValue('zh');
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
    expect(await screen.findByText('请重新安装 Web Data 插件以恢复内置采集引擎。')).toBeTruthy();
    await select(user, '采集浏览器', '外部 Chrome');
    await user.click(screen.getByRole('button', { name: '开始采集' }));
    expect((await screen.findByRole('alert')).textContent).toContain('登录目标网站');
    expect(screen.getByRole('button', { name: /采集历史/ })).toBeTruthy();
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
    expect((await screen.findByText('Collecting…')).classList.contains('dory-status')).toBe(true);
    expect(screen.queryByText(/first snapshot/)).toBeNull();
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
    await select(user, 'rows', 'All rows on this page (12)');
    await user.click(save);
    expect(saveResults).toHaveBeenLastCalledWith({ name: 'hackernews_top', columns: item.columns, rows: expected });
});

test('uses Dory by default, prompts for login, requires confirmation to clear and only uses Chrome on request', async () => {
    locale.mockReturnValue('zh');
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
    await user.click(await screen.findByRole('button', { name: '知乎' }));
    await screen.findByText('内置浏览器就绪');
    await user.click(button('开始采集'));
    await screen.findByText(/请完成登录/);
    expect(invoke).toHaveBeenCalledWith('collectWithBrowser', expect.objectContaining({ site: 'zhihu' }), expect.anything());
    expect(invoke).toHaveBeenCalledWith('browserSession', { action: 'login', site: 'zhihu' }, expect.anything());
    expect(invoke.mock.calls.some(([m]) => m === 'collect')).toBe(false);
    await user.click(button('清除登录状态'));
    expect(invoke.mock.calls.some(([, args]) => args.action === 'clear')).toBe(false);
    await user.click(button('清除登录状态'));
    await screen.findByText('已清除站点数据');
    expect(invoke).toHaveBeenCalledWith('browserSession', { action: 'clear', site: 'zhihu' }, expect.anything());
    await select(user, '采集浏览器', '外部 Chrome');
    expect(screen.queryByRole('button', { name: '登录网站' })).toBeNull();
    await user.click(button('开始采集'));
    expect(invoke).toHaveBeenCalledWith('collect', expect.objectContaining({ mode: 'chrome' }), expect.anything());
    await screen.findByText(/登录目标网站/);
});

test('an unavailable host does not fall back to external Chrome for browser collections', async () => {
    locale.mockReturnValue('zh');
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
    await user.click(await screen.findByRole('button', { name: 'GitHub Trending' }));
    expect(screen.getByRole('button', { name: '开始采集' })).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: '采集浏览器' })).toBeNull();
    await user.click(screen.getByRole('button', { name: '知乎' }));
    await screen.findByText(/请更新 Dory Desktop/);
    expect(screen.queryByRole('button', { name: '开始采集' })).toBeNull();
    expect(screen.queryByRole('button', { name: '登录网站' })).toBeNull();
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
    const sites = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(sites[0]).toBe(site);
    const global = ['GitHub Trending', 'Hacker News', 'Product Hunt', 'Hugging Face', 'arXiv', 'Stack Overflow'];
    expect(sites).toEqual(language.startsWith('zh') ? ['哔哩哔哩', '知乎', '掘金', 'V2EX', ...global] : global);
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

test('Desktop next page reuses the collected parameters and retry keeps the previous page intact', async () => {
    const user = userEvent.setup();
    const request = { operation: 'github-trending-repos', limit: 10, params: { since: 'weekly', language: 'rust' } };
    const first = { id: 'first', createdAt: '2026-01-01', request, count: 10, columns: ['repo'], hasMore: true };
    const items = [first];
    let attempts = 0;
    invoke.mockImplementation(async (method: string) => {
        if (method === 'listSnapshots') return { ok: true, data: { items, skipped: 0, debugMode: 'live' } };
        if (method === 'checkEnvironment') return { ok: true, data: { demo: false } };
        if (++attempts === 1) return { ok: false, error: 'timeout' };
        const second = { ...first, id: 'second', createdAt: '2026-01-02', request: { ...request, page: 2 }, count: 1, hasMore: false };
        items.unshift(second);
        return { ok: true, data: second };
    });
    scan.mockImplementation(async ({ table }) => ({ rows: [{ repo: table + '/repo' }] }));
    render(
        <DoryProvider>
            <App />
        </DoryProvider>,
    );
    await screen.findByText('first/repo');
    expect(screen.queryByText('Sample data')).toBeNull();
    expect(attempts).toBe(0);
    const next = () => screen.getByRole('button', { name: 'Next page' });
    await user.click(next());
    expect((await screen.findByRole('alert')).textContent).toContain('Timed out');
    expect(screen.getByText('first/repo')).toBeTruthy();
    expect(invoke).toHaveBeenCalledWith('collect', { ...request, page: 2, dataMode: 'live' }, expect.anything());
    await user.click(next());
    await screen.findByText('second/repo');
    expect(next().hasAttribute('disabled')).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Previous page' }));
    await screen.findByText('first/repo');
    expect(attempts).toBe(2);
});

test('an English workspace ignores a restored Chinese-only snapshot and counts only visible history', async () => {
    restored.mockReturnValue({ table: 'cn' });
    const items = [{ id: 'cn', request: { operation: 'bilibili-hot', limit: 20 }, count: 1, columns: ['title'], createdAt: '2026-01-01' }];
    invoke.mockResolvedValue({ ok: true, data: { items, skipped: 0 } });
    render(
        <DoryProvider>
            <App />
        </DoryProvider>,
    );
    await screen.findByRole('button', { name: 'Collect' });
    expect(screen.getByRole('button', { pressed: true }).textContent).toBe('Trending repositories');
    expect(screen.getByRole('button', { name: /History/ }).textContent).toBe('History0');
    expect(scan).not.toHaveBeenCalled();
    expect(invoke.mock.calls.some(([method]) => method === 'browserSession')).toBe(false);
});
