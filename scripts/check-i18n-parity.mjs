import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const LOCALES = ['es', 'en', 'pt'];
const NAMESPACES = ['gatekeeper', 'lobby', 'hud', 'settings', 'cosmetics', 'legal', 'errors'];

function extractPlaceholders(str) {
  const matches = new Set();
  const re = /\{([a-zA-Z0-9_]+)\}/g;
  let m;
  while ((m = re.exec(str)) !== null) {
    matches.add(m[1]);
  }
  return [...matches].sort();
}

function flattenLeaves(obj, prefix = '', out = new Map()) {
  if (typeof obj === 'string') {
    out.set(prefix, obj);
    return out;
  }
  if (Array.isArray(obj)) {
    out.set(`${prefix}.__length`, String(obj.length));
    obj.forEach((item, idx) => {
      flattenLeaves(item, `${prefix}[${idx}]`, out);
    });
    return out;
  }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      const nextKey = prefix ? `${prefix}.${k}` : k;
      flattenLeaves(v, nextKey, out);
    }
  }
  return out;
}

async function loadTsModule(absPath) {
  // Dynamically import compiled/transpiled or use tsx/esbuild-free TS stripping via simple parser?
  // Node 22 supports type-stripping or we can import via tsx when invoked, OR parse cleanly.
  // Actually, Node 22 with --experimental-strip-types or tsx handles .ts directly!
  return import(pathToFileURL(absPath).href);
}

export async function validateI18nParity(rootDir) {
  const nsRoot = path.join(rootDir, 'packages', 'client', 'src', 'i18n', 'namespaces');
  const violations = [];

  for (const ns of NAMESPACES) {
    const loaded = {};
    for (const loc of LOCALES) {
      const filePath = path.join(nsRoot, ns, `${loc}.ts`);
      if (!fs.existsSync(filePath)) {
        violations.push(`Missing namespace file: ${path.relative(rootDir, filePath)}`);
        continue;
      }
      const mod = await loadTsModule(filePath);
      const exportName = `${ns}${loc[0].toUpperCase()}${loc.slice(1)}`;
      const dict = mod[exportName];
      if (!dict || typeof dict !== 'object') {
        violations.push(`Expected export "${exportName}" in ${path.relative(rootDir, filePath)}`);
        continue;
      }
      loaded[loc] = flattenLeaves(dict);
    }

    const base = loaded.es;
    if (!base) continue;

    for (const loc of ['en', 'pt']) {
      const target = loaded[loc];
      if (!target) continue;

      for (const [key, baseVal] of base.entries()) {
        if (!target.has(key)) {
          violations.push(`[${ns}] Missing key in "${loc}": ${key}`);
          continue;
        }
        if (key.endsWith('.__length')) {
          if (target.get(key) !== baseVal) {
            violations.push(
              `[${ns}] Array length mismatch for ${key}: es=${baseVal}, ${loc}=${target.get(key)}`
            );
          }
          continue;
        }
        const basePh = extractPlaceholders(baseVal);
        const targetPh = extractPlaceholders(target.get(key));
        if (basePh.join(',') !== targetPh.join(',')) {
          violations.push(
            `[${ns}] Placeholder mismatch for "${key}": es=[${basePh.join(', ')}], ${loc}=[${targetPh.join(', ')}]`
          );
        }
      }

      for (const key of target.keys()) {
        if (!base.has(key)) {
          violations.push(`[${ns}] Extra key in "${loc}" not in "es": ${key}`);
        }
      }
    }
  }

  return {
    ok: violations.length === 0,
    namespacesChecked: NAMESPACES.length,
    violations
  };
}

async function main() {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const rootDir = path.resolve(scriptDir, '..');
  const result = await validateI18nParity(rootDir);
  if (!result.ok) {
    console.error(`[check:i18n] Found ${result.violations.length} i18n parity violation(s):`);
    for (const v of result.violations) {
      console.error(`  - ${v}`);
    }
    process.exit(1);
  }
  console.log(
    `[check:i18n] OK: ${result.namespacesChecked} namespaces checked across ES/EN/PT, 0 key or placeholder violations.`
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
