import { useDory } from '@getdory/app-ui';
import type { Failure, Reply } from '../../shared/model.ts';

export class RequestError extends Error {
    constructor(readonly key: Failure) {
        super(key);
    }
}
export function errorKey(error: unknown): Failure {
    if (error instanceof RequestError) return error.key;
    if (error instanceof Error) {
        if (error.name === 'AbortError' || error.message === 'CANCELLED') return 'cancelled';
        if (error.name === 'TimeoutError' || error.message.includes('TIMEOUT')) return 'timeout';
    }
    return 'failed';
}
export function useInvoke() {
    const client = useDory();
    return async function invoke<T>(method: string, args: Record<string, unknown>, signal?: AbortSignal) {
        const reply = await client.driver.invoke<Reply<T>>(method, args, { signal });
        if (!reply.ok) throw new RequestError(reply.error);
        return reply.data;
    };
}
