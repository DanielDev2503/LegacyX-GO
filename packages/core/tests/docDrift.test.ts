import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_STADIUM_ID,
  GoalNet,
  MatchPhase,
  POWER_SHOT_SPEED_THRESHOLD,
  STADIUM_PRESETS,
  type StadiumPreset
} from '../src/index';
import { DEFAULT_GAMEPLAY_CONFIG, GAMEPLAY_CONFIG_LIMITS } from '../src/game/GameConfig';

const REPO_ROOT = resolve(__dirname, '../../..');
const AGENTS_MD_PATH = resolve(REPO_ROOT, 'AGENTS.md');
const ARCHITECTURE_MD_PATH = resolve(REPO_ROOT, 'docs/ARCHITECTURE.md');
const GDD_MD_PATH = resolve(REPO_ROOT, 'docs/GDD.md');
const DESIGN_MD_PATH = resolve(REPO_ROOT, 'packages/client/docs/design.md');
const ROOT_PACKAGE_JSON_PATH = resolve(REPO_ROOT, 'package.json');

const REMOVED_SKILLS = [
  'physics-tuning',
  'ponytail',
  'multiplayer-game-architecture',
  'writing-svelte5',
  'svelte-styling',
  'maximizing-game-feel',
  'add-audio',
  'vitest',
  'tdd-test-writer'
] as const;

const CANONICAL_MATCH_PHASE_KEYS = [
  'STOP',
  'PRE_MATCH_VS',
  'START_COUNTDOWN',
  'KICKOFF',
  'PLAYING',
  'PAUSE',
  'RESUME_COUNTDOWN',
  'GOAL',
  'GOAL_REPLAY',
  'CELEBRATION',
  'STATS'
] as const;

function readDoc(filePath: string): string {
  return readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
}

function stripBackticks(cell: string): string {
  return cell
    .trim()
    .replace(/^`+|`+$/g, '')
    .trim();
}

/**
 * Extracts data rows from the first Markdown table whose header row matches `headerPredicate`.
 */
function parseMarkdownTable(
  markdown: string,
  headerPredicate: (headers: string[]) => boolean
): string[][] {
  const lines = markdown.split('\n');
  for (let i = 0; i < lines.length - 1; i++) {
    const line = lines[i]?.trim() ?? '';
    const nextLine = lines[i + 1]?.trim() ?? '';
    if (!line.startsWith('|') || !nextLine.startsWith('|')) continue;
    if (!/^\|[\s:|-]+\|$/.test(nextLine)) continue;

    const headers = line
      .slice(1, -1)
      .split('|')
      .map((cell) => cell.trim());

    if (!headerPredicate(headers)) continue;

    const rows: string[][] = [];
    for (let j = i + 2; j < lines.length; j++) {
      const rowLine = lines[j]?.trim() ?? '';
      if (!rowLine.startsWith('|')) break;
      rows.push(
        rowLine
          .slice(1, -1)
          .split('|')
          .map((cell) => cell.trim())
      );
    }
    return rows;
  }
  throw new Error('Matching Markdown table not found');
}

/**
 * Extracts tracked repo file/directory paths referenced in backticks (excluding gitignored build outputs).
 */
function extractReferencedRepoPaths(markdown: string): string[] {
  const matches = markdown.matchAll(
    /`((?:packages|supabase|docs|musica|scripts|\.github)\/[^`\s)]+)`/g
  );
  const paths = new Set<string>();
  for (const match of matches) {
    const raw = match[1];
    if (!raw) continue;
    const cleaned = raw.replace(/\/+$/, '');
    paths.add(cleaned);
  }
  return [...paths];
}

describe('Canonical Documentation Drift Checks', () => {
  describe('AGENTS.md', () => {
    const agentsMd = readDoc(AGENTS_MD_PATH);
    const rootPkg = JSON.parse(readDoc(ROOT_PACKAGE_JSON_PATH)) as {
      scripts: Record<string, string>;
    };

    it('contains zero references to the 9 removed nonexistent skills', () => {
      for (const skill of REMOVED_SKILLS) {
        const pattern = new RegExp(`\`${skill}\`|\\b${skill}\\b`, 'i');
        expect(agentsMd, `AGENTS.md must not reference removed skill "${skill}"`).not.toMatch(
          pattern
        );
      }
    });

    it('documents all 4 workspace packages, supabase/migrations, Capacitor Android, musica/, and verifiable npm scripts', () => {
      for (const requiredToken of [
        'packages/core',
        'packages/client',
        'packages/server',
        'packages/desktop',
        'supabase/migrations/',
        'packages/client/capacitor.config.ts',
        'musica/'
      ]) {
        expect(agentsMd).toContain(requiredToken);
      }

      for (const scriptName of [
        'check',
        'test',
        'build',
        'lint',
        'format:check',
        'android:builds'
      ]) {
        expect(rootPkg.scripts[scriptName]).toBeDefined();
        expect(agentsMd).toContain(`npm run ${scriptName}`);
      }
    });

    it('only references repository file and directory paths that exist on disk', () => {
      const referencedPaths = extractReferencedRepoPaths(agentsMd);
      expect(referencedPaths.length).toBeGreaterThan(0);

      for (const relPath of referencedPaths) {
        expect(
          existsSync(resolve(REPO_ROOT, relPath)),
          `AGENTS.md references missing path: ${relPath}`
        ).toBe(true);
      }
    });
  });

  describe('docs/ARCHITECTURE.md', () => {
    const archMd = readDoc(ARCHITECTURE_MD_PATH);

    it('documents main-thread SimulationTicker stepping, removal of unused legacy workers, MatchPhase, and backend/platform layers', () => {
      expect(archMd).toContain('SimulationTicker');
      expect(archMd).toContain('packages/client/src/net/SimulationTicker.ts');
      expect(archMd).toContain('packages/client/src/ui/PlayShell.svelte');
      expect(existsSync(resolve(REPO_ROOT, 'packages/client/src/worker/physics.worker.ts'))).toBe(
        false
      );
      expect(existsSync(resolve(REPO_ROOT, 'packages/client/src/worker/ticker.worker.ts'))).toBe(
        false
      );
      expect(archMd).toContain('MatchPhase.GOAL');
      expect(archMd).toContain('@legacyx/server');
      expect(archMd).toContain('@legacyx/desktop');
      expect(archMd).toContain('supabase/migrations/');
      expect(archMd).toContain('packages/client/capacitor.config.ts');
      expect(archMd).toContain('musica/');
      expect(archMd).not.toContain('GameState.GOAL');
    });

    it('only references repository file and directory paths that exist on disk', () => {
      const referencedPaths = extractReferencedRepoPaths(archMd);
      expect(referencedPaths.length).toBeGreaterThan(0);

      for (const relPath of referencedPaths) {
        expect(
          existsSync(resolve(REPO_ROOT, relPath)),
          `docs/ARCHITECTURE.md references missing path: ${relPath}`
        ).toBe(true);
      }
    });
  });

  describe('docs/GDD.md', () => {
    const gddMd = readDoc(GDD_MD_PATH);

    it('matches all 11 canonical MatchPhase enum names and numeric values', () => {
      const rows = parseMarkdownTable(
        gddMd,
        (headers) => headers.includes('ID Numérico') && headers.includes('Nombre Enum')
      );

      expect(rows).toHaveLength(CANONICAL_MATCH_PHASE_KEYS.length);

      const documentedPhases = new Map<string, number>();
      for (const row of rows) {
        const enumToken = stripBackticks(row[2] ?? '');
        const numericVal = Number(stripBackticks(row[1] ?? ''));
        expect(enumToken.startsWith('MatchPhase.'), `Unexpected enum token: ${enumToken}`).toBe(
          true
        );
        const key = enumToken.replace('MatchPhase.', '');
        documentedPhases.set(key, numericVal);
      }

      for (const key of CANONICAL_MATCH_PHASE_KEYS) {
        expect(
          documentedPhases.get(key),
          `docs/GDD.md MatchPhase.${key} drifted from GameFSM.ts`
        ).toBe(MatchPhase[key]);
      }
    });

    it('matches all 7 unique StadiumRegistry presets and DEFAULT_STADIUM_ID', () => {
      expect(gddMd).toContain(`DEFAULT_STADIUM_ID = '${DEFAULT_STADIUM_ID}'`);

      const uniquePresets = new Map<string, StadiumPreset>();
      for (const preset of Object.values(STADIUM_PRESETS)) {
        uniquePresets.set(preset.id, preset);
      }
      expect(uniquePresets.size).toBe(7);

      const rows = parseMarkdownTable(
        gddMd,
        (headers) => headers.includes('ID Canónico') && headers.includes('Ancho (`width`)')
      );
      expect(rows).toHaveLength(uniquePresets.size);

      const documentedStadiums = new Map<
        string,
        {
          width: number;
          height: number;
          goalSize: number;
          goalDepth: number;
          kickOffRadius: number;
          postRadius: number;
        }
      >();

      for (const row of rows) {
        const id = stripBackticks(row[0] ?? '');
        documentedStadiums.set(id, {
          width: Number(stripBackticks(row[2] ?? '')),
          height: Number(stripBackticks(row[3] ?? '')),
          goalSize: Number(stripBackticks(row[4] ?? '')),
          goalDepth: Number(stripBackticks(row[5] ?? '')),
          kickOffRadius: Number(stripBackticks(row[6] ?? '')),
          postRadius: Number(stripBackticks(row[7] ?? ''))
        });
      }

      for (const [id, preset] of uniquePresets.entries()) {
        const docPreset = documentedStadiums.get(id);
        expect(docPreset, `Missing stadium preset "${id}" in docs/GDD.md`).toBeDefined();
        expect(docPreset, `Stadium "${id}" dimensions drifted in docs/GDD.md`).toEqual({
          width: preset.width,
          height: preset.height,
          goalSize: preset.goalSize,
          goalDepth: preset.goalDepth,
          kickOffRadius: preset.kickOffRadius,
          postRadius: preset.postRadius
        });
      }
    });

    it('matches all 29 GameplayConfig fields, defaults, and numeric limits', () => {
      const configKeys = Object.keys(DEFAULT_GAMEPLAY_CONFIG) as Array<
        keyof typeof DEFAULT_GAMEPLAY_CONFIG
      >;
      expect(configKeys).toHaveLength(29);

      const rows = parseMarkdownTable(
        gddMd,
        (headers) =>
          headers.includes('Clave (`GameplayConfig`)') && headers.includes('Valor Default')
      );
      expect(rows).toHaveLength(configKeys.length);

      const documentedConfig = new Map<
        string,
        { defaultVal: string; minVal: string; maxVal: string }
      >();
      for (const row of rows) {
        const key = stripBackticks(row[1] ?? '');
        documentedConfig.set(key, {
          defaultVal: stripBackticks(row[2] ?? ''),
          minVal: stripBackticks(row[3] ?? ''),
          maxVal: stripBackticks(row[4] ?? '')
        });
      }

      for (const key of configKeys) {
        const docRow = documentedConfig.get(key);
        expect(docRow, `Missing GameplayConfig key "${key}" in docs/GDD.md`).toBeDefined();

        const expectedDefault = DEFAULT_GAMEPLAY_CONFIG[key];
        if (typeof expectedDefault === 'boolean') {
          expect(
            docRow!.defaultVal === 'true',
            `GameplayConfig.${key} default drifted in docs/GDD.md`
          ).toBe(expectedDefault);
        } else {
          expect(
            Number(docRow!.defaultVal),
            `GameplayConfig.${key} default drifted in docs/GDD.md`
          ).toBe(expectedDefault);

          const limits = GAMEPLAY_CONFIG_LIMITS[key as keyof typeof GAMEPLAY_CONFIG_LIMITS];
          expect(Number(docRow!.minVal), `GameplayConfig.${key} min drifted in docs/GDD.md`).toBe(
            limits.min
          );
          expect(Number(docRow!.maxVal), `GameplayConfig.${key} max drifted in docs/GDD.md`).toBe(
            limits.max
          );
        }
      }
    });

    it('matches POWER_SHOT_SPEED_THRESHOLD, GoalNet defaults, and EngineInstance Magnus constants', () => {
      expect(gddMd).toContain(`POWER_SHOT_SPEED_THRESHOLD = ${POWER_SHOT_SPEED_THRESHOLD}`);

      const defaultNet = new GoalNet({
        side: 'left',
        mouthX: -600,
        topY: -85,
        bottomY: 85
      });
      expect(gddMd).toContain(`DEFAULT_NODE_COUNT = ${defaultNet.nodeCount}`);
      expect(gddMd).toContain('DEFAULT_NODE_MASS = 0.4');
      expect(gddMd).toContain('DEFAULT_K_SPRING = 0.14');
      expect(gddMd).toContain('DEFAULT_DAMPING = 0.05');

      expect(gddMd).toContain('magnusCoefficient: 0');
      expect(gddMd).toContain('magnusPressesRemaining = 2');
      expect(gddMd).toContain('magnusTimer = 3.0');
    });
  });

  describe('packages/client/docs/design.md & archived plans', () => {
    it('defines explicit scope boundaries for backdrop-filter blur and pill border-radius', () => {
      const designMd = readDoc(DESIGN_MD_PATH);
      expect(designMd).toContain('backdrop-filter: blur(...)');
      expect(designMd).toContain('border-radius: 999px');
      expect(designMd).toContain('LandingPage.svelte');
    });

    it('keeps superseded superpower plans archived with historical banners', () => {
      const archivedPlans = [
        '2026-11-13-comprehensive-29-fixes-plan.md',
        '2026-11-13-seven-fixes-parity.md'
      ];

      for (const fileName of archivedPlans) {
        const oldPath = resolve(REPO_ROOT, 'docs/superpowers/plans', fileName);
        const archivePath = resolve(REPO_ROOT, 'docs/superpowers/plans/archive', fileName);

        expect(existsSync(oldPath), `${fileName} should be moved out of active plans/`).toBe(false);
        expect(existsSync(archivePath), `${fileName} must exist in plans/archive/`).toBe(true);

        const topLines = readDoc(archivePath).split('\n').slice(0, 6).join('\n');
        expect(topLines).toMatch(/ARCHIVED|HISTORICAL|DEPRECATED/i);
      }
    });
  });
});
