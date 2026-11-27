import {
  CapabilitiesSchema,
  JobSchema,
  ResultSchema,
  validateJobContext,
  type Job,
} from '@gateway/contracts';

export type ConnectorErrorCode =
  | 'INVALID_REQUEST'
  | 'UNAUTHORIZED'
  | 'EXPIRED'
  | 'UNSUPPORTED_OPERATION'
  | 'INVALID_RESPONSE'
  | 'TRANSPORT_FAILED'
  | 'SUBMISSION_UNCERTAIN';

/** Messages deliberately exclude provider bodies, URLs, prompts and credentials. */
export class ConnectorError extends Error {
  constructor(public readonly code: ConnectorErrorCode) {
    super(code);
    this.name = 'ConnectorError';
  }
}

export interface TransportRequest {
  method: 'GET' | 'POST';
  path: string;
  body?: Job;
}

/** Implementations authenticate each request; a source identifier is not proof of identity. */
export interface AuthenticatedTransport {
  request(request: TransportRequest): Promise<unknown>;
}

export interface ConnectorContext {
  sourceSystem: string;
  allowedOrigins: readonly string[];
  now?: () => number;
}

export function createGatewayClient(
  transport: AuthenticatedTransport,
  context: ConnectorContext,
) {
  const sourceSystem = context.sourceSystem;
  const allowedOrigins = [...context.allowedOrigins];
  const now = context.now ?? Date.now;
  const parseJob = (input: unknown) => {
    const parsed = JobSchema.safeParse(input);
    if (!parsed.success) throw new ConnectorError('INVALID_REQUEST');
    if (parsed.data.sourceSystem !== sourceSystem)
      throw new ConnectorError('UNAUTHORIZED');
    return parsed.data;
  };
  const request = async (input: TransportRequest) => {
    try {
      return await transport.request(input);
    } catch (error) {
      if (error instanceof ConnectorError) throw error;
      throw new ConnectorError(
        input.method === 'POST' ? 'SUBMISSION_UNCERTAIN' : 'TRANSPORT_FAILED',
      );
    }
  };
  const capabilities = async () => {
    const parsed = CapabilitiesSchema.safeParse(
      await request({ method: 'GET', path: '/v1/capabilities' }),
    );
    if (!parsed.success) throw new ConnectorError('INVALID_RESPONSE');
    const providers = parsed.data.providers.map((entry) => entry.provider);
    if (new Set(providers).size !== providers.length)
      throw new ConnectorError('INVALID_RESPONSE');
    return parsed.data;
  };
  const parseResult = (input: unknown, job: Job) => {
    const parsed = ResultSchema.safeParse(input);
    if (!parsed.success || parsed.data.jobId !== job.jobId)
      throw new ConnectorError('INVALID_RESPONSE');
    for (const output of parsed.data.outputRefs) {
      if (
        output.ownerSourceSystem !== sourceSystem ||
        !allowedOrigins.includes(new URL(output.reference).origin)
      )
        throw new ConnectorError('UNAUTHORIZED');
      if (Date.parse(output.expiresAt) <= now())
        throw new ConnectorError('EXPIRED');
      if (
        (job.outputType === 'image' && !output.mimeType.startsWith('image/')) ||
        (job.outputType === 'text' &&
          !['text/plain', 'application/json'].includes(output.mimeType))
      )
        throw new ConnectorError('INVALID_RESPONSE');
    }
    return parsed.data;
  };
  return {
    capabilities,
    async submit(input: unknown) {
      const job = parseJob(input);
      try {
        validateJobContext(job, { sourceSystem, allowedOrigins, now: now() });
      } catch (error) {
        throw new ConnectorError(
          error instanceof Error && error.message === 'EXPIRED'
            ? 'EXPIRED'
            : 'UNAUTHORIZED',
        );
      }
      const supported = (await capabilities()).providers.find(
        (entry) => entry.provider === job.provider,
      );
      if (
        !supported?.enabled ||
        !supported.supportedOperations.includes(job.operation) ||
        (job.provider === 'chatgpt-web' && supported.mode !== 'assisted')
      )
        throw new ConnectorError('UNSUPPORTED_OPERATION');
      if (supported.mode === 'assisted' && !job.approvalRequired)
        throw new ConnectorError('INVALID_REQUEST');
      return parseResult(
        await request({ method: 'POST', path: '/v1/jobs', body: job }),
        job,
      );
    },
    async status(input: unknown) {
      const job = parseJob(input);
      return parseResult(
        await request({ method: 'GET', path: `/v1/jobs/${job.jobId}` }),
        job,
      );
    },
    async cancel(input: unknown) {
      const job = parseJob(input);
      return parseResult(
        await request({ method: 'POST', path: `/v1/jobs/${job.jobId}/cancel` }),
        job,
      );
    },
  };
}

export interface RelayCredential {
  token: string;
  sourceSystem: string;
  expiresAt: number;
}

/** Source-side HTTPS transport for Node.js/custom apps, not an extension listener. */
export function createHttpsTransport(options: {
  relayOrigin: string;
  sourceSystem: string;
  credentials: () => Promise<RelayCredential>;
  fetch?: typeof globalThis.fetch;
  now?: () => number;
}): AuthenticatedTransport {
  let origin: URL;
  try {
    origin = new URL(options.relayOrigin);
  } catch {
    throw new ConnectorError('INVALID_REQUEST');
  }
  if (
    origin.protocol !== 'https:' ||
    origin.hostname.includes('*') ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash
  )
    throw new ConnectorError('INVALID_REQUEST');
  const relayOrigin = origin.origin;
  const sourceSystem = options.sourceSystem;
  const getCredentials = options.credentials;
  const fetcher = options.fetch ?? globalThis.fetch;
  const now = options.now ?? Date.now;
  return {
    async request(input) {
      const uuid = '[a-fA-F0-9-]{36}';
      const validPath =
        (input.method === 'GET' && input.path === '/v1/capabilities') ||
        (input.method === 'GET' &&
          new RegExp(`^/v1/jobs/${uuid}$`).test(input.path)) ||
        (input.method === 'POST' && input.path === '/v1/jobs') ||
        (input.method === 'POST' &&
          new RegExp(`^/v1/jobs/${uuid}/cancel$`).test(input.path));
      if (!validPath) throw new ConnectorError('INVALID_REQUEST');
      // Revalidate at the public transport boundary; never serialize arbitrary objects.
      let body: string | undefined;
      if (input.method === 'POST' && input.path === '/v1/jobs') {
        const parsed = JobSchema.safeParse(input.body);
        if (!parsed.success) throw new ConnectorError('INVALID_REQUEST');
        if (parsed.data.sourceSystem !== sourceSystem)
          throw new ConnectorError('UNAUTHORIZED');
        body = JSON.stringify(parsed.data);
      } else if (input.body !== undefined) {
        throw new ConnectorError('INVALID_REQUEST');
      }
      let credential: RelayCredential;
      try {
        credential = await getCredentials();
      } catch {
        throw new ConnectorError('UNAUTHORIZED');
      }
      if (
        credential.sourceSystem !== sourceSystem ||
        !Number.isFinite(credential.expiresAt) ||
        credential.expiresAt <= now() ||
        credential.token.length > 4096 ||
        !/^[A-Za-z0-9._~+/-]{16,4096}=*$/.test(credential.token)
      )
        throw new ConnectorError('UNAUTHORIZED');
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetcher(relayOrigin + input.path, {
          method: input.method,
          headers: {
            Authorization: `Bearer ${credential.token}`,
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'X-Request-Id': crypto.randomUUID(),
            'X-Request-Timestamp': new Date(now()).toISOString(),
          },
          ...(body === undefined ? {} : { body }),
          redirect: 'error',
          credentials: 'omit',
          cache: 'no-store',
          signal: controller.signal,
        });
        if (response.status === 401 || response.status === 403)
          throw new ConnectorError('UNAUTHORIZED');
        if (!response.ok)
          throw new ConnectorError(
            input.method === 'POST'
              ? 'SUBMISSION_UNCERTAIN'
              : 'TRANSPORT_FAILED',
          );
        if (
          response.headers.get('content-type')?.split(';')[0]?.trim() !==
            'application/json' ||
          !response.body
        )
          throw new ConnectorError('INVALID_RESPONSE');
        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8', { fatal: true });
        let bytes = 0;
        let text = '';
        try {
          for (;;) {
            const chunk = await reader.read();
            if (chunk.done) break;
            bytes += chunk.value.byteLength;
            if (bytes > 256 * 1024) {
              controller.abort();
              throw new ConnectorError('INVALID_RESPONSE');
            }
            text += decoder.decode(chunk.value, { stream: true });
          }
          text += decoder.decode();
          return JSON.parse(text) as unknown;
        } finally {
          reader.releaseLock();
        }
      } catch (error) {
        if (error instanceof ConnectorError) throw error;
        throw new ConnectorError(
          input.method === 'POST' ? 'SUBMISSION_UNCERTAIN' : 'TRANSPORT_FAILED',
        );
      } finally {
        controller.abort();
        clearTimeout(timeout);
      }
    },
  };
}
