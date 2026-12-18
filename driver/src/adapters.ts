import { adapters, type Failure, type RequestSpec, type RecordRow } from '../../shared/model.ts';

export class FailureCode extends Error {
    constructor(readonly code: Failure) {
        super(code);
    }
}
export function object(value: unknown): value is RecordRow {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function integer(n: unknown, low: number, high: number): n is number {
    return typeof n === 'number' && Number.isSafeInteger(n) && n >= low && n <= high;
}
export function parseRequest(input: unknown): RequestSpec {
    if (!object(input)) throw new FailureCode('invalid');
    const { operation, limit, query, type, page, days } = input;
    if (operation !== 'bilibili-search' && operation !== 'hackernews-top' && operation !== 'bilibili-hot' && operation !== 'zhihu-hot')
        throw new FailureCode('invalid');
    if (!integer(limit, 1, adapters[operation].max)) throw new FailureCode('invalid');
    if (operation !== 'bilibili-search') return { operation, limit };
    if (
        typeof query !== 'string' ||
        !query.trim() ||
        query.length > 200 ||
        query.trim().startsWith('-') ||
        query.includes('\0') ||
        (type !== 'video' && type !== 'user') ||
        !integer(page, 1, 1000) ||
        !integer(days, 0, 3650) ||
        (type === 'user' && days !== 0)
    )
        throw new FailureCode('invalid');
    return { operation, limit, query: query.trim(), type, page, days };
}
export function argv(request: RequestSpec) {
    const { site, command } = adapters[request.operation];
    const search = request.operation === 'bilibili-search' ? [request.query, '--type', request.type, '--page', String(request.page)] : [];
    return [site, command, ...search, '--limit', String(request.limit)];
}
export function normalize(request: RequestSpec, value: unknown, createdAt: string) {
    if (!Array.isArray(value)) throw new FailureCode('response');
    const fields: readonly string[] = adapters[request.operation].fields;
    const rows: RecordRow[] = value.slice(0, request.limit).map((row: unknown) => {
        if (!object(row) || typeof row.title !== 'string') throw new FailureCode('response');
        // Keep only known adapter output, never CLI traces or error metadata.
        return Object.fromEntries(
            fields
                .filter((k) => Object.hasOwn(row, k) && row[k] !== undefined)
                .map((k) => {
                    const v = row[k];
                    if (v !== null && !['string', 'number', 'boolean'].includes(typeof v)) throw new FailureCode('response');
                    return [k, v];
                }),
        );
    });
    const columns = fields.filter((key) => !rows.length || rows.some((row) => key in row));
    // npm 2.1.0 lacks the upstream --within-days flag. Filter the retrieved page only.
    const cutoff = request.operation === 'bilibili-search' && request.days ? Date.parse(createdAt) / 1000 - request.days * 86400 : 0;
    return { columns, rows: cutoff ? rows.filter((row) => Number(row.pubdate_ts) >= cutoff) : rows };
}
