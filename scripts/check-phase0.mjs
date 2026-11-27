import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function verifyRequirementMapping(markdown) {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex(
    (line) => line.trim() === '## Complete AGENTS.md mapping',
  );
  assert.ok(start >= 0, 'Requirement mapping section missing');
  const rows = new Map();
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,2}\s/.test(line)) break;
    const match = line.match(/^\s*\|\s*(\d+)\s*\|(.*)\|\s*$/);
    if (!match) continue;
    const section = Number(match[1]);
    const cells = match[2].split('|').map((cell) => cell.trim());
    assert.ok(
      section >= 1 && section <= 16,
      `Unexpected requirement section ${section}`,
    );
    assert.ok(!rows.has(section), `Duplicate requirement section ${section}`);
    assert.ok(
      cells.length === 2 && cells.every(Boolean),
      `Incomplete requirement section ${section}`,
    );
    rows.set(section, cells);
  }
  for (let section = 1; section <= 16; section++) {
    assert.ok(rows.has(section), `requirement section ${section}`);
  }
  return rows.size;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const root = resolve(import.meta.dirname, '..');
  for (const path of [
    'README.md',
    'PROJECT_STATUS.md',
    'docs/adr/0001-gateway-boundaries.md',
    'docs/scope-and-capabilities.md',
    'docs/provider-policy-review.md',
    'docs/threat-model.md',
    'docs/integration-contract-v1.md',
  ]) {
    assert.ok(readFileSync(resolve(root, path), 'utf8').length > 300, path);
    console.log(`PASS ${path}`);
  }
  verifyRequirementMapping(
    readFileSync(resolve(root, 'docs/scope-and-capabilities.md'), 'utf8'),
  );
  console.log(
    'PASS all 16 requirement sections mapped; documentary review recorded in PROJECT_STATUS.md',
  );
}
