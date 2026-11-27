import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isTrustedSender,
  RequestSchema,
} from '../../apps/extension/src/core/messages';
import { routeMessage as dispatch } from '../../apps/extension/src/core/router';
import {
  DEFAULT_SETTINGS,
  parseStoredSettings,
  SETTINGS_KEY,
} from '../../apps/extension/src/storage/settings';
import {
  getCapabilities,
  requireOperation,
} from '../../apps/extension/src/adapters/registry';

const id = 'abcdefghijklmnopabcdefghijklmnop';
const sender = {
  id,
  url: `chrome-extension://${id}/dashboard.html`,
  origin: `chrome-extension://${id}`,
};
const snapshot = { schemaVersion: '1.0', type: 'gateway.snapshot' };
const queue = {
  add: vi.fn(async () => crypto.randomUUID()),
  action: vi.fn(async () => {}),
  pauseAll: vi.fn(async () => {}),
  clearFinished: vi.fn(async () => {}),
  run: vi.fn(async () => {}),
  snapshot: vi.fn(async () => ({
    paused: false,
    total: 0,
    jobs: [],
    events: [],
  })),
};
function routeMessage(
  input: unknown,
  sender: chrome.runtime.MessageSender,
  extensionId: string,
) {
  return dispatch(input, sender, extensionId, queue);
}
let stored: Record<string, unknown>;
const get = vi.fn(async () => stored);
const set = vi.fn(async (value: Record<string, unknown>) => {
  stored = { ...stored, ...value };
});
const remove = vi.fn(async (key: string) => {
  delete stored[key];
});
beforeEach(() => {
  stored = {};
  vi.clearAllMocks();
  vi.stubGlobal('chrome', { storage: { local: { get, set, remove } } });
});
describe('trusted internal router with mocked chrome.storage', () => {
  it.each([
    { ...sender, id: 'intruder' },
    { ...sender, url: 'https://chatgpt.com/' },
    {
      ...sender,
      url: `chrome-extension://${id}/dashboard.html?command=execute`,
    },
    { ...sender, url: `chrome-extension://${id}/untrusted.html` },
    { ...sender, url: `chrome-extension://${id}/dashboard.html#local-queue` },
    { ...sender, origin: 'https://evil.invalid' },
    {
      ...sender,
      url: 'https://evil.invalid/',
      tab: { id: 1 } as chrome.tabs.Tab,
    },
    { ...sender, frameId: 2 },
    {},
  ])(
    'rejects unauthorized sender before storage access %#',
    async (untrusted) => {
      expect(isTrustedSender(untrusted, id)).toBe(false);
      expect(await routeMessage(snapshot, untrusted, id)).toEqual({
        ok: false,
        errorCode: 'UNAUTHORIZED',
      });
      expect(get).not.toHaveBeenCalled();
      expect(set).not.toHaveBeenCalled();
    },
  );
  it('returns real empty-state capability metadata and validates all page senders', async () => {
    for (const page of ['popup.html', 'dashboard.html', 'options.html'])
      expect(
        isTrustedSender({ id, url: `chrome-extension://${id}/${page}` }, id),
      ).toBe(true);
    const response = await routeMessage(snapshot, sender, id);
    expect(response.ok).toBe(true);
    if (response.ok) {
      expect(response.snapshot.connection).toBe('standalone');
      expect(response.snapshot.settings).toEqual(DEFAULT_SETTINGS);
      expect(response.snapshot.phase).toBe(2);
      expect(
        response.snapshot.capabilities.providers
          .filter((provider) => provider.enabled)
          .map((provider) => provider.provider),
      ).toEqual(['mock']);
    }
  });
  it.each([
    { type: 'execute', code: 'anything' },
    { ...snapshot, secret: 'forbidden' },
    { ...snapshot, schemaVersion: '2' },
    {
      schemaVersion: '1.0',
      type: 'settings.save',
      settings: { ...DEFAULT_SETTINGS, token: 'forbidden' },
    },
  ])('rejects invalid action/schema %#', async (input) => {
    expect(RequestSchema.safeParse(input).success).toBe(false);
    expect(await routeMessage(input, sender, id)).toEqual({
      ok: false,
      errorCode: 'INVALID_REQUEST',
    });
    expect(get).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });
  it('persists and resets only the versioned settings key', async () => {
    stored = { other: 'keep' };
    const settings = { ...DEFAULT_SETTINGS, compactView: true };
    await routeMessage(
      { schemaVersion: '1.0', type: 'settings.save', settings },
      sender,
      id,
    );
    expect(stored[SETTINGS_KEY]).toEqual(settings);
    const response = await routeMessage(snapshot, sender, id);
    if (!response.ok) throw new Error('Expected snapshot');
    expect(response.snapshot.settings.compactView).toBe(true);
    await routeMessage(
      { schemaVersion: '1.0', type: 'settings.reset' },
      sender,
      id,
    );
    expect(stored).toEqual({ other: 'keep' });
  });
  it('recovers invalid settings and redacts raw storage failures', async () => {
    expect(parseStoredSettings({ compactView: 'invalid' })).toEqual(
      DEFAULT_SETTINGS,
    );
    get.mockRejectedValueOnce(new Error('sensitive raw message'));
    expect(await routeMessage(snapshot, sender, id)).toEqual({
      ok: false,
      errorCode: 'STORAGE_UNAVAILABLE',
    });
  });
  it('allows only local mock text and rejects real providers/image operations', () => {
    for (const provider of getCapabilities().providers)
      for (const operation of ['text', 'image_edit'] as const)
        if (provider.provider === 'mock' && operation === 'text')
          expect(() =>
            requireOperation(provider.provider, operation),
          ).not.toThrow();
        else
          expect(() => requireOperation(provider.provider, operation)).toThrow(
            'UNSUPPORTED_OPERATION',
          );
  });
  it('accepts a top-level exact extension page even when Chrome supplies a tab', () => {
    expect(
      isTrustedSender(
        { ...sender, frameId: 0, tab: { id: 1 } as chrome.tabs.Tab },
        id,
      ),
    ).toBe(true);
  });
  it.each([
    {
      schemaVersion: '1.0',
      type: 'queue.add',
      prompt: 'test',
      idempotencyKey: 'test',
      approvalRequired: true,
      provider: 'chatgpt-web',
    },
    {
      schemaVersion: '1.0',
      type: 'queue.clear_finished',
      confirmDelete: false,
    },
    {
      schemaVersion: '1.0',
      type: 'queue.reconcile',
      jobId: 'f5374aeb-47fe-4504-ab8e-7090d4ecf06e',
    },
    {
      schemaVersion: '1.0',
      type: 'queue.action',
      jobId: 'f5374aeb-47fe-4504-ab8e-7090d4ecf06e',
      action: 'execute',
    },
  ])('rejects privileged or unconfirmed queue messages %#', async (input) => {
    expect(await routeMessage(input, sender, id)).toEqual({
      ok: false,
      errorCode: 'INVALID_REQUEST',
    });
    expect(queue.add).not.toHaveBeenCalled();
    expect(queue.action).not.toHaveBeenCalled();
    expect(queue.clearFinished).not.toHaveBeenCalled();
  });
});
