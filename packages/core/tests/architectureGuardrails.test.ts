import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { checkArchitecture } from '../../../scripts/check-architecture.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

describe('Architecture guardrails (scripts/check-architecture.mjs)', () => {
  const tempDirs: string[] = [];

  function makeTempRepo(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'legacyx-arch-test-'));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('passes on the monorepo with zero circular runtime imports and zero LOC violations', () => {
    const result = checkArchitecture({ rootDir: REPO_ROOT });
    expect(result.cycles).toEqual([]);
    expect(result.locViolations).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('fails when a circular runtime import is introduced and ignores type-only imports', () => {
    const root = makeTempRepo();
    const srcDir = path.join(root, 'packages', 'demo', 'src');
    fs.mkdirSync(srcDir, { recursive: true });

    // Type-only back-edge should NOT fail
    fs.writeFileSync(
      path.join(srcDir, 'a.ts'),
      "import { b } from './b.js';\nexport const a = b + 1;\nexport interface AType { x: number; }\n"
    );
    fs.writeFileSync(
      path.join(srcDir, 'b.ts'),
      "import type { AType } from './a.js';\nexport const b = 42;\nexport const sample: AType = { x: 1 };\n"
    );

    const okResult = checkArchitecture({ rootDir: root });
    expect(okResult.ok).toBe(true);
    expect(okResult.cycles).toEqual([]);

    // Runtime back-edge MUST fail
    fs.writeFileSync(
      path.join(srcDir, 'b.ts'),
      "import { a } from './a.js';\nexport const b = a + 1;\n"
    );

    const failResult = checkArchitecture({ rootDir: root });
    expect(failResult.ok).toBe(false);
    expect(failResult.cycles.length).toBeGreaterThan(0);
  });

  it('rejects new files over 600 lines and baselined files that grow past their ratchet', () => {
    const root = makeTempRepo();
    const srcDir = path.join(root, 'packages', 'demo', 'src');
    fs.mkdirSync(srcDir, { recursive: true });
    const baselinePath = path.join(root, 'scripts', 'architecture-loc-baseline.json');
    fs.mkdirSync(path.dirname(baselinePath), { recursive: true });

    fs.writeFileSync(baselinePath, JSON.stringify({ 'packages/demo/src/legacy.ts': 650 }, null, 2));
    fs.writeFileSync(path.join(srcDir, 'legacy.ts'), `${'// line\n'.repeat(650)}`);
    fs.writeFileSync(path.join(srcDir, 'fresh.ts'), `${'// line\n'.repeat(601)}`);

    const res = checkArchitecture({ rootDir: root, baselinePath });
    expect(res.ok).toBe(false);
    expect(res.locViolations).toEqual([
      {
        file: 'packages/demo/src/fresh.ts',
        lines: 601,
        limit: 600,
        isBaselined: false
      }
    ]);

    // Shrink fresh.ts to 600 and grow legacy.ts to 651
    fs.writeFileSync(path.join(srcDir, 'fresh.ts'), `${'// line\n'.repeat(600)}`);
    fs.writeFileSync(path.join(srcDir, 'legacy.ts'), `${'// line\n'.repeat(651)}`);

    const res2 = checkArchitecture({ rootDir: root, baselinePath });
    expect(res2.ok).toBe(false);
    expect(res2.locViolations).toEqual([
      {
        file: 'packages/demo/src/legacy.ts',
        lines: 651,
        limit: 650,
        isBaselined: true
      }
    ]);
  });
});
