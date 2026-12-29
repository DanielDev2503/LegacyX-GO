import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SOURCE_EXTENSIONS = new Set(['.ts', '.mts', '.js', '.mjs', '.svelte']);
const DEFAULT_MAX_LINES = 600;

export function countLines(source) {
  if (!source) return 0;
  const lines = source.split(/\r?\n/);
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines.length;
}

function extractSvelteScripts(source) {
  const blocks = [];
  const scriptRe = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = scriptRe.exec(source)) !== null) {
    blocks.push(match[1]);
  }
  return blocks.join('\n');
}

function stripCommentsPreservingStrings(code) {
  let out = '';
  let i = 0;
  const len = code.length;
  while (i < len) {
    const ch = code[i];
    const next = code[i + 1];
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      out += ch;
      i++;
      while (i < len) {
        const c = code[i];
        out += c;
        if (c === '\\') {
          i++;
          if (i < len) out += code[i];
        } else if (c === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && code[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function hasRuntimeImportClause(clause) {
  const trimmed = clause.trim();
  if (!trimmed) return false;
  if (/^type\s+/.test(trimmed)) return false;

  const braceStart = trimmed.indexOf('{');
  const braceEnd = trimmed.lastIndexOf('}');
  if (braceStart === -1 || braceEnd === -1) {
    // Default or namespace import without leading `type`
    return true;
  }

  const beforeBrace = trimmed.slice(0, braceStart).replace(/,\s*$/, '').trim();
  if (beforeBrace.length > 0) {
    // Has a default import alongside named imports
    return true;
  }

  const inside = trimmed.slice(braceStart + 1, braceEnd);
  const specifiers = inside
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (specifiers.length === 0) return false;
  return specifiers.some((spec) => !/^type\s+/.test(spec));
}

export function extractRuntimeImportSpecifiers(source, filePath) {
  const scriptSource = filePath.endsWith('.svelte') ? extractSvelteScripts(source) : source;
  const cleaned = stripCommentsPreservingStrings(scriptSource);
  const specifiers = [];

  // 1. Side-effect imports: import './foo.js';
  const sideEffectRe = /(?:^|[;\n])\s*import\s+['"]([^'"]+)['"]/g;
  let match;
  while ((match = sideEffectRe.exec(cleaned)) !== null) {
    specifiers.push(match[1]);
  }

  // 2. Standard imports: import <clause> from '...';
  const importFromRe = /(?:^|[;\n])\s*import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g;
  while ((match = importFromRe.exec(cleaned)) !== null) {
    const clause = match[1];
    const spec = match[2];
    if (hasRuntimeImportClause(clause)) {
      specifiers.push(spec);
    }
  }

  // 3. Re-exports: export <clause> from '...';
  const exportFromRe = /(?:^|[;\n])\s*export\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g;
  while ((match = exportFromRe.exec(cleaned)) !== null) {
    const clause = match[1];
    const spec = match[2];
    if (hasRuntimeImportClause(clause)) {
      specifiers.push(spec);
    }
  }

  return specifiers;
}

function resolveRelativeImport(fromFile, specifier, knownFiles) {
  if (!specifier.startsWith('.')) return null;
  const dir = path.dirname(fromFile);
  const rawTarget = path.resolve(dir, specifier);

  const candidates = [rawTarget];
  const ext = path.extname(rawTarget);
  if (ext === '.js' || ext === '.mjs') {
    const stem = rawTarget.slice(0, -ext.length);
    candidates.push(`${stem}.ts`, `${stem}.mts`, `${stem}.svelte`, `${stem}.js`, `${stem}.mjs`);
  } else if (!ext) {
    candidates.push(
      `${rawTarget}.ts`,
      `${rawTarget}.mts`,
      `${rawTarget}.svelte`,
      `${rawTarget}.js`,
      `${rawTarget}.mjs`,
      path.join(rawTarget, 'index.ts'),
      path.join(rawTarget, 'index.js')
    );
  }

  for (const candidate of candidates) {
    if (knownFiles.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

function collectSourceFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectSourceFiles(full, out);
    } else if (entry.isFile() && SOURCE_EXTENSIONS.has(path.extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

export function findRuntimeCycles(graph) {
  const visited = new Set();
  const inStack = new Set();
  const stack = [];
  const cycles = [];
  const seenSignatures = new Set();

  function dfs(node) {
    visited.add(node);
    inStack.add(node);
    stack.push(node);

    const neighbors = graph.get(node) ?? [];
    for (const next of neighbors) {
      if (!visited.has(next)) {
        dfs(next);
      } else if (inStack.has(next)) {
        const idx = stack.indexOf(next);
        const cycle = stack.slice(idx);
        const minNode = [...cycle].sort()[0];
        const minIdx = cycle.indexOf(minNode);
        const canonical = [...cycle.slice(minIdx), ...cycle.slice(0, minIdx)];
        const sig = canonical.join(' -> ');
        if (!seenSignatures.has(sig)) {
          seenSignatures.add(sig);
          cycles.push([...canonical, canonical[0]]);
        }
      }
    }

    stack.pop();
    inStack.delete(node);
  }

  for (const node of [...graph.keys()].sort()) {
    if (!visited.has(node)) {
      dfs(node);
    }
  }

  return cycles;
}

function toPosixRel(rootDir, absPath) {
  return path.relative(rootDir, absPath).split(path.sep).join('/');
}

export function checkArchitecture({
  rootDir,
  baselinePath = path.join(rootDir, 'scripts', 'architecture-loc-baseline.json'),
  maxLines = DEFAULT_MAX_LINES,
  updateBaseline = false
}) {
  const packagesDir = path.join(rootDir, 'packages');
  const sourceFiles = [];
  if (fs.existsSync(packagesDir)) {
    for (const pkgEntry of fs.readdirSync(packagesDir, { withFileTypes: true })) {
      if (!pkgEntry.isDirectory()) continue;
      const srcDir = path.join(packagesDir, pkgEntry.name, 'src');
      collectSourceFiles(srcDir, sourceFiles);
    }
  }
  sourceFiles.sort();

  const knownFiles = new Set(sourceFiles);
  const graph = new Map();
  const lineCounts = new Map();

  for (const absFile of sourceFiles) {
    const content = fs.readFileSync(absFile, 'utf8');
    const rel = toPosixRel(rootDir, absFile);
    lineCounts.set(rel, countLines(content));

    const specs = extractRuntimeImportSpecifiers(content, absFile);
    const deps = [];
    for (const spec of specs) {
      const resolved = resolveRelativeImport(absFile, spec, knownFiles);
      if (resolved && resolved !== absFile) {
        deps.push(toPosixRel(rootDir, resolved));
      }
    }
    graph.set(rel, [...new Set(deps)].sort());
  }

  const cycles = findRuntimeCycles(graph);

  if (updateBaseline) {
    const nextBaseline = {};
    for (const [rel, lines] of [...lineCounts.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (lines > maxLines) {
        nextBaseline[rel] = lines;
      }
    }
    fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
    fs.writeFileSync(baselinePath, `${JSON.stringify(nextBaseline, null, 2)}\n`, 'utf8');
  }

  let baseline = {};
  if (fs.existsSync(baselinePath)) {
    baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  }

  const locViolations = [];
  for (const [rel, lines] of [...lineCounts.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const limit = Object.prototype.hasOwnProperty.call(baseline, rel) ? baseline[rel] : maxLines;
    if (lines > limit) {
      locViolations.push({
        file: rel,
        lines,
        limit,
        isBaselined: Object.prototype.hasOwnProperty.call(baseline, rel)
      });
    }
  }

  return {
    fileCount: sourceFiles.length,
    cycles,
    locViolations,
    ok: cycles.length === 0 && locViolations.length === 0
  };
}

function main() {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const rootDir = path.resolve(scriptDir, '..');
  const updateBaseline = process.argv.includes('--update-baseline');
  const result = checkArchitecture({ rootDir, updateBaseline });

  if (updateBaseline) {
    console.log(
      `[check:arch] Updated baseline at scripts/architecture-loc-baseline.json (${result.fileCount} files scanned).`
    );
  }

  if (result.cycles.length > 0) {
    console.error(
      `[check:arch] Found ${result.cycles.length} circular runtime import cycle(s) in packages/*/src/:`
    );
    for (const cycle of result.cycles) {
      console.error(`  - ${cycle.join(' -> ')}`);
    }
  }

  if (result.locViolations.length > 0) {
    console.error(
      `[check:arch] Found ${result.locViolations.length} line-count guardrail violation(s):`
    );
    for (const v of result.locViolations) {
      const reason = v.isBaselined
        ? `grew past baseline ratchet (${v.lines} > ${v.limit})`
        : `exceeds ${v.limit}-line limit for new/unbaselined files (${v.lines} > ${v.limit})`;
      console.error(`  - ${v.file}: ${reason}`);
    }
  }

  if (!result.ok) {
    process.exit(1);
  }

  console.log(
    `[check:arch] OK: ${result.fileCount} source files checked, 0 circular runtime imports, 0 LOC violations.`
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
