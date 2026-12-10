export class RemoteCallError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'RemoteCallError';
  }
}

export function unwrapRemote<T>(result: any): T {
  if (result && typeof result === 'object' && 'ok' in result) {
    if (result.ok) return result.value as T;
    const error = result.error ?? {};
    throw new RemoteCallError(
      error.code ?? 'session-import/error',
      error.message ?? 'Session import request failed',
      error.details,
    );
  }
  return result as T;
}

function remoteNamespace(ctx: any): any {
  try {
    const remote = (typeof ctx?.get === 'function' ? ctx.get('remote') : undefined) ?? ctx?.remote;
    return remote?.dshSessionImport;
  } catch {
    return undefined;
  }
}

export async function rpc<T = any>(
  ctx: any,
  endpoint: string,
  payload: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<T> {
  const namespace = remoteNamespace(ctx);
  const method = namespace?.[endpoint];
  if (typeof method === 'function') {
    return unwrapRemote<T>(await method.call(namespace, payload, signal));
  }
  const response = await ctx.connection.rpc.call(
    '/api',
    'dshSessionImport/call',
    { args: { endpoint, payload } },
    signal,
  );
  return unwrapRemote<T>(response);
}
