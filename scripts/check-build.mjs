import assert from 'node:assert/strict';
import { readFileSync, readdirSync, lstatSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function packagedFile(directory, reference, parent = directory) {
  assert.equal(typeof reference, 'string', 'Resource path must be a string');
  assert.ok(
    reference &&
      !/[\\%?#]/.test(reference) &&
      !reference.includes(String.fromCharCode(0)),
    'Unsafe resource path',
  );
  assert.ok(
    !/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(reference),
    'Resource must be a relative packaged file',
  );
  const target = resolve(parent, reference);
  const local = relative(directory, target);
  assert.ok(
    local && !local.startsWith('..') && !isAbsolute(local),
    'Resource escapes package',
  );
  assert.ok(lstatSync(target).isFile(), `Missing packaged file: ${reference}`);
  return target;
}

/** Actual build audit in npm build; unit tests explicitly use synthetic fixtures. */
export function auditBuild(inputDirectory) {
  const directory = resolve(inputDirectory);
  assert.ok(lstatSync(directory).isDirectory(), 'Build directory missing');
  const files = [];
  function visit(path) {
    for (const entry of readdirSync(path)) {
      const target = join(path, entry);
      const stat = lstatSync(target);
      assert.ok(
        !stat.isSymbolicLink(),
        'Symlinks are not permitted in the package',
      );
      if (stat.isDirectory()) visit(target);
      else {
        assert.ok(stat.isFile(), 'Unexpected package entry');
        files.push({ path: target, bytes: stat.size });
      }
    }
  }
  visit(directory);
  const manifest = JSON.parse(
    readFileSync(join(directory, 'manifest.json'), 'utf8'),
  );
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ['storage', 'alarms']);
  assert.deepEqual(manifest.background, {
    service_worker: 'background.js',
    type: 'module',
  });
  assert.equal(manifest.action?.default_popup, 'popup.html');
  assert.equal(manifest.options_ui?.page, 'options.html');
  for (const key of [
    'host_permissions',
    'optional_host_permissions',
    'content_scripts',
    'externally_connectable',
    'web_accessible_resources',
  ]) {
    assert.equal(manifest[key], undefined, key);
  }
  const csp = manifest.content_security_policy?.extension_pages;
  assert.equal(typeof csp, 'string', 'CSP required');
  const directives = new Map();
  for (const clause of csp.split(';').filter((part) => part.trim())) {
    const [name, ...values] = clause.trim().split(/\s+/);
    assert.ok(!directives.has(name), 'Duplicate CSP directive');
    directives.set(name, values.join(' '));
  }
  for (const [name, value] of Object.entries({
    'default-src': "'self'",
    'script-src': "'self'",
    'style-src': "'self'",
    'img-src': "'self' blob:",
    'connect-src': "'none'",
    'object-src': "'none'",
    'base-uri': "'none'",
  }))
    assert.equal(directives.get(name), value, `Unsafe CSP: ${name}`);
  assert.ok(!/unsafe-|https?:|\*/i.test(csp), 'Unsafe CSP source');
  for (const entry of [
    'popup.html',
    'dashboard.html',
    'options.html',
    'background.js',
  ])
    packagedFile(directory, entry);
  for (const file of files) {
    if (!/\.(?:html|js|css)$/.test(file.path)) continue;
    const content = readFileSync(file.path, 'utf8');
    assert.ok(content.trim(), 'Empty executable/UI asset');
    if (file.path.endsWith('.js')) {
      assert.ok(
        !/\beval\s*\(|new\s+Function\s*\(/.test(content),
        'Dynamic code execution',
      );
      assert.ok(
        !/(?:\bfrom\s*|\bimport\s*\(?\s*)['"](?:https?:|\/\/)/.test(content),
        'Remote module',
      );
    }
    if (file.path.endsWith('.html')) {
      assert.ok(!/\son[a-z]+\s*=/i.test(content), 'Inline event handler');
      for (const script of content.matchAll(
        /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi,
      )) {
        assert.ok(
          /\bsrc\s*=/i.test(script[1]) && !script[2].trim(),
          'Inline script',
        );
      }
      for (const match of content.matchAll(
        /(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
      ))
        packagedFile(
          directory,
          match[1] ?? match[2] ?? match[3],
          dirname(file.path),
        );
    }
    if (file.path.endsWith('.css')) {
      assert.ok(
        !/@import\s+(?:url\(\s*)?["']?(?:https?:|\/\/)/i.test(content),
        'Remote stylesheet',
      );
      assert.ok(
        !/url\(\s*["']?(?:https?:|\/\/)/i.test(content),
        'Remote CSS resource',
      );
    }
  }
  return {
    files: files.length,
    bytes: files.reduce((total, file) => total + file.bytes, 0),
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const result = auditBuild('apps/extension/dist');
  console.log(
    `PASS MV3 package audit; ${result.files} actual files, ${result.bytes} unpacked bytes`,
  );
}
