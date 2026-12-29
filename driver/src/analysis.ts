import { isDeepStrictEqual } from 'node:util';
import { tableContinuationSchema, tableMetadata, tableResultPage } from '@getdory/app-protocol/driver';
import { displayedRows, type RecordRow } from '../../shared/model.ts';
import { FailureCode } from './adapters.ts';
import type { Store } from './storage.ts';

type Snapshot = Awaited<ReturnType<Store['read']>>;

export function describeSnapshot({ summary, rows }: Snapshot) {
    return summary.columns.map((name) => {
        const values = rows.map((row) => row[name]).filter((value) => value != null);
        const kinds = new Set(values.map((value) => typeof value));
        const type = kinds.size > 1 ? 'JSON' : kinds.has('number') ? 'NUMBER' : kinds.has('boolean') ? 'BOOLEAN' : 'TEXT';
        return { name, type, nullable: !rows.length || values.length < rows.length };
    });
}

// Work can only read local snapshots. A refresh must never start collection or
// inherit the browser permissions of an interactive workspace.
export async function readSnapshot(store: Store, method: 'describeMetadata' | 'snapshotRows', args: RecordRow, signal: AbortSignal) {
    signal.throwIfAborted();
    const allowed = method === 'describeMetadata' ? ['table'] : ['table', 'filter', 'latest', 'columns', 'pageSize', 'doryPage'];
    if (Object.keys(args).some((key) => !allowed.includes(key))) throw new FailureCode('invalid');
    const { table, latest = false, filter = '', pageSize = 50, columns } = args;
    if (
        typeof latest !== 'boolean' ||
        typeof filter !== 'string' ||
        filter.length > 500 ||
        typeof pageSize !== 'number' ||
        !Number.isInteger(pageSize) ||
        pageSize < 1 ||
        pageSize > 50
    )
        throw new FailureCode('invalid');
    const doryPage = tableContinuationSchema.optional().parse(args.doryPage);
    let snapshot = await store.read(table, signal);
    if (latest) {
        const history = await store.history(signal);
        const match = history.items.find((item) => isDeepStrictEqual(item.request, snapshot.summary.request));
        if (!match || history.skipped) throw new FailureCode('storage');
        if (match.id !== table) {
            const current = await store.read(match.id, signal);
            if (!isDeepStrictEqual(current.summary.request, snapshot.summary.request)) throw new FailureCode('storage');
            snapshot = current;
        }
    }
    signal.throwIfAborted();
    const fields = describeSnapshot(snapshot);
    if (method === 'describeMetadata') return tableMetadata({ columns: fields, origin: 'sampled', coverage: 'complete' });
    const byName = new Map(fields.map((field) => [field.name, field]));
    if (
        columns !== undefined &&
        (!Array.isArray(columns) ||
            !columns.length ||
            new Set(columns).size !== columns.length ||
            columns.some((key) => typeof key !== 'string' || !byName.has(key)))
    )
        throw new FailureCode('invalid');
    const selected = Array.isArray(columns) ? columns.map((key) => byName.get(key)!) : fields;
    const rows = displayedRows(snapshot.rows, filter).map((row) =>
        Object.fromEntries(selected.map(({ name }) => [name, row[name] ?? null])),
    );
    const result = await tableResultPage({
        identity: { method, table, latest, filter, source: snapshot.summary.id },
        columns: selected,
        rows,
        pageSize,
        doryPage,
        replayable: true,
    });
    signal.throwIfAborted();
    return result;
}
