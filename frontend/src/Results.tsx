import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
    DataTable,
    Dialog,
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
import { adapters, displayedRows, type RecordRow, type Sort, type Summary } from '../../shared/model.ts';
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
    const [detail, setDetail] = useState<{ row: RecordRow; trigger: HTMLButtonElement }>();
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
    const num = (n: number) => n.toLocaleString(locale);
    const primary = adapters[item.request.operation].primary;
    function cell(key: string, value: unknown) {
        if (typeof value !== 'number' || key === 'id' || key === 'mid') return String(value ?? '—');
        if (key === 'pubdate_ts' && value > 0) return new Date(value * 1000).toLocaleString(locale);
        return num(value);
    }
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
                        onChange={(e) => setFilter(e.target.value)}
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
            <div
                className="result-table"
                onClick={(event) => {
                    // App UI exposes cell renderers but no row click handler.
                    const target = event.target;
                    if (!(target instanceof Element) || target.closest('button') || window.getSelection()?.isCollapsed === false) return;
                    target.closest('tbody tr')?.querySelector<HTMLButtonElement>('.row-title')?.click();
                }}
            >
                <DataTable
                    label={t.results}
                    empty={t.noMatch}
                    rows={rows}
                    columns={item.columns.map((key) => ({
                        key,
                        render: (value, row) =>
                            key === primary ? (
                                <Button
                                    variant="ghost"
                                    size="plain"
                                    className="row-title"
                                    aria-haspopup="dialog"
                                    onClick={(event) => setDetail({ row, trigger: event.currentTarget })}
                                >
                                    {cell(key, value)}
                                </Button>
                            ) : (
                                cell(key, value)
                            ),
                    }))}
                    sort={sort}
                    onSort={setSort}
                />
            </div>
            {detail && (
                <Dialog
                    title={t.rowDetails}
                    closeLabel={t.close}
                    className="row-details"
                    onClose={() => {
                        setDetail(undefined);
                        requestAnimationFrame(() => detail.trigger.focus({ preventScroll: true }));
                    }}
                >
                    <dl>
                        {item.columns.map((key) => (
                            <div key={key}>
                                <dt>{key}</dt>
                                <dd>{cell(key, detail.row[key])}</dd>
                            </div>
                        ))}
                    </dl>
                </Dialog>
            )}
        </>
    );
}
