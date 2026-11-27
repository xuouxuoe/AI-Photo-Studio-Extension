import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, relative, isAbsolute } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import manifest from '../../apps/extension/public/manifest.json';
import { auditBuild } from '../../scripts/check-build.mjs';

const directories: string[] = [];
function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'gateway-audit-'));
  directories.push(directory);
  mkdirSync(join(directory, 'assets'));
  writeFileSync(join(directory, 'manifest.json'), JSON.stringify(manifest));
  for (const page of ['popup', 'dashboard', 'options']) {
    writeFileSync(
      join(directory, `${page}.html`),
      '<html><script type="module" src="./assets/ui.js"></script><link rel="stylesheet" href="./assets/ui.css"></html>',
    );
  }
  writeFileSync(join(directory, 'background.js'), 'export const ready = true;');
  writeFileSync(join(directory, 'assets/ui.js'), 'export const ready = true;');
  writeFileSync(join(directory, 'assets/ui.css'), 'body { color: black; }');
  return directory;
}
afterEach(() => {
  for (const directory of directories.splice(0)) {
    const local = relative(resolve(tmpdir()), resolve(directory));
    if (!local || local.startsWith('..') || isAbsolute(local))
      throw new Error('Unsafe fixture cleanup');
    rmSync(directory, { recursive: true, force: true });
  }
});
describe('build auditor with synthetic package fixtures, not a real Vite build', () => {
  it('accepts a local MV3 package and measures its actual fixture bytes', () => {
    const result = auditBuild(fixture());
    expect(result.files).toBe(7);
    expect(result.bytes).toBeGreaterThan(0);
  });
  it.each([
    ['assets/ui.js', 'eval("arbitrary")'],
    ['assets/shared.js', 'new Function("arbitrary")'],
    ['assets/shared.js', 'import "https://evil.invalid/code.js";'],
    ['assets/ui.css', '@import "https://evil.invalid/style.css";'],
    [
      'assets/ui.css',
      'body { background: url(https://evil.invalid/tracker); }',
    ],
    ['popup.html', '<script>arbitrary()</script>'],
    ['popup.html', '<body onload="arbitrary()"></body>'],
    ['popup.html', '<script src="https://evil.invalid/code.js"></script>'],
    ['popup.html', '<script src=https://evil.invalid/code.js></script>'],
    ['popup.html', '<script src="%2e%2e/outside.js"></script>'],
    ['popup.html', '<script src="../outside.js"></script>'],
    ['popup.html', '<script src="./assets/missing.js"></script>'],
  ])('rejects unsafe or missing packaged content: %s / %s', (path, content) => {
    const directory = fixture();
    writeFileSync(join(directory, path), content);
    expect(() => auditBuild(directory)).toThrow();
  });
  it('rejects expanded permissions and weakened network CSP', () => {
    const directory = fixture();
    writeFileSync(
      join(directory, 'manifest.json'),
      JSON.stringify({ ...manifest, host_permissions: ['<all_urls>'] }),
    );
    expect(() => auditBuild(directory)).toThrow();
    writeFileSync(
      join(directory, 'manifest.json'),
      JSON.stringify({
        ...manifest,
        content_security_policy: {
          extension_pages:
            manifest.content_security_policy.extension_pages.replace(
              "connect-src 'none'",
              'connect-src https:',
            ),
        },
      }),
    );
    expect(() => auditBuild(directory)).toThrow();
  });
});
