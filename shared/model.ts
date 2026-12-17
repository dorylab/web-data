export const adapters = {
    'hackernews-top': {
        site: 'hackernews',
        command: 'top',
        browser: false,
        max: 50,
        fields: ['rank', 'title', 'score', 'author', 'comments', 'url', 'id'],
    },
    'bilibili-hot': {
        site: 'bilibili',
        command: 'hot',
        browser: true,
        max: 50,
        fields: ['rank', 'title', 'author', 'play', 'danmaku', 'bvid', 'url'],
    },
    'bilibili-search': {
        site: 'bilibili',
        command: 'search',
        browser: true,
        max: 20,
        fields: [
            'rank',
            'title',
            'author',
            'plays',
            'likes',
            'danmaku',
            'favorites',
            'duration',
            'pubdate_ts',
            'url',
            'mid',
            'bvid',
            'score',
            'duration_sec',
            'desc',
            'cover',
            'face',
        ],
    },
    'zhihu-hot': { site: 'zhihu', command: 'hot', browser: true, max: 50, fields: ['rank', 'title', 'heat', 'answers', 'url'] },
} as const;
export type Operation = keyof typeof adapters;
export const operations = Object.keys(adapters) as Operation[];
export type RequestSpec =
    | { operation: Exclude<Operation, 'bilibili-search'>; limit: number }
    | { operation: 'bilibili-search'; limit: number; query: string; type: 'video' | 'user'; page: number; days: number };
export function defaults(operation: Operation): RequestSpec {
    return operation === 'bilibili-search'
        ? { operation, limit: 20, query: '', type: 'video', page: 1, days: 0 }
        : { operation, limit: 20 };
}
export type RecordRow = Record<string, unknown>;
export type Summary = { id: string; createdAt: string; request: RequestSpec; count: number; columns: string[] };
export type HistoryPage = { items: Summary[]; skipped: number };
export type Environment = { version: string | null; bridge: boolean | null; demo: boolean };
export type Failure =
    | 'invalid'
    | 'missing'
    | 'bridge'
    | 'upgradeHost'
    | 'embeddedFailed'
    | 'closeLogin'
    | 'login'
    | 'timeout'
    | 'response'
    | 'storage'
    | 'cancelled'
    | 'failed'
    | 'busy'
    | 'incompatible'
    | 'large';
export type Reply<T> = { ok: true; data: T } | { ok: false; error: Failure };
export type Sort = { key: string; desc: boolean };
export function displayedRows(rows: RecordRow[], filter: string, sort?: Sort) {
    const needle = filter.trim().toLowerCase();
    const result = rows.filter(
        (row) =>
            !needle ||
            Object.values(row).some((cell) =>
                String(cell ?? '')
                    .toLowerCase()
                    .includes(needle),
            ),
    );
    if (sort) {
        const compare = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare;
        result.sort((a, b) => {
            const x = a[sort.key],
                y = b[sort.key];
            if (x == null || y == null) return Number(x == null) - Number(y == null);
            return (sort.desc ? -1 : 1) * (typeof x === 'number' && typeof y === 'number' ? x - y : compare(String(x), String(y)));
        });
    }
    return result;
}
