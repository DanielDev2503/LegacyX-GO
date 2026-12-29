import type { Database, Json } from './database.types.js';

export type PublicSchema = Database['public'];
export type TableName = keyof PublicSchema['Tables'];
export type TableRow<T extends TableName> = PublicSchema['Tables'][T]['Row'];
export type TableInsert<T extends TableName> = PublicSchema['Tables'][T]['Insert'];
export type TableUpdate<T extends TableName> = PublicSchema['Tables'][T]['Update'];
export type RpcName = keyof PublicSchema['Functions'];
export type RpcArgs<Fn extends RpcName> = PublicSchema['Functions'][Fn]['Args'];
export type RpcReturns<Fn extends RpcName> = PublicSchema['Functions'][Fn]['Returns'];

export type PostgrestFetch = (input: string, init?: RequestInit) => Promise<Response>;

export interface PostgrestRequestConfig {
  supabaseUrl: string;
  headers: Record<string, string>;
  fetchImpl?: PostgrestFetch;
}

export interface PostgrestResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  jsonValid: boolean;
  errorMessage?: string;
  response: Response;
}

export interface PostgrestSelectOptions {
  filter?: string;
  select?: string;
  order?: string;
  limit?: number;
}

export interface PostgrestWriteOptions {
  prefer?: 'return=minimal' | 'return=representation';
}

export const PROFILE_EXTENDED_SELECT =
  'id,username,display_name,email,role,is_verified,name_changed,avatar_url,avatar_preset_id,avatar_updated_at,xp,level,prestige,coins,equipped_frame_id,equipped_tag_id,equipped_turbo_id,equipped_magnus_id,equipped_explosion_id,equipped_ball_id,equipped_pitch_id,allow_dm_from,local_kit,visitor_kit';

export const PROFILE_BASE_SELECT =
  'id,username,display_name,email,role,is_verified,name_changed';

export type ProfileBaseColumns = Pick<
  TableRow<'profiles'>,
  'id' | 'username' | 'display_name' | 'email' | 'role' | 'is_verified' | 'name_changed'
>;

export type ProfileExtendedColumns = Partial<
  Pick<
    TableRow<'profiles'>,
    | 'avatar_url'
    | 'avatar_preset_id'
    | 'avatar_updated_at'
    | 'xp'
    | 'level'
    | 'prestige'
    | 'coins'
    | 'equipped_frame_id'
    | 'equipped_tag_id'
    | 'equipped_turbo_id'
    | 'equipped_magnus_id'
    | 'equipped_explosion_id'
    | 'equipped_ball_id'
    | 'equipped_pitch_id'
    | 'allow_dm_from'
    | 'local_kit'
    | 'visitor_kit'
  >
>;

export type ProfileSelectedRow = ProfileBaseColumns & ProfileExtendedColumns;

interface PostgrestErrorShape {
  message?: string;
  error_description?: string;
  error?: string;
  msg?: string;
}

function getFetch(config: PostgrestRequestConfig): PostgrestFetch {
  return config.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
}

async function parseResponseJson<T>(
  res: Response
): Promise<{ ok: boolean; data: T | null }> {
  try {
    if (typeof res.text === 'function') {
      const text = await res.text();
      if (!text || !text.trim()) {
        return { ok: true, data: null };
      }
      return { ok: true, data: JSON.parse(text) as T };
    }
    if (typeof res.json === 'function') {
      return { ok: true, data: (await res.json()) as T };
    }
    return { ok: false, data: null };
  } catch {
    return { ok: false, data: null };
  }
}

function extractPostgrestError(parsed: unknown): string | undefined {
  if (!parsed || typeof parsed !== 'object') return undefined;
  const obj = parsed as PostgrestErrorShape;
  return obj.message || obj.error_description || obj.error || obj.msg || undefined;
}

function buildTableUrl(
  supabaseUrl: string,
  table: TableName,
  options?: PostgrestSelectOptions
): string {
  const parts: string[] = [];
  if (options?.filter) {
    parts.push(options.filter);
  }
  if (options?.select) {
    parts.push(`select=${options.select}`);
  }
  if (options?.order) {
    parts.push(`order=${options.order}`);
  }
  if (typeof options?.limit === 'number') {
    parts.push(`limit=${options.limit}`);
  }
  const base = `${supabaseUrl}/rest/v1/${table}`;
  return parts.length > 0 ? `${base}?${parts.join('&')}` : base;
}

export async function callTypedRpc<Fn extends RpcName>(
  config: PostgrestRequestConfig,
  fnName: Fn,
  args: RpcArgs<Fn>
): Promise<PostgrestResult<RpcReturns<Fn>>> {
  const fetchFn = getFetch(config);
  const res = await fetchFn(`${config.supabaseUrl}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: config.headers,
    body: JSON.stringify(args)
  });
  const parsed = await parseResponseJson<RpcReturns<Fn>>(res);
  const errorMessage = !res.ok
    ? extractPostgrestError(parsed.data) || `RPC ${fnName} failed (${res.status})`
    : undefined;
  return {
    ok: res.ok,
    status: res.status,
    data: parsed.ok ? parsed.data : null,
    jsonValid: parsed.ok,
    errorMessage,
    response: res
  };
}

export async function selectFromTable<
  T extends TableName,
  Row = TableRow<T>
>(
  config: PostgrestRequestConfig,
  table: T,
  options?: PostgrestSelectOptions
): Promise<PostgrestResult<Row[]>> {
  const fetchFn = getFetch(config);
  const url = buildTableUrl(config.supabaseUrl, table, options);
  const res = await fetchFn(url, { headers: config.headers });
  const parsed = await parseResponseJson<Row[]>(res);
  return {
    ok: res.ok,
    status: res.status,
    data: parsed.ok && Array.isArray(parsed.data) ? parsed.data : null,
    jsonValid: parsed.ok,
    errorMessage: !res.ok ? extractPostgrestError(parsed.data) : undefined,
    response: res
  };
}

export async function insertIntoTable<T extends TableName>(
  config: PostgrestRequestConfig,
  table: T,
  payload: TableInsert<T> | TableInsert<T>[],
  options?: PostgrestWriteOptions
): Promise<PostgrestResult<TableRow<T>[]>> {
  const fetchFn = getFetch(config);
  const headers: Record<string, string> = options?.prefer
    ? { ...config.headers, Prefer: options.prefer }
    : config.headers;
  const res = await fetchFn(`${config.supabaseUrl}/rest/v1/${table}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload)
  });
  if (options?.prefer === 'return=minimal') {
    return {
      ok: res.ok,
      status: res.status,
      data: null,
      jsonValid: true,
      response: res
    };
  }
  const parsed = await parseResponseJson<TableRow<T>[]>(res);
  return {
    ok: res.ok,
    status: res.status,
    data: parsed.ok && Array.isArray(parsed.data) ? parsed.data : null,
    jsonValid: parsed.ok,
    errorMessage: !res.ok ? extractPostgrestError(parsed.data) : undefined,
    response: res
  };
}

export async function updateTable<T extends TableName>(
  config: PostgrestRequestConfig,
  table: T,
  filterQuery: string,
  payload: TableUpdate<T>,
  options?: PostgrestWriteOptions
): Promise<PostgrestResult<TableRow<T>[]>> {
  const fetchFn = getFetch(config);
  const headers: Record<string, string> = options?.prefer
    ? { ...config.headers, Prefer: options.prefer }
    : config.headers;
  const url = `${config.supabaseUrl}/rest/v1/${table}?${filterQuery}`;
  const res = await fetchFn(url, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(payload)
  });
  if (options?.prefer === 'return=minimal') {
    return {
      ok: res.ok,
      status: res.status,
      data: null,
      jsonValid: true,
      response: res
    };
  }
  const parsed = await parseResponseJson<TableRow<T>[]>(res);
  return {
    ok: res.ok,
    status: res.status,
    data: parsed.ok && Array.isArray(parsed.data) ? parsed.data : null,
    jsonValid: parsed.ok,
    errorMessage: !res.ok ? extractPostgrestError(parsed.data) : undefined,
    response: res
  };
}

export async function deleteFromTable<T extends TableName>(
  config: PostgrestRequestConfig,
  table: T,
  filterQuery: string
): Promise<PostgrestResult<null>> {
  const fetchFn = getFetch(config);
  const url = `${config.supabaseUrl}/rest/v1/${table}?${filterQuery}`;
  const res = await fetchFn(url, {
    method: 'DELETE',
    headers: config.headers
  });
  return {
    ok: res.ok,
    status: res.status,
    data: null,
    jsonValid: true,
    response: res
  };
}

export async function fetchProfileRowWithFallback(
  config: PostgrestRequestConfig,
  userId: string,
  options?: { checkColumnErrorBody?: boolean }
): Promise<PostgrestResult<ProfileSelectedRow | null>> {
  const encodedId = encodeURIComponent(userId);
  const fetchFn = getFetch(config);

  let res = await fetchFn(
    `${config.supabaseUrl}/rest/v1/profiles?id=eq.${encodedId}&select=${PROFILE_EXTENDED_SELECT}`,
    { headers: config.headers }
  );

  if (!res.ok && res.status === 400) {
    let shouldFallback = true;
    if (options?.checkColumnErrorBody) {
      const errBody =
        typeof res.clone === 'function'
          ? await res
              .clone()
              .text()
              .catch(() => '')
          : '';
      shouldFallback = !errBody || /column|does not exist|42703/i.test(errBody);
    }
    if (shouldFallback) {
      res = await fetchFn(
        `${config.supabaseUrl}/rest/v1/profiles?id=eq.${encodedId}&select=${PROFILE_BASE_SELECT}`,
        { headers: config.headers }
      );
    }
  }

  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      data: null,
      jsonValid: false,
      response: res
    };
  }

  const parsed = await parseResponseJson<ProfileSelectedRow[]>(res);
  if (!parsed.ok || !Array.isArray(parsed.data)) {
    return {
      ok: true,
      status: res.status,
      data: null,
      jsonValid: false,
      response: res
    };
  }

  return {
    ok: true,
    status: res.status,
    data: parsed.data[0] ?? null,
    jsonValid: true,
    response: res
  };
}

export type { Database, Json };
