import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { callTypedRpc, type PostgrestRequestConfig } from '@legacyx/core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../../..');
const migrationsDir = path.join(repoRoot, 'supabase', 'migrations');

interface SqlFunctionParam {
  name: string;
  optional: boolean;
}

interface SqlFunctionSignature {
  name: string;
  params: SqlFunctionParam[];
  sourceFile: string;
}

interface TsRpcInvocation {
  file: string;
  line: number;
  fnName: string;
  keys: string[] | null;
}

function stripSqlComments(sql: string): string {
  return sql
    .replace(/--[^\n]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');
}

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inSingle) {
      current += ch;
      if (ch === "'" && input[i + 1] === "'") {
        current += input[++i];
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (inDouble) {
      current += ch;
      if (ch === '"') inDouble = false;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      current += ch;
    } else if (ch === '"') {
      inDouble = true;
      current += ch;
    } else if (ch === '(' || ch === '{' || ch === '[') {
      depth++;
      current += ch;
    } else if (ch === ')' || ch === '}' || ch === ']') {
      depth = Math.max(0, depth - 1);
      current += ch;
    } else if (ch === ',' && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function extractBalancedParens(text: string, openIdx: number): { content: string; endIdx: number } {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  for (let i = openIdx; i < text.length; i++) {
    const ch = text[i];
    if (inSingle) {
      if (ch === "'" && text[i + 1] === "'") {
        i++;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (inDouble) {
      if (ch === '"') inDouble = false;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
    } else if (ch === '"') {
      inDouble = true;
    } else if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
      if (depth === 0) {
        return { content: text.slice(openIdx + 1, i), endIdx: i };
      }
    }
  }
  return { content: '', endIdx: openIdx };
}

function parseSqlFunctions(): Map<string, SqlFunctionSignature> {
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const functions = new Map<string, SqlFunctionSignature>();
  const fnRe = /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/gi;

  for (const file of files) {
    const raw = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const clean = stripSqlComments(raw);
    fnRe.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = fnRe.exec(clean)) !== null) {
      const fnName = match[1].toLowerCase();
      const openIdx = match.index + match[0].length - 1;
      const { content } = extractBalancedParens(clean, openIdx);
      const rawParams = splitTopLevelCommas(content);
      const params: SqlFunctionParam[] = [];

      for (const rawParam of rawParams) {
        let p = rawParam.trim();
        if (!p) continue;
        // Skip OUT parameters (they are return columns, not input arguments)
        if (/^OUT\s+/i.test(p)) continue;
        p = p.replace(/^(?:IN|INOUT|VARIADIC)\s+/i, '').trim();
        const optional = /\bDEFAULT\b/i.test(p) || /\s*=\s*/.test(p);
        const nameMatch = p.match(/^"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+/);
        if (nameMatch) {
          params.push({ name: nameMatch[1], optional });
        }
      }

      functions.set(fnName, {
        name: fnName,
        params,
        sourceFile: file
      });
    }
  }

  return functions;
}

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectSourceFiles(full));
    } else if (entry.isFile() && (entry.name.endsWith('.ts') || entry.name.endsWith('.svelte'))) {
      out.push(full);
    }
  }
  return out;
}

function extractObjectLiteralKeys(source: string, openBraceIdx: number): string[] | null {
  if (source[openBraceIdx] !== '{') return null;
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  let endIdx = -1;

  for (let i = openBraceIdx; i < source.length; i++) {
    const ch = source[i];
    if (inSingle) {
      if (ch === '\\') {
        i++;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (inDouble) {
      if (ch === '\\') {
        i++;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }
    if (inBacktick) {
      if (ch === '\\') {
        i++;
      } else if (ch === '`') {
        inBacktick = false;
      }
      continue;
    }
    if (ch === "'") inSingle = true;
    else if (ch === '"') inDouble = true;
    else if (ch === '`') inBacktick = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        endIdx = i;
        break;
      }
    }
  }

  if (endIdx < 0) return null;
  const inner = source.slice(openBraceIdx + 1, endIdx).trim();
  if (!inner) return [];

  // Split top-level entries inside object literal
  const keys: string[] = [];
  let braceDepth = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  inSingle = false;
  inDouble = false;
  inBacktick = false;
  let entryStart = 0;

  const pushEntry = (segment: string) => {
    const trimmed = segment
      .replace(/\/\/[^\n]*/g, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .trim();
    if (!trimmed) return;
    if (trimmed.startsWith('...')) return;
    const keyMatch = trimmed.match(/^(['"]?)([a-zA-Z_][a-zA-Z0-9_]*)\1(?:\s*:|\s*$)/);
    if (keyMatch) {
      keys.push(keyMatch[2]);
    }
  };

  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (inSingle) {
      if (ch === '\\') i++;
      else if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '\\') i++;
      else if (ch === '"') inDouble = false;
      continue;
    }
    if (inBacktick) {
      if (ch === '\\') i++;
      else if (ch === '`') inBacktick = false;
      continue;
    }
    if (ch === "'") inSingle = true;
    else if (ch === '"') inDouble = true;
    else if (ch === '`') inBacktick = true;
    else if (ch === '{') braceDepth++;
    else if (ch === '}') braceDepth--;
    else if (ch === '(') parenDepth++;
    else if (ch === ')') parenDepth--;
    else if (ch === '[') bracketDepth++;
    else if (ch === ']') bracketDepth--;
    else if (ch === ',' && braceDepth === 0 && parenDepth === 0 && bracketDepth === 0) {
      pushEntry(inner.slice(entryStart, i));
      entryStart = i + 1;
    }
  }
  pushEntry(inner.slice(entryStart));
  return keys;
}

function extractTsRpcInvocations(): TsRpcInvocation[] {
  const dirs = [
    path.join(repoRoot, 'packages', 'server', 'src'),
    path.join(repoRoot, 'packages', 'client', 'src')
  ];
  const invocations: TsRpcInvocation[] = [];
  const callRe = /\b(callRpc|callSafeRpc|callTypedRpc)\s*(?:<[^()]*>)?\s*\(/g;

  for (const dir of dirs) {
    for (const file of collectSourceFiles(dir)) {
      const content = fs.readFileSync(file, 'utf8');
      callRe.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = callRe.exec(content)) !== null) {
        const helperName = match[1];
        const openIdx = match.index + match[0].length - 1;
        const { content: argList } = extractBalancedParens(content, openIdx);
        const args = splitTopLevelCommas(argList);

        const fnArgIdx = helperName === 'callTypedRpc' ? 1 : 0;
        const payloadArgIdx = helperName === 'callTypedRpc' ? 2 : 1;

        const fnArg = args[fnArgIdx]?.trim() ?? '';
        const fnMatch = fnArg.match(/^['"]([a-zA-Z_][a-zA-Z0-9_]*)['"]$/);
        if (!fnMatch) continue;

        const fnName = fnMatch[1].toLowerCase();
        const line = content.slice(0, match.index).split('\n').length;
        const payloadArg = args[payloadArgIdx]?.trim() ?? '';
        let keys: string[] | null = null;
        if (payloadArg.startsWith('{')) {
          keys = extractObjectLiteralKeys(payloadArg, 0);
        }

        invocations.push({
          file: path.relative(repoRoot, file),
          line,
          fnName,
          keys
        });
      }
    }
  }

  return invocations;
}

// Compile-time negative & positive contract assertions for callTypedRpc
function _compileTimeRpcTypeChecks(config: PostgrestRequestConfig): void {
  // Valid call compiles cleanly
  void callTypedRpc(config, 'get_player_rank_summary', {
    target_player_id: '00000000-0000-0000-0000-000000000000',
    category: 'elo'
  });

  // @ts-expect-error nonexistent RPC name must be rejected at compile time
  void callTypedRpc(config, 'non_existent_rpc_name', {});

  void callTypedRpc(config, 'get_player_rank_summary', {
    // @ts-expect-error mismatched parameter name p_player_id must be rejected
    p_player_id: '00000000-0000-0000-0000-000000000000',
    p_category: 'elo'
  });

  void callTypedRpc(config, 'get_player_rank_summary_v3', {
    // @ts-expect-error mismatched parameter name p_player_id must be rejected
    p_player_id: '00000000-0000-0000-0000-000000000000',
    p_category: 'elo'
  });
}
void _compileTimeRpcTypeChecks;

describe('Supabase SQL-to-TypeScript RPC & Typed PostgREST Contract', () => {
  const sqlFunctions = parseSqlFunctions();
  const tsInvocations = extractTsRpcInvocations();

  it('discovers all active RPC invocations across server and client workspaces', () => {
    expect(sqlFunctions.size).toBeGreaterThanOrEqual(40);
    expect(tsInvocations.length).toBeGreaterThanOrEqual(30);
  });

  it('verifies every TypeScript RPC name is defined in supabase/migrations/*.sql', () => {
    const missing: string[] = [];
    for (const inv of tsInvocations) {
      if (!sqlFunctions.has(inv.fnName)) {
        missing.push(`${inv.fnName} (${inv.file}:${inv.line})`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('verifies every TypeScript RPC argument key matches SQL parameter names and satisfies required params', () => {
    const mismatches: string[] = [];

    for (const inv of tsInvocations) {
      if (inv.keys === null) continue;
      const sqlFn = sqlFunctions.get(inv.fnName);
      if (!sqlFn) continue;

      const validParamNames = new Set(sqlFn.params.map((p) => p.name));
      for (const key of inv.keys) {
        if (!validParamNames.has(key)) {
          mismatches.push(
            `Unknown param '${key}' for RPC '${inv.fnName}' at ${inv.file}:${inv.line} (SQL params in ${sqlFn.sourceFile}: ${[...validParamNames].join(', ')})`
          );
        }
      }

      const providedSet = new Set(inv.keys);
      for (const param of sqlFn.params) {
        if (!param.optional && !providedSet.has(param.name)) {
          mismatches.push(
            `Missing required param '${param.name}' for RPC '${inv.fnName}' at ${inv.file}:${inv.line} (SQL in ${sqlFn.sourceFile})`
          );
        }
      }
    }

    expect(mismatches).toEqual([]);
  });

  it('verifies zero raw /rest/v1/ calls remain in migrated server and client modules', () => {
    const migratedFiles = [
      'packages/server/src/auth/AuthService.ts',
      'packages/client/src/ui/state/userProfile.svelte.ts',
      'packages/client/src/ui/state/playerCardStore.svelte.ts',
      'packages/client/src/ads/AdManager.svelte.ts'
    ];

    for (const relPath of migratedFiles) {
      const content = fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
      expect(content, `${relPath} must not contain raw /rest/v1/ URLs`).not.toContain('/rest/v1/');
    }
  });

  it('verifies zero any types remain in AuthService.ts', () => {
    const authServicePath = path.join(repoRoot, 'packages/server/src/auth/AuthService.ts');
    const raw = fs.readFileSync(authServicePath, 'utf8');
    const withoutComments = raw
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    const withoutStrings = withoutComments
      .replace(/'(?:\\.|[^'\\])*'/g, "''")
      .replace(/"(?:\\.|[^"\\])*"/g, '""')
      .replace(/`(?:\\.|[^`\\])*`/g, '``');
    expect(withoutStrings).not.toMatch(/\bany\b/);
  });

  it('verifies generated database.types.ts includes every invoked RPC', () => {
    const typesPath = path.join(repoRoot, 'packages/core/src/supabase/database.types.ts');
    const typesContent = fs.readFileSync(typesPath, 'utf8');
    const uniqueRpcs = new Set(tsInvocations.map((i) => i.fnName));

    const missingFromTypes: string[] = [];
    for (const rpc of uniqueRpcs) {
      const re = new RegExp(`\\b${rpc}:\\s*\\{`);
      if (!re.test(typesContent)) {
        missingFromTypes.push(rpc);
      }
    }
    expect(missingFromTypes).toEqual([]);
  });
});
