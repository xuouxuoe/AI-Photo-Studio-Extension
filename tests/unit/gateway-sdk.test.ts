import { describe, expect, it, vi } from 'vitest';
import { runInNewContext } from 'node:vm';
import { randomUUID } from 'node:crypto';
import template from '../../examples/n8n/connector-pilot.template.json';
import {
  createGatewayClient,
  createHttpsTransport,
  type AuthenticatedTransport,
  type TransportRequest,
} from '../../packages/gateway-sdk/src';
import { JobSchema, type Job } from '../../packages/contracts/src';

const time = Date.parse('2026-11-27T00:00:00Z');
const job: Job = {
  schemaVersion: '1.0',
  jobId: '10000000-0000-4000-8000-000000000001',
  idempotencyKey: 'synthetic-1',
  sourceSystem: 'n8n-pilot',
  provider: 'mock',
  operation: 'text',
  prompt: 'Synthetic connector test',
  attachments: [],
  outputType: 'text',
  approvalRequired: true,
  createdAt: new Date(time).toISOString(),
  expiresAt: new Date(time + 60000).toISOString(),
};
const caps = {
  schemaVersion: '1.0',
  providers: [
    {
      provider: 'mock',
      enabled: true,
      mode: 'assisted',
      supportedOperations: ['text'],
      reason: 'Synthetic test only',
    },
  ],
};
const pending = {
  schemaVersion: '1.0',
  jobId: job.jobId,
  status: 'awaiting_approval',
  outputRefs: [],
  errorCode: null,
  retryable: false,
  timestamps: {
    createdAt: job.createdAt,
    updatedAt: job.createdAt,
    completedAt: null,
  },
};
const completed = {
  ...pending,
  status: 'completed',
  timestamps: { ...pending.timestamps, completedAt: job.createdAt },
  outputRefs: [
    {
      reference: 'https://fixtures.example.invalid/result.txt',
      mimeType: 'text/plain',
      size: 20,
      checksum: 'a'.repeat(64),
      ownerSourceSystem: job.sourceSystem,
      expiresAt: job.expiresAt,
    },
  ],
};
const context = {
  sourceSystem: job.sourceSystem,
  allowedOrigins: ['https://fixtures.example.invalid'],
  now: () => time,
};

describe('connector SDK: synthetic authenticated relay, no live integration', () => {
  it('submit -> approval -> status/result; duplicate admission is source scoped', async () => {
    let approved = false;
    const admitted = new Map<string, Job>();
    const transport: AuthenticatedTransport = {
      async request(request) {
        if (request.path === '/v1/capabilities') return caps;
        if (request.path === '/v1/jobs') {
          const input = JobSchema.parse(request.body);
          // Simulated server-side authorization and durable dedup, not SDK state.
          if (input.sourceSystem !== context.sourceSystem)
            throw new Error('UNAUTHORIZED');
          const key = `${input.sourceSystem}:${input.idempotencyKey}`;
          const existing = admitted.get(key);
          if (existing && JSON.stringify(existing) !== JSON.stringify(input))
            throw new Error('CONFLICT');
          admitted.set(key, input);
          return pending;
        }
        return approved ? completed : pending;
      },
    };
    const client = createGatewayClient(transport, context);
    expect((await client.submit(job)).status).toBe('awaiting_approval');
    await client.submit(job);
    expect(admitted.size).toBe(1);
    expect((await client.status(job)).outputRefs).toEqual([]);
    approved = true; // Explicit simulated user action, not provider execution.
    expect((await client.status(job)).status).toBe('completed');
  });

  it.each([
    [{ ...job, sourceSystem: 'intruder' }, 'UNAUTHORIZED'],
    [{ ...job, expiresAt: new Date(time).toISOString() }, 'INVALID_REQUEST'],
    [
      {
        ...job,
        createdAt: new Date(time - 120000).toISOString(),
        expiresAt: new Date(time - 1).toISOString(),
      },
      'EXPIRED',
    ],
    [{ ...job, token: 'secret' }, 'INVALID_REQUEST'],
    [{ ...job, approvalRequired: false }, 'INVALID_REQUEST'],
    [{ ...job, provider: 'official-api' }, 'UNSUPPORTED_OPERATION'],
  ])('rejects unsafe submission %# before POST', async (input, code) => {
    const request = vi.fn<AuthenticatedTransport['request']>(async () => caps);
    const client = createGatewayClient({ request }, context);
    await expect(client.submit(input)).rejects.toThrow(String(code));
    expect(request.mock.calls.every(([r]) => r.method !== 'POST')).toBe(true);
  });

  it.each([
    { ...completed, jobId: '20000000-0000-4000-8000-000000000002' },
    { ...completed, schemaVersion: '2.0' },
    {
      ...completed,
      outputRefs: [{ ...completed.outputRefs[0], mimeType: 'image/png' }],
    },
  ])('rejects mismatched result/schema/output type %#', async (result) => {
    const client = createGatewayClient(
      { request: async () => result },
      context,
    );
    await expect(client.status(job)).rejects.toThrow('INVALID_RESPONSE');
  });
  it.each([
    { ownerSourceSystem: 'intruder' },
    { reference: 'https://fixtures.example.invalid.evil.invalid/result.txt' },
  ])(
    'rejects cross-source or untrusted result reference %#',
    async (override) => {
      const client = createGatewayClient(
        {
          request: async () => ({
            ...completed,
            outputRefs: [{ ...completed.outputRefs[0], ...override }],
          }),
        },
        context,
      );
      await expect(client.status(job)).rejects.toThrow('UNAUTHORIZED');
    },
  );
  it('permits expired job status lookup but rejects expired output references', async () => {
    const client = createGatewayClient(
      { request: async () => completed },
      { ...context, now: () => time + 120000 },
    );
    await expect(client.status(job)).rejects.toThrow('EXPIRED');
    const pendingClient = createGatewayClient(
      { request: async () => pending },
      { ...context, now: () => time + 120000 },
    );
    expect((await pendingClient.status(job)).status).toBe('awaiting_approval');
  });
  it('does not retry ambiguous submission or expose raw transport errors', async () => {
    const request = vi.fn(async (input: TransportRequest) => {
      if (input.method === 'GET') return caps;
      throw new Error('secret token, prompt and server body');
    });
    const client = createGatewayClient({ request }, context);
    await expect(client.submit(job)).rejects.toThrow('SUBMISSION_UNCERTAIN');
    expect(
      request.mock.calls.filter(([r]) => r.method === 'POST'),
    ).toHaveLength(1);
  });
  it('cancellation returns relay state without promising provider cancellation', async () => {
    const request = vi.fn(async () => ({ ...pending, status: 'canceled' }));
    expect(
      (await createGatewayClient({ request }, context).cancel(job)).status,
    ).toBe('canceled');
    expect(request).toHaveBeenCalledWith({
      method: 'POST',
      path: `/v1/jobs/${job.jobId}/cancel`,
    });
  });
});

describe('HTTPS transport with injected fetch; no network requests', () => {
  const credential = {
    token: 'synthetic-token-123456789',
    sourceSystem: job.sourceSystem,
    expiresAt: time + 60000,
  };
  function setup(fetcher: typeof fetch, override = {}) {
    return createHttpsTransport({
      relayOrigin: 'https://relay.example.invalid',
      sourceSystem: job.sourceSystem,
      credentials: async () => credential,
      now: () => time,
      fetch: fetcher,
      ...override,
    });
  }
  it('sends header-only credentials, unique request IDs, forbids redirects/cookies', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json(caps));
    const transport = setup(fetcher);
    await transport.request({ method: 'GET', path: '/v1/capabilities' });
    await transport.request({ method: 'POST', path: '/v1/jobs', body: job });
    const first = fetcher.mock.calls[0]![1]!;
    const second = fetcher.mock.calls[1]![1]!;
    expect(first.redirect).toBe('error');
    expect(first.credentials).toBe('omit');
    expect(first.headers).toMatchObject({
      Authorization: `Bearer ${credential.token}`,
    });
    expect((first.headers as Record<string, string>)['X-Request-Id']).not.toBe(
      (second.headers as Record<string, string>)['X-Request-Id'],
    );
    expect(second.body).not.toContain(credential.token);
  });
  it.each([
    'http://relay.example.invalid',
    'https://user:secret@relay.example.invalid',
    'https://relay.example.invalid/path',
    'https://relay.example.invalid/?token=x',
  ])('rejects unsafe relay URL %s', (relayOrigin) => {
    expect(() => setup(vi.fn(), { relayOrigin })).toThrow('INVALID_REQUEST');
  });
  it.each([
    { ...credential, sourceSystem: 'intruder' },
    { ...credential, expiresAt: time },
    { ...credential, token: 'header\r\ninjection' },
  ])('rejects invalid credentials before fetch %#', async (value) => {
    const fetcher = vi.fn();
    await expect(
      setup(fetcher, { credentials: async () => value }).request({
        method: 'GET',
        path: '/v1/capabilities',
      }),
    ).rejects.toThrow('UNAUTHORIZED');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it.each([401, 403, 500])('redacts HTTP %i bodies', async (status) => {
    const transport = setup(
      async () => new Response('sensitive server details', { status }),
    );
    await expect(
      transport.request({ method: 'GET', path: '/v1/capabilities' }),
    ).rejects.toThrow(status === 500 ? 'TRANSPORT_FAILED' : 'UNAUTHORIZED');
  });
  it.each([
    () => new Response('<html>login</html>'),
    () =>
      new Response('x'.repeat(256 * 1024 + 1), {
        headers: { 'Content-Type': 'application/json' },
      }),
  ])(
    'rejects non JSON and oversized streamed responses %#',
    async (response) => {
      await expect(
        setup(async () => response()).request({
          method: 'GET',
          path: '/v1/capabilities',
        }),
      ).rejects.toThrow('INVALID_RESPONSE');
    },
  );
  it('rejects arbitrary paths before credentials or fetch', async () => {
    const fetcher = vi.fn();
    await expect(
      setup(fetcher).request({ method: 'GET', path: '//evil.invalid/steal' }),
    ).rejects.toThrow('INVALID_REQUEST');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('aborts a hung request at the fixed timeout without retry', async () => {
    vi.useFakeTimers();
    try {
      const fetcher = vi.fn<typeof fetch>(
        async (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(new Error('private timeout details')),
            );
          }),
      );
      const expectation = expect(
        setup(fetcher).request({ method: 'POST', path: '/v1/jobs', body: job }),
      ).rejects.toThrow('SUBMISSION_UNCERTAIN');
      await vi.advanceTimersByTimeAsync(10001);
      await expectation;
      expect(fetcher).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('n8n template static/synthetic validation (not an n8n import test)', () => {
  it('creates a valid fresh mock job without secrets and connects only declared nodes', () => {
    expect(template.active).toBe(false);
    const names = new Set(template.nodes.map((node) => node.name));
    for (const connection of Object.values(template.connections)) {
      for (const branch of connection.main) {
        for (const edge of branch) expect(names.has(edge.node)).toBe(true);
      }
    }
    const builder = template.nodes.find(
      (node) => node.type === 'n8n-nodes-base.code',
    )!;
    const code = builder.parameters.jsCode!;
    // Execute only this repository's fixed fixture in isolation, never remote code.
    const output: unknown = runInNewContext(
      `(function () { ${code} })()`,
      {
        require: (name: string) => {
          if (name !== 'crypto') throw new Error('Forbidden module');
          return { randomUUID };
        },
      },
      { timeout: 1000 },
    );
    const prepared = JobSchema.parse((output as { json: unknown }[])[0]!.json);
    expect(prepared.provider).toBe('mock');
    expect(prepared.approvalRequired).toBe(true);
    expect(prepared.attachments).toEqual([]);
    expect(Date.parse(prepared.expiresAt)).toBeGreaterThan(Date.now());
    for (const node of template.nodes.filter(
      (entry) => entry.type === 'n8n-nodes-base.httpRequest',
    )) {
      expect(node.retryOnFail).toBe(false);
      expect(node.parameters.genericAuthType).toBe('httpHeaderAuth');
      expect(node.parameters.options?.redirect.redirect.followRedirects).toBe(
        false,
      );
      expect(node.parameters.url).toContain('relay.example.invalid');
      expect(node).not.toHaveProperty('credentials');
    }
  });
});
