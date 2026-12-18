import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
    DataTable,
    Pagination,
    Toolbar,
    Button,
    EmptyState,
    Input,
    Loading,
    Select,
    useAppLocale,
    useDory,
    useDoryContext,
} from '@getdory/app-ui';
import { Download, Search } from 'lucide-react';
import { displayedRows, type Sort, type Summary } from '../../shared/model.ts';
import { errorKey, useInvoke } from './api';
import { useText } from './text';

export default function Results({ item, preview = false }: { item: Summary; preview?: boolean }) {
    const client = useDory();
    const context = useDoryContext();
    const invoke = useInvoke();
    const t = useText();
    const locale = useAppLocale();
    const [filter, setFilter] = useState('');
    const [sort, setSort] = useState<Sort>();
    const [page, setPage] = useState(0);
    const [size, setSize] = useState(50);
    const [format, setFormat] = useState('csv');
    const [scope, setScope] = useState('filtered');
    const query = useQuery({
        queryKey: ['snapshot', item.id],
        queryFn: ({ signal }) => client.data.scan({ table: item.id, limit: 50, offset: 0 }, { signal }),
        staleTime: Infinity,
    });
    const hostSave = useMutation({
        mutationFn: () =>
            client.workspace.saveResults({
                name: item.request.operation.replaceAll('-', '_'),
                columns: item.columns,
                rows: displayedRows(query.data?.rows ?? [], scope === 'filtered' ? filter : '', sort).map((row) =>
                    Object.fromEntries(
                        item.columns.map((key) => {
                            const value = row[key];
                            if (value != null && typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean')
                                throw new Error('INVALID_CELL');
                            return [key, value ?? null];
                        }),
                    ),
                ),
            }),
    });
    const save = useMutation({
        mutationFn: () =>
            invoke<{ name: string; count: number; folder?: string }>('exportSnapshot', {
                id: item.id,
                filter: scope === 'filtered' ? filter : '',
                format,
                sort: sort ?? null,
            }),
    });
    if (query.isPending) return <Loading />;
    if (query.isError) return <div role="alert">{t.storage}</div>;
    if (!query.data.rows.length) return <EmptyState>{t.emptyRows}</EmptyState>;
    const rows = displayedRows(query.data.rows, filter, sort);
    const first = page * size;
    const current = rows.slice(first, first + size);
    const num = (n: number) => n.toLocaleString(locale);
    return (
        <>
            <Toolbar>
                <label className="filter">
                    <Search />
                    <Input
                        type="search"
                        aria-label={t.filter}
                        placeholder={t.filter}
                        value={filter}
                        maxLength={500}
                        onChange={(e) => {
                            setFilter(e.target.value);
                            setPage(0);
                        }}
                    />
                </label>
                {(context.canSaveResults || context.methods.includes('exportSnapshot')) && (
                    <div className="export">
                        <Select aria-label={t.rows} value={scope} onChange={(e) => setScope(e.target.value)}>
                            <option value="filtered">
                                {t.filtered} ({num(rows.length)})
                            </option>
                            <option value="all">
                                {t.all} ({num(item.count)})
                            </option>
                        </Select>
                        {context.canSaveResults ? (
                            <Button
                                size="sm"
                                disabled={hostSave.isPending || (!rows.length && scope === 'filtered')}
                                onClick={() => hostSave.mutate()}
                            >
                                <Download />
                                {t.saveTo}
                            </Button>
                        ) : (
                            <>
                                <Select aria-label={t.export} value={format} onChange={(e) => setFormat(e.target.value)}>
                                    <option value="csv">CSV</option>
                                    <option value="json">JSON</option>
                                </Select>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={save.isPending || (!rows.length && scope === 'filtered')}
                                    onClick={() => save.mutate()}
                                >
                                    <Download />
                                    {t.export}
                                </Button>
                            </>
                        )}
                    </div>
                )}
            </Toolbar>
            {!preview && !context.canSaveResults && context.connectionId !== 'sample' && <small>{t.upgrade}</small>}
            {hostSave.error && <div role="alert">{t.failed}</div>}
            {save.error && <div role="alert">{t[errorKey(save.error)]}</div>}
            {save.data && (
                <small className="saved" role="status">
                    {t.saved.replace('opencli-studio/exports', save.data.folder ?? 'opencli-studio/exports')}/{save.data.name} ·{' '}
                    {num(save.data.count)} {t.rows}
                </small>
            )}
            <DataTable
                label={t.results}
                empty={t.noMatch}
                rows={current}
                columns={item.columns.map((key) => ({
                    key,
                    render: (value: unknown) =>
                        typeof value === 'number' && key !== 'id' && key !== 'mid'
                            ? key === 'pubdate_ts' && value > 0
                                ? new Date(value * 1000).toLocaleString(locale)
                                : num(value)
                            : String(value ?? '—'),
                }))}
                sort={sort}
                onSort={(next) => {
                    setSort(next);
                    setPage(0);
                }}
            />
            <Pagination
                page={page}
                pageSize={size}
                total={rows.length}
                previousLabel={t.previous}
                nextLabel={t.next}
                onPageChange={setPage}
            >
                <Select
                    aria-label={t.pageSize}
                    value={size}
                    onChange={(event) => {
                        setSize(Number(event.target.value));
                        setPage(0);
                    }}
                >
                    {[10, 25, 50].map((value) => (
                        <option key={value} value={value}>
                            {value} {t.rows}
                        </option>
                    ))}
                </Select>
                <span>
                    {num(rows.length)} {t.rows}
                </span>
            </Pagination>
        </>
    );
}
