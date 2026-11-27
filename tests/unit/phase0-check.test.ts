import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { verifyRequirementMapping } from '../../scripts/check-phase0.mjs';

const rows = Array.from(
  { length: 16 },
  (_, index) =>
    `| ${index + 1} | Requirement interpretation | Verification evidence |`,
);
const document = (body: string[]) =>
  [
    '## Complete AGENTS.md mapping',
    '| Section | Requirement interpretation | Deliverable / verification gate |',
    '| --- | --- | --- |',
    ...body,
    '## Following section',
  ].join('\n');

describe('Phase 0 mapping checker', () => {
  it('accepts the actual repository mapping', () => {
    expect(
      verifyRequirementMapping(
        readFileSync('docs/scope-and-capabilities.md', 'utf8'),
      ),
    ).toBe(16);
  });
  it('accepts compact and formatter-aligned tables, tabs and CRLF', () => {
    expect(verifyRequirementMapping(document(rows))).toBe(16);
    expect(
      verifyRequirementMapping(
        document(
          rows.map((row) => row.replace(/\| (\d+) \|/, '|\t$1       |')),
        ).replace(/\n/g, '\r\n'),
      ),
    ).toBe(16);
  });
  it('still rejects missing sections after formatting', () => {
    expect(() => verifyRequirementMapping(document(rows.slice(1)))).toThrow(
      'requirement section 1',
    );
  });
  it('rejects duplicate rows, incomplete evidence and unexpected section numbers', () => {
    expect(() =>
      verifyRequirementMapping(document([...rows, rows[0]!])),
    ).toThrow('Duplicate');
    expect(() =>
      verifyRequirementMapping(
        document(['| 1 | Requirement |  |', ...rows.slice(1)]),
      ),
    ).toThrow('Incomplete');
    expect(() =>
      verifyRequirementMapping(document([...rows, '| 17 | Extra | Extra |'])),
    ).toThrow('Unexpected');
  });
  it('does not count rows outside the required mapping section', () => {
    expect(() =>
      verifyRequirementMapping(`${rows.join('\n')}\n${document([])}`),
    ).toThrow('requirement section 1');
    expect(() => verifyRequirementMapping(rows.join('\n'))).toThrow(
      'mapping section missing',
    );
  });
});
