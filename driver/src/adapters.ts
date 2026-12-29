import {
    adapters,
    collectionWindow,
    isOperation,
    parameters,
    type Filters,
    type Parameter,
    type Failure,
    type RequestSpec,
    type RecordRow,
} from '../../shared/model.ts';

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
    if (!isOperation(operation) || !integer(limit, 1, adapters[operation].max)) throw new FailureCode('invalid');
    const keys: readonly Parameter[] = adapters[operation].params;
    const values = input.params === undefined ? {} : input.params;
    if (!object(values) || Object.keys(values).some((key) => !keys.some((k) => k === key))) throw new FailureCode('invalid');
    if (operation !== 'bilibili-search') {
        const params: Filters = {};
        for (const key of keys) {
            const field = parameters[key];
            const raw = Object.hasOwn(values, key) ? values[key] : field.initial;
            if (typeof raw !== 'string' || raw.length > 200 || Array.from(raw).some((char) => char.charCodeAt(0) < 32))
                throw new FailureCode('invalid');
            const value = raw.trim();
            if (value.startsWith('-') || (field.flag === null && !value)) throw new FailureCode('invalid');
            if ('options' in field && !field.options.some((option) => option === value)) throw new FailureCode('invalid');
            if (key === 'category' && !/^[a-z]+(?:-[a-z]+)*(?:\.[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*)?$/.test(value))
                throw new FailureCode('invalid');
            if (key === 'language' && value && !/^[\p{L}\p{N}.+#_-][\p{L}\p{N}.+#_ -]*$/u.test(value)) throw new FailureCode('invalid');
            if (key === 'pipeline' && value && !/^[a-z0-9][a-z0-9-]*$/.test(value)) throw new FailureCode('invalid');
            params[key] = value;
        }
        const spec = { operation, limit, ...(keys.length ? { params } : {}) };
        if (page === undefined || page === 1) return spec;
        if (!integer(page, 2, collectionWindow(spec).lastPage)) throw new FailureCode('invalid');
        return { ...spec, page };
    }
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
    const args: string[] = [site, command];
    if (request.operation === 'bilibili-search') {
        args.push(request.query, '--type', request.type, '--page', String(request.page));
    } else {
        for (const key of adapters[request.operation].params) {
            const value = request.params?.[key];
            if (!value) continue;
            const { flag } = parameters[key];
            if (flag) args.push(flag);
            // The pinned Stack Overflow pipeline interpolates q directly into its URL.
            args.push(request.operation === 'stackoverflow-search' ? encodeURIComponent(value) : value);
        }
    }
    return [...args, '--limit', String(request.limit)];
}
export function normalize(request: RequestSpec, value: unknown, createdAt: string) {
    if (!Array.isArray(value)) throw new FailureCode('response');
    const fields: readonly string[] = adapters[request.operation].fields;
    const rows: RecordRow[] = value.slice(0, request.limit).map((row: unknown) => {
        if (!object(row) || typeof row[adapters[request.operation].primary] !== 'string') throw new FailureCode('response');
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
