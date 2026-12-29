// Exercise the bundled parsers with synthetic payloads. Reject unexpected endpoints and filters.
export function publicResponse({ hostname, pathname, searchParams: params }) {
    const query = 'C++ & SQL#';
    if (hostname === 'github.com' && pathname === '/trending/go' && params.get('since') === 'daily') {
        return new Response(
            Array.from(
                { length: 11 },
                (_, i) =>
                    `<article class="Box-row"><h2><a href="/labs/go${i}">go</a></h2><a href="/labs/go${i}/stargazers">42</a><a href="/labs/go${i}/forks">3</a><span>9 stars today</span></article>`,
            ).join(''),
        );
    }
    if (hostname === 'github.com' && pathname === '/trending/rust' && params.get('since') === 'weekly')
        return new Response(
            '<article class="Box-row"><h2><a href="/labs/demo">demo</a></h2><p>Example</p><a href="/labs/demo/stargazers">42</a><a href="/labs/demo/forks">3</a><span>9 stars today</span></article>',
        );
    if (hostname === 'www.producthunt.com' && pathname === '/feed')
        return new Response(
            '<feed><entry><title>Map Notes</title><published>2026-02-01T00:00:00Z</published><name>Tester</name><link href="https://example.org/"/><content>Sample</content></entry></feed>',
        );
    if (hostname === 'huggingface.co') {
        if (pathname === '/api/papers' && params.get('period') === 'weekly')
            return Response.json([{ id: '2601.00001', title: 'Example paper', authors: [{ name: 'Tester' }], upvotes: 4 }]);
        if (
            pathname === '/api/models' &&
            params.get('pipeline_tag') === 'text-generation' &&
            params.get('search') === 'demo' &&
            params.get('sort') === 'likes'
        )
            return Response.json([{ id: 'example/demo', downloads: 5, likes: 1, tags: [] }]);
        if (pathname === '/api/datasets' && params.get('sort') === 'downloads' && params.get('search') === 'data')
            return Response.json([{ id: 'example/data', downloads: 5, likes: 1, tags: [] }]);
    }
    if (hostname === 'export.arxiv.org' && ['cat:cs.LG', 'all:' + query].includes(params.get('search_query')))
        return new Response(
            '<feed><entry><id>http://arxiv.org/abs/2601.00001v1</id><title>Paper</title><author><name>Tester</name></author><published>2026-01-01T00:00:00Z</published><arxiv:primary_category term="cs.LG"/></entry></feed>',
        );
    if (
        hostname === 'api.stackexchange.com' &&
        (pathname === '/2.3/questions' || (pathname === '/2.3/search/advanced' && params.get('q') === query))
    )
        return Response.json({
            items: [
                {
                    question_id: 1,
                    title: 'Example question',
                    tags: ['sql'],
                    owner: { display_name: 'Tester' },
                    link: 'https://example.org',
                    score: 1,
                    answer_count: 1,
                    view_count: 3,
                    is_answered: true,
                    creation_date: 123456,
                },
            ],
        });
    if (hostname === 'api.juejin.cn' && params.get('category_id') === '6809637773935378440')
        return Response.json({
            err_no: 0,
            data: [
                {
                    content: { content_id: '1234567890123456789', title: '示例文章' },
                    content_counter: { view: 3 },
                    author: { name: 'Tester' },
                },
            ],
        });
    if (hostname === 'www.v2ex.com' && ['/api/topics/hot.json', '/api/topics/latest.json'].includes(pathname))
        return Response.json([
            {
                id: 1,
                title: pathname.includes('latest') ? '最新' : '热门',
                node: { title: 'Demo' },
                replies: 2,
                url: 'https://example.org',
            },
        ]);
    throw new Error('Network disabled');
}

const query = 'C++ & SQL#';
export const samples = [
    ['github-trending-repos', { since: 'weekly', language: 'rust' }, 'repo', 'labs/demo'],
    ['producthunt-today', {}, 'name', 'Map Notes'],
    ['hf-top', { period: 'weekly' }, 'title', 'Example paper'],
    ['hf-models', { pipeline: 'text-generation', search: 'demo', sort: 'likes' }, 'id', 'example/demo'],
    ['hf-datasets', { search: 'data' }, 'id', 'example/data'],
    ['arxiv-recent', { category: 'cs.LG' }, 'title', 'Paper'],
    ['arxiv-search', { query }, 'title', 'Paper'],
    ['stackoverflow-hot', {}, 'title', 'Example question'],
    ['stackoverflow-search', { query }, 'title', 'Example question'],
    ['juejin-hot', { channel: 'ai' }, 'title', '示例文章'],
    ['v2ex-hot', {}, 'title', '热门'],
    ['v2ex-latest', {}, 'title', '最新'],
];
