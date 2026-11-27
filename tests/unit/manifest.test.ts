import { describe, expect, it } from 'vitest';
import manifest from '../../apps/extension/public/manifest.json';

describe('Phase 2 security manifest', () => {
  it('uses MV3 module worker, storage/alarms only and packaged UI', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).toEqual(['storage', 'alarms']);
    expect(manifest.background).toEqual({
      service_worker: 'background.js',
      type: 'module',
    });
    expect(manifest.action.default_popup).toBe('popup.html');
    expect(manifest.options_ui.page).toBe('options.html');
    for (const key of [
      'host_permissions',
      'optional_host_permissions',
      'content_scripts',
      'externally_connectable',
    ])
      expect(manifest).not.toHaveProperty(key);
  });
  it('blocks network, remote scripts, eval, inline scripts and objects', () => {
    const csp = manifest.content_security_policy.extension_pages;
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("connect-src 'none'");
    expect(csp).toContain("img-src 'self' blob:");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toMatch(/unsafe-|https:|\*/);
  });
});
