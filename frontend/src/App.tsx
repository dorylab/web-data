import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Input, Select, Loading, EmptyState, useAppLocale, useDory, useDoryContext } from '@getdory/app-ui';
import {
    ArrowUpRight,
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
                {t.limit}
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
                    · {r.query} · {t[r.type]} · {t.page} {r.page.toLocaleString(locale)}
                    {r.days > 0 && ' · ' + (r.days === 7 ? t.week : r.days === 30 ? t.month : t.year)}
                </>
            )}
            {' · '}
            {t.limit} {r.limit.toLocaleString(locale)}
        </span>
    );
}

function Workspace({ items }: { items: Summary[] }) {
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
    const defaultOperation = locale === 'zh' ? 'bilibili-hot' : 'github-trending-repos';
    const [collapsed, setCollapsed] = useState<Site>();
    // A saved selection or history link takes precedence over the locale default.
    const current =
        items.find((item) => item.id === (chosen?.id ?? restored.data?.table)) ??
        items.find((item) => item.request.operation === defaultOperation);
    const request = draft ?? current?.request ?? defaults(defaultOperation);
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
    const showBrowser = history ? items.some((item) => adapters[item.request.operation].browser) : adapter.browser;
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
        queryKey: ['environment', envMode],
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
            if (embedded && source.browser) {
                return invoke<Summary>('collectWithBrowser', { ...spec, site: source.site }, controller.current.signal);
            }
            return invoke<Summary>('collect', source.browser ? { ...spec, mode } : spec, controller.current.signal);
        },
        onError: (error, spec) => {
            const source = adapters[spec.operation];
            if (embedded && source.browser && errorKey(error) === 'login' && service.data?.available) {
                session.mutate({ action: 'login', site: source.site });
            }
        },
        onSuccess: (item) => {
            setChosen(item);
            setDraft(item.request);
            cache.setQueryData<HistoryPage>(['history'], (prev) => ({
                items: [item, ...(prev?.items ?? [])],
                skipped: prev?.skipped ?? 0,
            }));
            void cache.invalidateQueries({ queryKey: ['history'] });
            if (history) nav.mutate({ view: 'home', table: item.id });
            else void client.storage.set({ table: item.id }).catch(() => {});
        },
        onSettled: () => {
            controller.current = null;
        },
    });
    const form = useRef<HTMLFormElement>(null);
    // Sandboxed Dory frames disallow native form submission.
    function start() {
        if (canCollect(request) && !busy && form.current?.reportValidity()) collect.mutate(request);
    }
    const pending = collect.isPending;
    const busy = pending || session.isPending;
    function canCollect(spec: RequestSpec) {
        if (!embedded || !adapters[spec.operation].browser) return context.methods.includes('collect');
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
    function choose(operation: Operation) {
        const latest = items.find((i) => i.request.operation === operation);
        setChosen(latest);
        if (latest) void client.storage.set({ table: latest.id }).catch(() => {});
        setDraft(latest?.request ?? defaults(operation));
        resetBrowser();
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
                        : t.upgradeHost
                    : env.data?.bridge
                      ? t.connected
                      : env.data?.bridge === false
                        ? t.bridge
                        : t.unknown;
    const alert = session.error ?? collect.error ?? nav.error;
    const message = alert && embedded && errorKey(alert) === 'login' ? t.loginNeeded : alert ? t[errorKey(alert)] : null;
    return (
        <main className="studio">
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
                                            <button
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
                                            </button>
                                        </h2>
                                        {expanded &&
                                            actions.map((key) => (
                                                <button
                                                    className="item"
                                                    type="button"
                                                    aria-pressed={key === op}
                                                    key={key}
                                                    onClick={() => choose(key)}
                                                    disabled={busy}
                                                >
                                                    {adapters[key].command === 'search' ? <Search /> : <TrendingUp />}
                                                    {t[key]}
                                                </button>
                                            ))}
                                    </section>
                                );
                            })}
                        </div>
                    )}
                    <button
                        className="item history"
                        type="button"
                        aria-pressed={history}
                        disabled={busy || history}
                        onClick={() => nav.mutate({ view: 'history' })}
                    >
                        <History />
                        {t.history}
                        <span>{items.length.toLocaleString(locale)}</span>
                    </button>
                </nav>
                {context.methods.includes('checkEnvironment') && (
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
                            <button
                                type="button"
                                title={t.refresh}
                                aria-label={t.refresh}
                                onClick={() => {
                                    void env.refetch();
                                    if (showBrowser && embedded && supportsBrowser) void service.refetch();
                                }}
                                disabled={env.isFetching}
                            >
                                <RefreshCw className={env.isFetching ? 'spin' : ''} />
                            </button>
                        </div>
                        <small role="status">{envMessage}</small>
                    </div>
                )}
            </aside>
            <article>
                <header>
                    <h1>
                        {history ? (
                            t.history
                        ) : (
                            <>
                                {t[adapter.site]} <ChevronRight />
                                {t[op]}
                            </>
                        )}
                    </h1>
                    {!history && (
                        <span className="source">
                            {adapter.browser ? <Monitor /> : <Globe2 />}
                            {adapter.browser ? (embedded ? t.builtin : t.chrome) : t.public}
                        </span>
                    )}
                </header>
                {message && <div role="alert">{message}</div>}
                {session.isSuccess && (
                    <div className="progress" role="status">
                        {session.variables.action === 'clear' ? t.cleared : t.closeLogin}
                    </div>
                )}
                {!history && embedded && adapter.browser && supportsBrowser && service.data?.available && !env.data?.demo && (
                    <div className="session">
                        {confirmClear ? (
                            <>
                                <span>{t.resetConfirm}</span>
                                <Button variant="outline" onClick={() => setConfirmClear(false)}>
                                    {t.cancel}
                                </Button>
                                <Button onClick={() => manage('clear')}>{t.resetLogin}</Button>
                            </>
                        ) : (
                            <>
                                <Button variant="outline" disabled={busy} onClick={() => manage('login')}>
                                    {t.signIn}
                                </Button>
                                <Button variant="outline" disabled={busy} onClick={() => setConfirmClear(true)}>
                                    {t.resetLogin}
                                </Button>
                            </>
                        )}
                    </div>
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
                                        {t.repeat}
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
                                    <Button key="stop" variant="outline" onClick={() => controller.current?.abort()}>
                                        <Square />
                                        {t.cancel}
                                    </Button>
                                ) : (
                                    <Button key="start" disabled={busy} onClick={start}>
                                        <Play />
                                        {t.start}
                                    </Button>
                                ))}
                        </form>
                        {pending && (
                            <div className="progress" role="status">
                                <RefreshCw className="spin" />
                                {t.collecting}
                            </div>
                        )}
                        {selected ? (
                            <section className="output">
                                <div className="summary">
                                    <h2>{t.results}</h2>
                                    <Details item={selected} />
                                    {!env.data?.demo &&
                                        context.capabilities.includes('catalog.list') &&
                                        context.capabilities.includes('schema.read') && (
                                            <button type="button" onClick={() => nav.mutate({ view: 'dory.explorer', table: selected.id })}>
                                                {t.inspect}
                                                <ArrowUpRight />
                                            </button>
                                        )}
                                </div>
                                <Results key={selected.id} item={selected} />
                            </section>
                        ) : (
                            <EmptyState>
                                <Database />
                                {t.empty}
                            </EmptyState>
                        )}
                    </>
                )}
            </article>
        </main>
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
            <Workspace items={history.data.items} />
        </>
    );
}
