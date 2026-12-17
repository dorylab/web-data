import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Environment, RequestSpec } from '../../shared/model.ts';
import { argv, FailureCode, object } from './adapters.ts';

// Resolve only the dependency installed in this driver's bundle. The packaged
// Electron utility process can start its own Node runtime without a shell.
function cliEntry() {
    try {
        const entry = typeof __filename === 'string' ? __filename : join(process.cwd(), 'driver/index.cjs');
        return createRequire(entry).resolve('@jackwener/opencli');
    } catch {
        throw new FailureCode('missing');
    }
}
export function run(
    file: string,
    args: string[],
    signal: AbortSignal,
    timeout = 20000,
    endpoint?: string,
): Promise<{ status: number | null; stdout: string }> {
    signal.throwIfAborted();
    return new Promise((resolve, reject) => {
        const child = spawn(file, args, {
            shell: false,
            stdio: ['ignore', 'pipe', 'ignore'],
            cwd: tmpdir(),
            env: {
                HOME: homedir(),
                ...(endpoint ? { OPENCLI_CDP_ENDPOINT: endpoint } : {}),
                TMPDIR: tmpdir(),
                LANG: 'en_US.UTF-8',
                PATH: '/usr/bin:/bin:/usr/sbin:/sbin',
                OPENCLI_CONFIG_DIR: join(homedir(), 'Library', 'Application Support', 'Dory', 'OpenCLI Studio'),
                ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
            },
        });
        const chunks: Buffer[] = [];
        let size = 0;
        const stop = (error: FailureCode) => {
            child.kill('SIGKILL');
            reject(error);
        };
        const abort = () => stop(new FailureCode('cancelled'));
        const timer = setTimeout(() => stop(new FailureCode('timeout')), timeout);
        signal.addEventListener('abort', abort, { once: true });
        child.stdout.on('data', (chunk: Buffer) => {
            size += chunk.length;
            if (size > 2 * 1024 * 1024) return stop(new FailureCode('large'));
            chunks.push(chunk);
        });
        child.once('error', () => reject(new FailureCode('missing')));
        child.once('close', (status) => {
            signal.removeEventListener('abort', abort);
            clearTimeout(timer);
            resolve({ status, stdout: Buffer.concat(chunks).toString('utf8') });
        });
    });
}
export function decode({ status, stdout }: { status: number | null; stdout: string }): unknown {
    if (status === 66) return [];
    if (status === 69) throw new FailureCode('bridge');
    if (status === 77) throw new FailureCode('login');
    if (status === 75) throw new FailureCode('timeout');
    if (status === 78 || status === 2) throw new FailureCode('incompatible');
    let result: unknown;
    try {
        result = JSON.parse(stdout);
    } catch {
        throw new FailureCode('response');
    }
    if (!object(result)) throw new FailureCode('response');
    if (status !== 0 || result.ok !== true) {
        const code = object(result.error) ? result.error.code : null;
        throw new FailureCode(
            code === 'AUTH_REQUIRED' ? 'login' : code === 'BROWSER_CONNECT' ? 'bridge' : code === 'TIMEOUT' ? 'timeout' : 'failed',
        );
    }
    return result.data;
}
// Commander treats a packaged Electron executable as the CLI itself and otherwise
// interprets the script path as a subcommand. Keep Node's two leading arguments.
function cliArgs(file: string, ...args: string[]) {
    return process.versions.electron ? ['--import', 'data:text/javascript,process.defaultApp=true', file, ...args] : [file, ...args];
}
async function detect(signal: AbortSignal) {
    const file = cliEntry();
    const version = (await run(process.execPath, cliArgs(file, '--version'), signal, 2500)).stdout.trim();
    if (!/^2\.(?:[1-9]\d*)\.\d+$/.test(version)) throw new FailureCode('incompatible');
    return { file, version };
}
export async function environment(signal: AbortSignal, checkChrome = false): Promise<Environment> {
    const { file, version } = await detect(signal);
    if (!checkChrome) return { version, bridge: null, demo: false };
    let bridge: boolean | null = null;
    try {
        const report = decode(await run(process.execPath, cliArgs(file, 'daemon', 'status'), signal, 7000));
        if (object(report) && report.running === false) bridge = false;
        else if (object(report) && typeof report.extensionConnected === 'boolean') {
            bridge = report.extensionConnected && (!object(report.connectivity) || report.connectivity.ok === true);
        }
    } catch {
        signal.throwIfAborted();
    }
    return { version, bridge, demo: false };
}
export async function execute(request: RequestSpec, signal: AbortSignal, endpoint?: string) {
    const deadline = AbortSignal.timeout(20000);
    const operation = AbortSignal.any([deadline, signal]);
    try {
        const { file } = await detect(operation);
        return decode(await run(process.execPath, cliArgs(file, ...argv(request)), operation, 20000, endpoint));
    } catch (error) {
        if (endpoint && error instanceof FailureCode && error.code === 'bridge') throw new FailureCode('embeddedFailed');
        if (deadline.aborted) throw new FailureCode('timeout');
        throw error;
    }
}
