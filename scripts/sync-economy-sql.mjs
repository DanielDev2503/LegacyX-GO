#!/usr/bin/env node
/**
 * Deterministic SQL sync generator for @legacyx/core canonical catalog & progression rules.
 *
 * Usage:
 *   node scripts/sync-economy-sql.mjs          # Writes supabase/migrations/<ECONOMY_SYNC_MIGRATION_FILENAME>
 *   node scripts/sync-economy-sql.mjs --check  # Exits non-zero if committed SQL diverges from @legacyx/core
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ECONOMY_SYNC_MIGRATION_FILENAME,
  generateEconomySyncSql
} from '../packages/core/dist/economy/sqlCodegen.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const TARGET_FILE = path.join(REPO_ROOT, 'supabase', 'migrations', ECONOMY_SYNC_MIGRATION_FILENAME);

const isCheckOnly = process.argv.includes('--check');
const generatedSql = generateEconomySyncSql();

if (isCheckOnly) {
  if (!fs.existsSync(TARGET_FILE)) {
    console.error(`[sync-economy-sql] Missing generated migration: ${TARGET_FILE}`);
    process.exit(1);
  }
  const existingSql = fs.readFileSync(TARGET_FILE, 'utf8').replace(/\r\n/g, '\n');
  if (existingSql !== generatedSql) {
    console.error(
      `[sync-economy-sql] Drift detected in ${path.relative(REPO_ROOT, TARGET_FILE)}. Run "npm run db:sync-economy" to regenerate.`
    );
    process.exit(1);
  }
  console.log(
    `[sync-economy-sql] OK — ${path.relative(REPO_ROOT, TARGET_FILE)} matches @legacyx/core.`
  );
  process.exit(0);
}

fs.mkdirSync(path.dirname(TARGET_FILE), { recursive: true });
fs.writeFileSync(TARGET_FILE, generatedSql, 'utf8');
console.log(
  `[sync-economy-sql] Wrote ${path.relative(REPO_ROOT, TARGET_FILE)} (${generatedSql.length} bytes).`
);
