#!/usr/bin/env node
/**
 * Zero-dependency generator that parses supabase/migrations/*.sql in chronological
 * order and emits packages/core/src/supabase/database.types.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const MIGRATIONS_DIR = path.join(REPO_ROOT, 'supabase', 'migrations');
const OUTPUT_FILE = path.join(
  REPO_ROOT,
  'packages',
  'core',
  'src',
  'supabase',
  'database.types.ts'
);

/**
 * Strongly-typed return overrides for JSONB-returning RPCs so TypeScript callers
 * get exact property autocomplete without `any`.
 */
const JSONB_RPC_RETURN_OVERRIDES = {
  admin_set_user_role: `{ success: boolean; user_id?: string; role?: Database['public']['Enums']['user_role']; error?: string }`,
  block_user: `{ success: boolean; error?: string }`,
  change_username_once: `{ success: boolean; username?: string; display_name?: string; name_changed?: boolean; error?: string; message?: string }`,
  check_account_availability: `{ username_taken: boolean; email_taken: boolean }`,
  claim_daily_mission: `{ success: boolean; xp?: number; level?: number; prestige?: number; coins?: number; unlocked_cosmetics?: string[]; error?: string }`,
  claim_rewarded_ad_coins: `{ success: boolean; error?: string; coins?: number; reward_amount?: number; claimed_today?: number; daily_limit?: number; remaining_today?: number; cooldown_seconds_left?: number; next_claim_at?: string | null }`,
  create_club: `{ success: boolean; club_id?: string; error?: string }`,
  delete_own_account: `{ success: boolean; error?: string }`,
  equip_cosmetic: `{ success: boolean; cosmetic_id?: string; error?: string }`,
  get_player_card: `{ found: boolean; id?: string; username?: string; display_name?: string; role?: string; is_verified?: boolean; avatar_url?: string | null; avatar_preset_id?: string; xp?: number; level?: number; prestige?: number; equipped_frame_id?: string; equipped_tag_id?: string | null; allow_dm_from?: 'all' | 'friends' | 'none'; club?: { id: string; name: string; acronym: string; crest_id: string; primary_color: string; accent_color: string; role: string } | null; elo?: number; matches_played?: number; wins?: number; losses?: number; draws?: number; goals?: number; assists?: number; saves?: number; mvp_count?: number; achievements?: string[]; created_at?: string | null }`,
  get_rewarded_ad_status: `{ success: boolean; error?: string; coins?: number; reward_amount?: number; claimed_today?: number; daily_limit?: number; remaining_today?: number; cooldown_seconds_left?: number; next_claim_at?: string | null }`,
  grant_match_progression: `{ success: boolean; players?: Array<Record<string, unknown>>; error?: string }`,
  invite_to_club: `{ success: boolean; invite_id?: string; error?: string }`,
  leave_or_kick_club_member: `{ success: boolean; error?: string }`,
  mute_user_global: `{ success: boolean; user_id?: string; expires_at?: string; error?: string }`,
  post_club_chat_message: `{ success: boolean; message_id?: string; error?: string }`,
  post_global_chat_message: `{ success: boolean; message_id?: string; error?: string }`,
  promote_club_member: `{ success: boolean; error?: string }`,
  purchase_cosmetic: `{ success: boolean; cosmetic_id?: string; coins?: number; error?: string }`,
  refresh_verification_code: `{ success: boolean; expires_in_minutes?: number; error?: string }`,
  remove_friend: `{ success: boolean; error?: string }`,
  report_ranked_match: `{ success: boolean; status?: string; error?: string }`,
  resolve_login_identifier: `{ found: boolean; id?: string; username?: string; display_name?: string; email?: string; role?: Database['public']['Enums']['user_role']; is_verified?: boolean }`,
  respond_club_invite: `{ success: boolean; club_id?: string; error?: string }`,
  respond_friend_request: `{ success: boolean; error?: string }`,
  save_user_kits: `{ success: boolean; local_kit?: Record<string, unknown> | null; visitor_kit?: Record<string, unknown> | null; error?: string; message?: string }`,
  send_direct_message: `{ success: boolean; id?: string; error?: string }`,
  send_friend_request: `{ success: boolean; friendship_id?: string; error?: string }`,
  unblock_user: `{ success: boolean; error?: string }`,
  update_avatar_metadata: `{ success: boolean; avatar_url?: string; error?: string }`,
  update_club_identity: `{ success: boolean; error?: string }`,
  update_dm_privacy: `{ success: boolean; allow_dm_from?: string; error?: string }`,
  verify_account_code: `{ success: boolean; already_verified?: boolean; user_id?: string; username?: string; display_name?: string; email?: string; role?: Database['public']['Enums']['user_role']; elo?: number; error?: string }`
};

function stripSqlComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '');
}

function splitTopLevelCommas(input) {
  const parts = [];
  let depth = 0;
  let inSingle = false;
  let current = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === "'" && input[i - 1] !== '\\') {
      inSingle = !inSingle;
      current += ch;
      continue;
    }
    if (!inSingle) {
      if (ch === '(') depth++;
      else if (ch === ')') depth = Math.max(0, depth - 1);
      else if (ch === ',' && depth === 0) {
        if (current.trim()) parts.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function findMatchingParen(str, openIdx) {
  let depth = 0;
  let inSingle = false;
  for (let i = openIdx; i < str.length; i++) {
    const ch = str[i];
    if (ch === "'" && str[i - 1] !== '\\') {
      inSingle = !inSingle;
      continue;
    }
    if (!inSingle) {
      if (ch === '(') depth++;
      else if (ch === ')') {
        depth--;
        if (depth === 0) return i;
      }
    }
  }
  return -1;
}

function sqlTypeToTs(rawType, enums) {
  const clean = rawType
    .replace(/\bDEFAULT\b[\s\S]*/i, '')
    .replace(/\bNOT\s+NULL\b/gi, '')
    .replace(/\bNULL\b/gi, '')
    .replace(/\bPRIMARY\s+KEY\b/gi, '')
    .replace(/\bUNIQUE\b/gi, '')
    .replace(/\bREFERENCES\b[\s\S]*/i, '')
    .replace(/\bCHECK\b[\s\S]*/i, '')
    .replace(/\bGENERATED\b[\s\S]*/i, '')
    .trim();

  const isArray = clean.endsWith('[]');
  const base = (isArray ? clean.slice(0, -2) : clean)
    .replace(/^public\./i, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  let tsType = 'unknown';
  if (enums.has(base)) {
    tsType = `Database['public']['Enums']['${base}']`;
  } else if (
    base === 'text' ||
    base === 'varchar' ||
    base === 'character varying' ||
    base === 'char' ||
    base === 'character' ||
    base === 'uuid' ||
    base === 'date' ||
    base === 'timestamptz' ||
    base === 'timestamp with time zone' ||
    base === 'timestamp without time zone' ||
    base === 'timestamp' ||
    base === 'inet'
  ) {
    tsType = 'string';
  } else if (
    base === 'int' ||
    base === 'int2' ||
    base === 'int4' ||
    base === 'int8' ||
    base === 'integer' ||
    base === 'smallint' ||
    base === 'bigint' ||
    base === 'numeric' ||
    base === 'decimal' ||
    base === 'real' ||
    base === 'double precision' ||
    base === 'float4' ||
    base === 'float8' ||
    base === 'serial' ||
    base === 'bigserial'
  ) {
    tsType = 'number';
  } else if (base === 'boolean' || base === 'bool') {
    tsType = 'boolean';
  } else if (base === 'jsonb' || base === 'json') {
    tsType = 'Json';
  } else if (base === 'void') {
    tsType = 'undefined';
  }

  return isArray ? `${tsType}[]` : tsType;
}

function parseEnums(sql, enums) {
  const re = /CREATE\s+TYPE\s+(?:public\.)?([a-zA-Z0-9_]+)\s+AS\s+ENUM\s*\(([\s\S]*?)\)\s*;/gi;
  let m;
  while ((m = re.exec(sql)) !== null) {
    const name = m[1].toLowerCase();
    const values = [];
    const valRe = /'([^']*)'/g;
    let vm;
    while ((vm = valRe.exec(m[2])) !== null) {
      values.push(vm[1]);
    }
    enums.set(name, values);
  }
}

function parseTables(sql, tables, enums) {
  // 1. CREATE TABLE
  const createRe = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?([a-zA-Z0-9_]+)\s*\(/gi;
  let m;
  while ((m = createRe.exec(sql)) !== null) {
    const tableName = m[1].toLowerCase();
    const openIdx = m.index + m[0].length - 1;
    const closeIdx = findMatchingParen(sql, openIdx);
    if (closeIdx === -1) continue;
    const body = sql.slice(openIdx + 1, closeIdx);
    if (!tables.has(tableName)) tables.set(tableName, new Map());
    const colMap = tables.get(tableName);

    for (const part of splitTopLevelCommas(body)) {
      if (/^(?:CONSTRAINT|PRIMARY\s+KEY|UNIQUE|FOREIGN\s+KEY|CHECK)\b/i.test(part)) continue;
      const colMatch = part.match(/^"?([a-zA-Z0-9_]+)"?\s+([\s\S]+)$/);
      if (!colMatch) continue;
      const colName = colMatch[1].toLowerCase();
      const rest = colMatch[2].trim();
      const hasDefault =
        /\bDEFAULT\b/i.test(rest) || (/\bPRIMARY\s+KEY\b/i.test(rest) && /\bSERIAL\b/i.test(rest));
      const isNotNull = /\bNOT\s+NULL\b/i.test(rest) || /\bPRIMARY\s+KEY\b/i.test(rest);
      const tsType = sqlTypeToTs(rest, enums);
      colMap.set(colName, {
        tsType,
        nullable: !isNotNull,
        optionalOnInsert: hasDefault || !isNotNull
      });
    }
  }

  // 2. ALTER TABLE ... ADD COLUMN
  const alterRe =
    /ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(?:public\.)?([a-zA-Z0-9_]+)\s+([\s\S]*?);/gi;
  while ((m = alterRe.exec(sql)) !== null) {
    const tableName = m[1].toLowerCase();
    const alterBody = m[2];
    const addRe = /ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?"?([a-zA-Z0-9_]+)"?\s+([^,;]+)/gi;
    let am;
    while ((am = addRe.exec(alterBody)) !== null) {
      if (!tables.has(tableName)) tables.set(tableName, new Map());
      const colMap = tables.get(tableName);
      const colName = am[1].toLowerCase();
      const rest = am[2].trim();
      const hasDefault = /\bDEFAULT\b/i.test(rest);
      const isNotNull = /\bNOT\s+NULL\b/i.test(rest);
      const tsType = sqlTypeToTs(rest, enums);
      colMap.set(colName, {
        tsType,
        nullable: !isNotNull,
        optionalOnInsert: hasDefault || !isNotNull
      });
    }
  }
}

function parseFunctions(sql, functions, enums) {
  const fnRe = /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?([a-zA-Z0-9_]+)\s*\(/gi;
  let m;
  while ((m = fnRe.exec(sql)) !== null) {
    const fnName = m[1].toLowerCase();
    const openIdx = m.index + m[0].length - 1;
    const closeIdx = findMatchingParen(sql, openIdx);
    if (closeIdx === -1) continue;
    const argsRaw = sql.slice(openIdx + 1, closeIdx).trim();

    const afterArgs = sql.slice(closeIdx + 1, closeIdx + 1200);
    const retMatch = afterArgs.match(/^\s*RETURNS\s+/i);
    if (!retMatch) continue;
    const retStart = closeIdx + 1 + retMatch[0].length;
    const retSlice = sql.slice(retStart, retStart + 1600);

    // Skip trigger functions
    if (/^trigger\b/i.test(retSlice.trim())) continue;

    // Parse arguments
    const args = [];
    if (argsRaw) {
      for (const rawParam of splitTopLevelCommas(argsRaw)) {
        const cleaned = rawParam.replace(/^(?:IN|OUT|INOUT|VARIADIC)\s+/i, '').trim();
        const pm = cleaned.match(/^"?([a-zA-Z0-9_]+)"?\s+([\s\S]+)$/);
        if (!pm) continue;
        const paramName = pm[1].toLowerCase();
        const rest = pm[2].trim();
        const hasDefault = /\bDEFAULT\b/i.test(rest) || /=/.test(rest);
        const typePart = rest.split(/\bDEFAULT\b|=/i)[0].trim();
        const tsType = sqlTypeToTs(typePart, enums);
        args.push({
          name: paramName,
          tsType: hasDefault ? `${tsType} | null` : tsType,
          optional: hasDefault
        });
      }
    }

    // Parse return type
    let returnsTs = 'unknown';
    const tableRetMatch = retSlice.match(/^TABLE\s*\(/i);
    if (tableRetMatch) {
      const tOpen = retStart + tableRetMatch[0].length - 1;
      const tClose = findMatchingParen(sql, tOpen);
      if (tClose !== -1) {
        const colsRaw = sql.slice(tOpen + 1, tClose);
        const cols = [];
        for (const colDef of splitTopLevelCommas(colsRaw)) {
          const cm = colDef.match(/^"?([a-zA-Z0-9_]+)"?\s+([\s\S]+)$/);
          if (!cm) continue;
          const colName = cm[1].toLowerCase();
          const colType = sqlTypeToTs(cm[2].trim(), enums);
          cols.push(`${colName}: ${colType}`);
        }
        returnsTs = `Array<{ ${cols.join('; ')} }>`;
      }
    } else {
      const scalarMatch = retSlice.match(
        /^([a-zA-Z0-9_.\[\]\s]+?)(?=\s+(?:LANGUAGE|AS|SECURITY|STABLE|IMMUTABLE|VOLATILE|SET)\b)/i
      );
      const rawRetType = scalarMatch ? scalarMatch[1].trim().toLowerCase() : 'unknown';
      if ((rawRetType === 'jsonb' || rawRetType === 'json') && JSONB_RPC_RETURN_OVERRIDES[fnName]) {
        returnsTs = JSONB_RPC_RETURN_OVERRIDES[fnName];
      } else {
        returnsTs = sqlTypeToTs(rawRetType, enums);
      }
    }

    functions.set(fnName, { args, returnsTs });
  }
}

function generate() {
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const enums = new Map();
  const tables = new Map();
  const functions = new Map();

  for (const file of files) {
    const raw = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    const sql = stripSqlComments(raw);
    parseEnums(sql, enums);
    parseTables(sql, tables, enums);
    parseFunctions(sql, functions, enums);
  }

  const lines = [];
  lines.push('// Auto-generated by scripts/generate-supabase-types.mjs — DO NOT EDIT MANUALLY.');
  lines.push('// Re-run with: npm run db:types');
  lines.push('');
  lines.push('export type Json =');
  lines.push('  | string');
  lines.push('  | number');
  lines.push('  | boolean');
  lines.push('  | null');
  lines.push('  | { [key: string]: Json | undefined }');
  lines.push('  | Json[];');
  lines.push('');
  lines.push('export interface Database {');
  lines.push('  public: {');

  // Tables
  lines.push('    Tables: {');
  for (const [tableName, colMap] of [...tables.entries()].sort((a, b) =>
    a[0].localeCompare(b[0])
  )) {
    lines.push(`      ${tableName}: {`);
    lines.push('        Row: {');
    for (const [colName, col] of colMap.entries()) {
      const t = col.nullable ? `${col.tsType} | null` : col.tsType;
      lines.push(`          ${colName}: ${t};`);
    }
    lines.push('        };');
    lines.push('        Insert: {');
    for (const [colName, col] of colMap.entries()) {
      const opt = col.optionalOnInsert ? '?' : '';
      const t = col.nullable ? `${col.tsType} | null` : col.tsType;
      lines.push(`          ${colName}${opt}: ${t};`);
    }
    lines.push('        };');
    lines.push('        Update: {');
    for (const [colName, col] of colMap.entries()) {
      const t = col.nullable ? `${col.tsType} | null` : col.tsType;
      lines.push(`          ${colName}?: ${t};`);
    }
    lines.push('        };');
    lines.push('      };');
  }
  lines.push('    };');

  // Functions
  lines.push('    Functions: {');
  for (const [fnName, fn] of [...functions.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    lines.push(`      ${fnName}: {`);
    if (fn.args.length === 0) {
      lines.push('        Args: Record<string, never>;');
    } else {
      lines.push('        Args: {');
      for (const arg of fn.args) {
        const opt = arg.optional ? '?' : '';
        lines.push(`          ${arg.name}${opt}: ${arg.tsType};`);
      }
      lines.push('        };');
    }
    lines.push(`        Returns: ${fn.returnsTs};`);
    lines.push('      };');
  }
  lines.push('    };');

  // Enums
  lines.push('    Enums: {');
  for (const [enumName, values] of [...enums.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const union = values.map((v) => `'${v}'`).join(' | ');
    lines.push(`      ${enumName}: ${union};`);
  }
  lines.push('    };');

  lines.push('  };');
  lines.push('}');
  lines.push('');

  fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, lines.join('\n'), 'utf8');
  console.log(
    `[db:types] Generated ${path.relative(REPO_ROOT, OUTPUT_FILE)} (${tables.size} tables, ${functions.size} functions, ${enums.size} enums from ${files.length} migrations).`
  );
}

generate();
