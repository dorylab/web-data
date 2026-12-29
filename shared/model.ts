const periods = ['daily', 'weekly', 'monthly'] as const;
export const parameters = {
    since: { flag: '--since', options: periods, initial: 'daily' },
    language: { flag: '--language', initial: '', example: 'python, rust, c++' },
    period: { flag: '--period', options: periods, initial: 'daily' },
    sort: { flag: '--sort', options: ['downloads', 'likes', 'trending', 'created_at', 'last_modified'], initial: 'downloads' },
    search: { flag: '--search', initial: '', example: 'llama' },
    pipeline: { flag: '--pipeline', initial: '', example: 'text-generation' },
    category: { flag: null, initial: 'cs.AI', example: 'cs.AI, cs.LG, math.PR' },
    query: { flag: null, initial: '', example: '' },
    channel: { flag: '--category', options: ['backend', 'frontend', 'android', 'ios', 'ai'], initial: 'backend' },
} as const;
export type Parameter = keyof typeof parameters;
export type Filters = Partial<Record<Parameter, string>>;
const arxivFields = ['id', 'title', 'authors', 'published', 'primary_category', 'url'] as const;
const questionFields = [
    'rank',
    'id',
    'title',
    'score',
    'answers',
    'views',
    'is_answered',
    'tags',
    'author',
    'creation_date',
    'url',
] as const;
const topicFields = ['id', 'rank', 'title', 'node', 'replies', 'url'] as const;

export const adapters = {
    'github-trending-repos': {
        site: 'github-trending',
        command: 'repos',
        browser: false,
        max: 25,
        primary: 'repo',
        params: ['since', 'language'],
        fields: ['rank', 'repo', 'description', 'language', 'stars', 'forks', 'starsSince', 'url'],
    },
    'producthunt-today': {
        site: 'producthunt',
        command: 'today',
        browser: false,
        max: 50,
        primary: 'name',
        params: [],
        fields: ['rank', 'name', 'tagline', 'author', 'url'],
    },
    'hf-top': {
        site: 'hf',
        command: 'top',
        browser: false,
        max: 50,
        primary: 'title',
        params: ['period'],
        fields: ['rank', 'id', 'title', 'upvotes', 'authors'],
    },
    'hf-models': {
        site: 'hf',
        command: 'models',
        browser: false,
        max: 50,
        primary: 'id',
        params: ['search', 'sort', 'pipeline'],
        fields: ['rank', 'id', 'author', 'pipelineTag', 'downloads', 'likes', 'tags', 'lastModified', 'url'],
    },
    'hf-datasets': {
        site: 'hf',
        command: 'datasets',
        browser: false,
        max: 50,
        primary: 'id',
        params: ['search', 'sort'],
        fields: ['rank', 'id', 'author', 'downloads', 'likes', 'tags', 'lastModified', 'url'],
    },
    'arxiv-recent': {
        site: 'arxiv',
        command: 'recent',
        browser: false,
        max: 50,
        primary: 'title',
        params: ['category'],
        fields: arxivFields,
    },
    'arxiv-search': { site: 'arxiv', command: 'search', browser: false, max: 25, primary: 'title', params: ['query'], fields: arxivFields },
    'stackoverflow-hot': {
        site: 'stackoverflow',
        command: 'hot',
        browser: false,
        max: 50,
        primary: 'title',
        params: [],
        fields: questionFields,
    },
    'stackoverflow-search': {
        site: 'stackoverflow',
        command: 'search',
        browser: false,
        max: 50,
        primary: 'title',
        params: ['query'],
        fields: questionFields,
    },
    'juejin-hot': {
        site: 'juejin',
        command: 'hot',
        browser: false,
        max: 50,
        primary: 'title',
        params: ['channel'],
        fields: ['rank', 'article_id', 'title', 'brief', 'views', 'likes', 'comments', 'hot_rank', 'author', 'url'],
    },
    'v2ex-hot': { site: 'v2ex', command: 'hot', browser: false, max: 50, primary: 'title', params: [], fields: topicFields },
    'v2ex-latest': { site: 'v2ex', command: 'latest', browser: false, max: 50, primary: 'title', params: [], fields: topicFields },
    'hackernews-top': {
        site: 'hackernews',
        command: 'top',
        browser: false,
        max: 50,
        primary: 'title',
        params: [],
        fields: ['rank', 'title', 'score', 'author', 'comments', 'url', 'id'],
    },
    'bilibili-hot': {
        site: 'bilibili',
        command: 'hot',
        browser: true,
        max: 50,
        primary: 'title',
        params: [],
        fields: ['rank', 'title', 'author', 'play', 'danmaku', 'bvid', 'url'],
    },
    'bilibili-search': {
        site: 'bilibili',
        command: 'search',
        browser: true,
        max: 20,
        primary: 'title',
        params: [],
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
    'zhihu-hot': {
        site: 'zhihu',
        primary: 'title',
        params: [],
        command: 'hot',
        browser: true,
        max: 50,
        fields: ['rank', 'title', 'heat', 'answers', 'url'],
    },
} as const satisfies Record<
    string,
    {
        site: string;
        command: string;
        browser: boolean;
        max: number;
        primary: string;
        params: readonly Parameter[];
        fields: readonly string[];
    }
>;
export type Operation = keyof typeof adapters;
export const operations = Object.keys(adapters) as Operation[];
export type Site = (typeof adapters)[Operation]['site'];
const chineseSites = ['bilibili', 'zhihu', 'juejin', 'v2ex'] as const;
const globalSites = ['github-trending', 'hackernews', 'producthunt', 'hf', 'arxiv', 'stackoverflow'] as const;
export function siteOrder(locale: string): Site[] {
    return locale === 'zh' ? [...chineseSites, ...globalSites] : [...globalSites];
}
export function isOperation(value: unknown): value is Operation {
    return typeof value === 'string' && Object.hasOwn(adapters, value);
}
export type RequestSpec =
    | { operation: Exclude<Operation, 'bilibili-search'>; limit: number; page?: number; params?: Filters }
    | { operation: 'bilibili-search'; limit: number; query: string; type: 'video' | 'user'; page: number; days: number };
export function defaults(operation: Operation): RequestSpec {
    if (operation === 'bilibili-search') return { operation, limit: 20, query: '', type: 'video', page: 1, days: 0 };
    const keys = adapters[operation].params;
    const params = Object.fromEntries(keys.map((key) => [key, parameters[key].initial]));
    return { operation, limit: 10, ...(keys.length ? { params } : {}) };
}
// The bundled search command accepts a page number. Other commands return a
// bounded prefix, which may be larger than the maximum size of one snapshot.
export function collectionWindow(request: RequestSpec) {
    const { operation, limit, page = 1 } = request;
    if (operation === 'bilibili-search') return { offset: 0, fetchLimit: limit, lastPage: 1000 };
    const max = ['hf-models', 'hf-datasets', 'stackoverflow-hot', 'stackoverflow-search'].includes(operation)
        ? 100
        : adapters[operation].max;
    const offset = (page - 1) * limit;
    return { offset, fetchLimit: Math.min(max, offset + limit + 1), lastPage: Math.ceil(max / limit) };
}

export type RecordRow = Record<string, unknown>;
export type Summary = { id: string; createdAt: string; request: RequestSpec; count: number; columns: string[]; hasMore?: boolean };
export type HistoryPage = { items: Summary[]; skipped: number; debugMode?: 'live' | 'sample'; sample?: boolean };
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
