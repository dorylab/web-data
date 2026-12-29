import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    AppPage,
    Dialog,
    NavigationItem,
    Toolbar,
    Button,
    Input,
    Select,
    Loading,
    EmptyState,
    useAppLocale,
    useDory,
    useDoryContext,
} from '@getdory/app-ui';
import {
    ArrowUpRight,
    ChevronLeft,
    ChevronRight,
    Clock3,
    Database,
    Globe2,
    History,
    Monitor,
    Play,
    RefreshCw,
    Search,
    Square,
    SquareTerminal,
    TrendingUp,
} from 'lucide-react';
import {
    adapters,
    collectionWindow,
    defaults,
    operations,
    parameters,
    siteOrder,
    type Parameter,
    type Site,
    type Environment,
    type HistoryPage,
    type Operation,
    type RequestSpec,
    type Summary,
} from '../../shared/model.ts';
import { errorKey, useInvoke } from './api';
import { useText } from './text';
import Results from './Results';

function parameterLabel(key: Parameter, value: string, t: ReturnType<typeof useText>) {
    const field = parameters[key];
    if ('options' in field) {
        const option = field.options.find((item) => item === value);
        if (option) return t[option];
    }
    return value;
}

function Parameters({ request, change }: { request: RequestSpec; change: (spec: RequestSpec) => void }) {
    const t = useText();
    return (
        <>
            {request.operation !== 'bilibili-search' &&
                adapters[request.operation].params.map((key) => {
                    const field = parameters[key];
                    const value = request.params?.[key] ?? field.initial;
                    const update = (next: string) => change({ ...request, params: { ...request.params, [key]: next } });
                    return (
                        <label className={'options' in field ? undefined : 'query'} key={key}>
                            {t[key]}
                            {'options' in field ? (
                                <Select value={value} onChange={(e) => update(e.target.value)}>
                                    {field.options.map((option) => (
                                        <option key={option} value={option}>
                                            {t[option]}
                                        </option>
                                    ))}
                                </Select>
                            ) : (
                                <Input
                                    type={key === 'query' || key === 'search' ? 'search' : 'text'}
                                    required={field.flag === null}
                                    placeholder={field.example || undefined}
                                    title={field.flag ? t.optional : undefined}
                                    pattern={String.raw`(?!\s*-).*\S.*`}
                                    maxLength={200}
                                    value={value}
                                    onChange={(e) => update(e.target.value)}
                                />
                            )}
                        </label>
                    );
                })}
            {request.operation === 'bilibili-search' && (
                <>
                    <label className="query">
                        {t.query}
                        <Input
                            type="search"
                            value={request.query}
                            required
                            maxLength={200}
                            pattern={String.raw`(?!\s*-).*\S.*`}
                            onChange={(e) => change({ ...request, query: e.target.value })}
                        />
                    </label>
                    <label>
                        {t.type}
                        <Select
                            value={request.type}
                            onChange={(e) => change({ ...request, type: e.target.value === 'user' ? 'user' : 'video', days: 0 })}
                        >
                            <option value="video">{t.video}</option>
                            <option value="user">{t.user}</option>
                        </Select>
                    </label>
                    <label>
                        {t.page}
                        <Input
                            type="number"
                            min={1}
                            max={1000}
                            required
                            value={request.page || ''}
                            onChange={(e) => change({ ...request, page: Number(e.target.value) })}
                        />
                    </label>
                    {request.type === 'video' && (
                        <label>
                            {t.days}
                            <Select value={request.days} onChange={(e) => change({ ...request, days: Number(e.target.value) })}>
                                <option value={0}>{t.any}</option>
                                <option value={7}>{t.week}</option>
                                <option value={30}>{t.month}</option>
                                <option value={365}>{t.year}</option>
                            </Select>
                        </label>
                    )}
                </>
            )}
            <label>
                {t.pageSize}
                <Input
                    type="number"
                    min={1}
                    max={adapters[request.operation].max}
                    required
                    value={request.limit || ''}
                    onChange={(e) => change({ ...request, limit: Number(e.target.value) })}
                />
            </label>
        </>
    );
}

function Details({ item }: { item: Summary }) {
    const t = useText();
    const locale = useAppLocale();
    const r = item.request;
    return (
        <span className="details">
            {new Date(item.createdAt).toLocaleString(locale)}
            {r.operation !== 'bilibili-search' &&
                adapters[r.operation].params.map((key) => {
                    const value = r.params?.[key];
                    return value ? (
                        <span key={key}>
                            {' '}
                            · {t[key]} {parameterLabel(key, value, t)}
                        </span>
                    ) : null;
                })}
            {r.operation === 'bilibili-search' && (
                <>
                    {' '}
                    · {r.query} · {t[r.type]}
                    {r.days > 0 && ' · ' + (r.days === 7 ? t.week : r.days === 30 ? t.month : t.year)}
                </>
            )}
            {' · '}
            {t.page} {(r.page ?? 1).toLocaleString(locale)} · {t.pageSize} {r.limit.toLocaleString(locale)}
        </span>
    );
}

function sameRequest(a: RequestSpec, b: RequestSpec) {
    if (a.operation !== b.operation || a.limit !== b.limit || (a.page ?? 1) !== (b.page ?? 1)) return false;
    if (a.operation === 'bilibili-search' || b.operation === 'bilibili-search') {
        return (
            a.operation === 'bilibili-search' &&
            b.operation === 'bilibili-search' &&
            a.type === b.type &&
            a.query === b.query &&
            a.days === b.days
        );
    }
    return adapters[a.operation].params.every((key) => a.params?.[key] === b.params?.[key]);
}

function Workspace({ items: snapshots, sample, debugMode }: HistoryPage) {
    const client = useDory();
    const context = useDoryContext();
    const history = context.viewId === 'history';
    const t = useText();
    const locale = useAppLocale();
    const invoke = useInvoke();
    const cache = useQueryClient();
    const restored = useQuery({
        queryKey: ['selected'],
        queryFn: ({ signal }) => client.storage.get({ signal }),
        enabled: !history,
        staleTime: Infinity,
    });
    const [chosen, setChosen] = useState<Summary>();
    const [draft, setDraft] = useState<RequestSpec>();
    const sites = siteOrder(locale);
    const items = snapshots.filter((item) => sites.includes(adapters[item.request.operation].site));
    const defaultOperation = locale === 'zh' ? 'bilibili-hot' : 'github-trending-repos';
    const [collapsed, setCollapsed] = useState<Site>();
    // A saved selection or history link takes precedence over the locale default.
    const current =
        items.find((item) => item.id === (chosen?.id ?? restored.data?.table)) ??
        items.find((item) => item.request.operation === defaultOperation);
    const request = draft && sites.includes(adapters[draft.operation].site) ? draft : (current?.request ?? defaults(defaultOperation));
    const op = request.operation;
    const adapter = adapters[op];
    const activeSection = useRef<HTMLElement>(null);
    useEffect(() => {
        const reveal = () => activeSection.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        reveal();
        window.addEventListener('resize', reveal);
        return () => window.removeEventListener('resize', reveal);
    }, [op, collapsed, locale]);
    const selected = !draft || current?.request.operation === op ? current : items.find((i) => i.request.operation === op);
    const controller = useRef<AbortController | null>(null);
    useEffect(() => () => controller.current?.abort(), []);
    const [mode, setMode] = useState<'embedded' | 'chrome'>('embedded');
    const [confirmClear, setConfirmClear] = useState(false);
    const embedded = mode === 'embedded';
    const showBrowser = !sample && (history ? items.some((item) => adapters[item.request.operation].browser) : adapter.browser);
    const envMode = showBrowser ? mode : 'public';
    const supportsBrowser =
        context.capabilities.includes('data.scan') &&
        context.methods.includes('browserSession') &&
        context.methods.includes('collectWithBrowser');
    const service = useQuery({
        queryKey: ['browserSession'],
        queryFn: ({ signal }) => invoke<{ available: boolean }>('browserSession', { action: 'status' }, signal),
        enabled: showBrowser && embedded && supportsBrowser,
        staleTime: Infinity,
    });
    const session = useMutation({
        mutationFn: (args: { action: 'login' | 'clear'; site: string }) => invoke<null>('browserSession', args),
    });
    const env = useQuery({
        queryKey: ['environment', debugMode, envMode],
        queryFn: ({ signal }) => invoke<Environment>('checkEnvironment', { mode: envMode }, signal),
        enabled: context.methods.includes('checkEnvironment'),
        staleTime: 60000,
    });
    const nav = useMutation({
        mutationFn: ({ view, table }: { view: string; table?: string }) =>
            client.workspace.openView({ view, params: table ? { table } : undefined }),
    });
    const collect = useMutation({
        mutationFn: (spec: RequestSpec) => {
            controller.current = new AbortController();
            session.reset();
            setConfirmClear(false);
            const source = adapters[spec.operation];
            const args = debugMode ? { ...spec, dataMode: debugMode } : spec;
            if (sample) return invoke<Summary>('collect', args, controller.current.signal);
            if (embedded && source.browser) {
                return invoke<Summary>('collectWithBrowser', { ...args, site: source.site }, controller.current.signal);
            }
            return invoke<Summary>('collect', source.browser ? { ...args, mode } : args, controller.current.signal);
        },
        onError: (error, spec) => {
            const source = adapters[spec.operation];
            if (embedded && source.browser && errorKey(error) === 'login' && service.data?.available) {
                session.mutate({ action: 'login', site: source.site });
            }
        },
        onSuccess: (item) => {
            selectSnapshot(item);
            cache.setQueryData<HistoryPage>(['history'], (prev) => ({
                ...prev,
                items: [item, ...(prev?.items ?? [])],
                skipped: prev?.skipped ?? 0,
            }));
            void cache.invalidateQueries({ queryKey: ['history'] });
            if (history) nav.mutate({ view: 'home', table: item.id });
        },
        onSettled: () => {
            controller.current = null;
        },
    });
    const form = useRef<HTMLFormElement>(null);
    // Sandboxed Dory frames disallow native form submission.
    function start() {
        if (canCollect(request) && !busy && form.current?.reportValidity()) {
            collect.mutate(request.operation === 'bilibili-search' ? request : { ...request, page: 1 });
        }
    }
    const pending = collect.isPending;
    const busy = pending || session.isPending || nav.isPending;
    function canCollect(spec: RequestSpec) {
        if (sample || !embedded || !adapters[spec.operation].browser) return context.methods.includes('collect');
        return supportsBrowser && (env.data?.demo || service.data?.available);
    }
    function resetBrowser() {
        session.reset();
        collect.reset();
        setConfirmClear(false);
    }
    function manage(action: 'login' | 'clear') {
        resetBrowser();
        session.mutate({ action, site: adapter.site });
    }
    function selectSnapshot(item: Summary) {
        setChosen(item);
        setDraft(item.request);
        if (!history) void client.storage.set({ table: item.id }).catch(() => {});
    }
    function choose(operation: Operation) {
        const latest = items.find((i) => i.request.operation === operation);
        if (latest) selectSnapshot(latest);
        else {
            setChosen(undefined);
            setDraft(defaults(operation));
        }
        resetBrowser();
    }
    const page = selected?.request.page ?? 1;
    const changed = selected && !sameRequest(request, selected.request);
    const more =
        selected &&
        page < collectionWindow(selected.request).lastPage &&
        (selected.hasMore ?? (op === 'bilibili-search' || selected.count === selected.request.limit));
    function turnPage(direction: -1 | 1) {
        if (!selected || changed || busy || !canCollect(selected.request) || (direction === -1 ? page <= 1 : !more)) return;
        const next = { ...selected.request, page: page + direction };
        if (direction === -1) {
            const previous = items.find((item) => item.createdAt <= selected.createdAt && sameRequest(item.request, next));
            if (previous) {
                resetBrowser();
                selectSnapshot(previous);
                return;
            }
        }
        collect.mutate(next);
    }
    const envMessage =
        env.isFetching || service.isFetching
            ? t.loading
            : env.error
              ? t[errorKey(env.error)]
              : env.data?.demo
                ? t.demo
                : !showBrowser
                  ? t.public
                  : embedded
                    ? service.data?.available
                        ? t.ready
                        : debugMode
                          ? t.builtin
                          : t.upgradeHost
                    : env.data?.bridge
                      ? t.connected
                      : env.data?.bridge === false
                        ? t.bridge
                        : t.unknown;
    const alert = session.error ?? collect.error ?? nav.error;
    const message = alert && embedded && errorKey(alert) === 'login' ? t.loginNeeded : alert ? t[errorKey(alert)] : null;
    return (
        <div className="studio">
            <aside>
                <div className="brand">
                    <SquareTerminal size={22} />
                    Web Data
                </div>
                <nav aria-label={t.sites}>
                    {history ? (
                        <Button variant="outline" onClick={() => nav.mutate({ view: 'home' })}>
                            <Database />
                            {t.sites}
                        </Button>
                    ) : (
                        <div className="site-list">
                            {sites.map((site) => {
                                const actions = operations.filter((key) => adapters[key].site === site);
                                const active = adapter.site === site;
                                const expanded = active && collapsed !== site;
                                return (
                                    <section key={site} ref={active ? activeSection : undefined}>
                                        <h2>
                                            <NavigationItem
                                                type="button"
                                                className="site-toggle"
                                                aria-expanded={expanded}
                                                disabled={busy}
                                                onClick={() => {
                                                    setCollapsed(expanded ? site : undefined);
                                                    if (!active) choose(actions[0]);
                                                }}
                                            >
                                                <ChevronRight aria-hidden="true" />
                                                {t[site]}
                                            </NavigationItem>
                                        </h2>
                                        {expanded &&
                                            actions.map((key) => (
                                                <NavigationItem
                                                    className="item"
                                                    type="button"
                                                    aria-pressed={key === op}
                                                    key={key}
                                                    onClick={() => choose(key)}
                                                    disabled={busy}
                                                >
                                                    {adapters[key].command === 'search' ? <Search /> : <TrendingUp />}
                                                    {t[key]}
                                                </NavigationItem>
                                            ))}
                                    </section>
                                );
                            })}
                        </div>
                    )}
                    <NavigationItem
                        className="item history"
                        type="button"
                        aria-pressed={history}
                        disabled={busy || history}
                        onClick={() => nav.mutate({ view: 'history' })}
                    >
                        <History />
                        {t.history}
                        <span>{items.length.toLocaleString(locale)}</span>
                    </NavigationItem>
                </nav>
                {!sample && context.methods.includes('checkEnvironment') && (
                    <div className="environment">
                        {showBrowser && (
                            <label className="browser-mode">
                                {t.browserMode}
                                <Select
                                    value={mode}
                                    disabled={busy}
                                    onChange={(e) => {
                                        resetBrowser();
                                        setMode(e.target.value === 'chrome' ? 'chrome' : 'embedded');
                                    }}
                                >
                                    <option value="embedded">{t.builtin}</option>
                                    <option value="chrome">{t.chrome}</option>
                                </Select>
                            </label>
                        )}
                        <div>
                            <span title="OpenCLI">
                                {t.engine} {env.data?.version}
                            </span>
                            <Button
                                size="icon"
                                variant="ghost"
                                title={t.refresh}
                                aria-label={t.refresh}
                                onClick={() => {
                                    void env.refetch();
                                    if (showBrowser && embedded && supportsBrowser) void service.refetch();
                                }}
                                disabled={env.isFetching}
                            >
                                <RefreshCw className={env.isFetching ? 'spin' : ''} />
                            </Button>
                        </div>
                        <small role="status">{envMessage}</small>
                    </div>
                )}
            </aside>
            <AppPage
                title={
                    history ? (
                        t.history
                    ) : (
                        <>
                            {t[adapter.site]} <ChevronRight /> {t[op]}
                        </>
                    )
                }
                actions={
                    <Toolbar>
                        {!history && !sample && (
                            <span className="source">
                                {adapter.browser ? <Monitor /> : <Globe2 />}
                                {adapter.browser ? (embedded ? t.builtin : t.chrome) : t.public}
                            </span>
                        )}
                        {sample && <span className="source">{t.demo}</span>}
                    </Toolbar>
                }
            >
                {sample && (
                    <div className="progress" role="status">
                        {t.sampleHint}
                    </div>
                )}
                {debugMode === 'live' && showBrowser && embedded && !service.isPending && !service.data?.available && (
                    <div className="session">
                        <span>{t.debugChrome}</span>
                        <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => {
                                resetBrowser();
                                setMode('chrome');
                            }}
                        >
                            {t.chrome}
                        </Button>
                    </div>
                )}
                {message && <div role="alert">{message}</div>}
                {session.isSuccess && (
                    <div className="progress" role="status">
                        {session.variables.action === 'clear' ? t.cleared : t.closeLogin}
                    </div>
                )}
                {confirmClear && (
                    <Dialog title={t.resetLogin} closeLabel={t.cancel} onClose={() => setConfirmClear(false)}>
                        <p>{t.resetConfirm}</p>
                        <Toolbar>
                            <Button variant="outline" onClick={() => setConfirmClear(false)}>
                                {t.cancel}
                            </Button>
                            <Button onClick={() => manage('clear')}>{t.resetLogin}</Button>
                        </Toolbar>
                    </Dialog>
                )}
                {history ? (
                    <section className="archive">
                        {!items.length && <EmptyState>{t.noHistory}</EmptyState>}
                        {items.map((item) => (
                            <div className="entry" key={item.id}>
                                <Clock3 />
                                <div>
                                    <strong>
                                        {t[adapters[item.request.operation].site]} · {t[item.request.operation]}
                                    </strong>
                                    <Details item={item} />
                                </div>
                                <span>
                                    {item.count.toLocaleString(locale)} {t.rows}
                                </span>
                                <Button variant="outline" disabled={busy} onClick={() => nav.mutate({ view: 'home', table: item.id })}>
                                    {t.open}
                                    <ArrowUpRight />
                                </Button>
                                {canCollect(item.request) && (
                                    <Button variant="outline" disabled={busy} onClick={() => collect.mutate(item.request)}>
                                        <RefreshCw />
                                        {sample ? t.loadSample : t.repeat}
                                    </Button>
                                )}
                            </div>
                        ))}
                        {pending && <Button onClick={() => controller.current?.abort()}>{t.cancel}</Button>}
                    </section>
                ) : restored.isPending ? (
                    <Loading />
                ) : (
                    <>
                        <form
                            ref={form}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.target instanceof HTMLInputElement) {
                                    e.preventDefault();
                                    start();
                                }
                            }}
                        >
                            <fieldset disabled={busy}>
                                <Parameters
                                    request={request}
                                    change={(next) => {
                                        setDraft(next);
                                        collect.reset();
                                    }}
                                />
                            </fieldset>
                            {canCollect(request) &&
                                (pending ? (
                                    <Button size="sm" key="stop" variant="outline" onClick={() => controller.current?.abort()}>
                                        <Square />
                                        {t.cancel}
                                    </Button>
                                ) : (
                                    <Button size="sm" key="start" disabled={busy} onClick={start}>
                                        <Play />
                                        {sample ? t.loadSample : t.start}
                                    </Button>
                                ))}
                            {!sample && embedded && adapter.browser && supportsBrowser && service.data?.available && !env.data?.demo && (
                                <div className="session-actions">
                                    <Button size="sm" variant="outline" disabled={busy} onClick={() => manage('login')}>
                                        {t.signIn}
                                    </Button>
                                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmClear(true)}>
                                        {t.resetLogin}
                                    </Button>
                                </div>
                            )}
                        </form>
                        {pending && <Loading delay={0}>{t.collecting}</Loading>}
                        {selected ? (
                            <section className="output" hidden={pending}>
                                <div className="summary">
                                    <h2>{t.results}</h2>
                                    <span>
                                        {selected.count.toLocaleString(locale)} {t.rows}
                                    </span>
                                    <Details item={selected} />
                                    {!sample &&
                                        !env.data?.demo &&
                                        context.capabilities.includes('catalog.list') &&
                                        context.capabilities.includes('schema.read') && (
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                onClick={() => nav.mutate({ view: 'dory.explorer', table: selected.id })}
                                            >
                                                {t.inspect}
                                                <ArrowUpRight />
                                            </Button>
                                        )}
                                </div>
                                <Results key={selected.id} item={selected} preview={!!sample || !!debugMode} />
                                {canCollect(selected.request) && (
                                    <footer className="dory-pagination source-pages">
                                        <span role="status">
                                            {changed ? t.applyChanges : !more ? t.endOfList : sample ? null : t.fetchNext}
                                        </span>
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            disabled={busy || changed || page <= 1}
                                            onClick={() => turnPage(-1)}
                                        >
                                            <ChevronLeft />
                                            {t.previous}
                                        </Button>
                                        <span aria-live="polite">
                                            {t.page} {page.toLocaleString(locale)}
                                        </span>
                                        <Button size="sm" variant="outline" disabled={busy || changed || !more} onClick={() => turnPage(1)}>
                                            {t.next}
                                            <ChevronRight />
                                        </Button>
                                    </footer>
                                )}
                            </section>
                        ) : pending ? null : (
                            <EmptyState>
                                <Database />
                                {sample ? t.sampleEmpty : t.empty}
                            </EmptyState>
                        )}
                    </>
                )}
            </AppPage>
        </div>
    );
}

export default function App() {
    const t = useText();
    const context = useDoryContext();
    const invoke = useInvoke();
    const allowed = context.methods.includes('listSnapshots') && context.capabilities.includes('data.scan');
    const history = useQuery({
        queryKey: ['history'],
        queryFn: ({ signal }) => invoke<HistoryPage>('listSnapshots', {}, signal),
        enabled: allowed,
    });
    if (!allowed) return <EmptyState>{t.denied}</EmptyState>;
    if (history.isPending) return <Loading />;
    if (history.isError)
        return (
            <div role="alert">
                {t.storage}
                <Button onClick={() => void history.refetch()}>{t.refresh}</Button>
            </div>
        );
    return (
        <>
            {history.data.skipped > 0 && (
                <div role="alert">
                    {t.skipped} ({history.data.skipped.toLocaleString(context.locale)})
                </div>
            )}
            <Workspace {...history.data} />
        </>
    );
}
