import { createRequire } from 'node:module';
import { CDPBridge } from '@jackwener/opencli/browser/cdp';
import { buildEvaluateExpression } from '@jackwener/opencli/browser/utils';
import { executePipeline } from '@jackwener/opencli/pipeline';
import { getRegistry } from '@jackwener/opencli/registry';
import { adapters, type RequestSpec } from '../../shared/model.ts';
import { FailureCode } from './adapters.ts';

type Page = Awaited<ReturnType<CDPBridge['connect']>>;

// OpenCLI's read adapters can turn a rejected fetch into an empty list. Check the
// response before that mapping. The local fetch binding exists only for this
// expression in Dory's isolated world and never replaces the site's global fetch.
function checkedExpression(expression: string) {
    return `(async () => {
        const loginPage = url => url.hostname === 'passport.bilibili.com' ||
            /^\\/(signin|login|account\\/unhuman)(?:\\/|$)/.test(url.pathname);
        if (loginPage(location)) return { error: 'login' };
        let error;
        const fetch = async (...args) => {
            const response = await globalThis.fetch(...args);
            const url = new URL(response.url || args[0], location.href);
            if (loginPage(url) || [401, 403, 412].includes(response.status)) {
                error = 'login';
            } else if (!response.ok) {
                error = 'response';
            } else if (url.hostname === 'api.bilibili.com') {
                const body = await response.clone().json();
                const nav = url.pathname === '/x/web-interface/nav' && body.data?.wbi_img;
                if (!nav && [-101, -111, -403].includes(body.code)) error = 'login';
                else if (!nav && body.code) error = 'response';
                else if (url.pathname === '/x/web-interface/wbi/search/type' && !Array.isArray(body.data?.result)) error = 'response';
            }
            if (error) throw Error(error);
            return response;
        };
        try {
            const value = await (${expression});
            return error ? { error } : { value };
        } catch {
            return { error: error || 'response' };
        }
    })()`;
}

function checkResponses(page: Page) {
    const evaluate = page.evaluate.bind(page);
    page.evaluate = async function <T>(input: Parameters<typeof buildEvaluateExpression>[0], ...args: unknown[]): Promise<T> {
        const result = await evaluate<{ value: T } | { error: 'login' | 'response' }>(
            checkedExpression(buildEvaluateExpression(input, args)),
        );
        if ('error' in result) throw new FailureCode(result.error);
        return result.value;
    };
}

export async function collectEmbedded(request: RequestSpec, entry: string, endpoint: string, signal: AbortSignal) {
    const adapter = adapters[request.operation];
    if (!adapter.browser) throw new FailureCode('invalid');
    const bridge = new CDPBridge();
    const close = () => void bridge.close();
    signal.throwIfAborted();
    signal.addEventListener('abort', close, { once: true });
    try {
        // Load only the pinned package's three allowed read adapters. The CLI
        // entry is dist/src/main.js and its bundled commands live in clis/.
        const require = createRequire(entry);
        const key = adapter.site + '/' + adapter.command;
        require('../../clis/' + key + '.js');
        const command = getRegistry().get(key);
        if (!command || command.browser === false || command.access !== 'read') throw new FailureCode('incompatible');
        const page = await bridge.connect({ cdpEndpoint: endpoint });
        signal.throwIfAborted();
        checkResponses(page);
        if (command.pipeline) return await executePipeline(page, command.pipeline, { args: { limit: request.limit }, stepRetries: 0 });
        if (request.operation !== 'bilibili-search' || !command.func || typeof command.navigateBefore !== 'string')
            throw new FailureCode('incompatible');
        await page.goto(command.navigateBefore);
        const { query, type, page: pageNumber, limit } = request;
        return await command.func(page, { query, type, page: pageNumber, limit });
    } catch (error) {
        signal.throwIfAborted();
        if (error instanceof FailureCode) throw error;
        throw new FailureCode('embeddedFailed');
    } finally {
        signal.removeEventListener('abort', close);
        await bridge.close();
    }
}
