export interface EnvValidationIssue {
  key: string;
  reason: 'missing' | 'placeholder' | 'invalid';
  message: string;
}

export interface EnvValidationResult {
  ok: boolean;
  mode: 'production' | 'development' | 'test';
  issues: EnvValidationIssue[];
}

export interface ValidateServerEnvOptions {
  logger?: Pick<Console, 'warn' | 'error'>;
  throwOnProductionError?: boolean;
}

const PLACEHOLDER_EXACT_VALUES = new Set([
  'https://your-project.supabase.co',
  'your_supabase_publishable_key',
  'change_me_ranked_match_hmac_secret',
  'change_me',
  'changeme',
  'placeholder',
  'replace_me'
]);

const PLACEHOLDER_PATTERNS = [
  /^change_me/i,
  /^your[_-]/i,
  /your-project\.supabase\.co/i,
  /^replace[_-]?me/i,
  /^example/i
];

export function isPlaceholderEnvValue(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (PLACEHOLDER_EXACT_VALUES.has(lower)) return true;
  return PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(trimmed));
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function resolveRuntimeMode(
  env: NodeJS.ProcessEnv = process.env
): 'production' | 'development' | 'test' {
  const raw = (env.NODE_ENV || '').trim().toLowerCase();
  if (raw === 'production') return 'production';
  if (raw === 'test') return 'test';
  return 'development';
}

export function validateServerEnv(
  env: NodeJS.ProcessEnv = process.env,
  options: ValidateServerEnvOptions = {}
): EnvValidationResult {
  const mode = resolveRuntimeMode(env);
  const issues: EnvValidationIssue[] = [];

  const supabaseUrl = (env.SUPABASE_URL || '').trim();
  if (!supabaseUrl) {
    issues.push({
      key: 'SUPABASE_URL',
      reason: 'missing',
      message: 'SUPABASE_URL is missing.'
    });
  } else if (isPlaceholderEnvValue(supabaseUrl)) {
    issues.push({
      key: 'SUPABASE_URL',
      reason: 'placeholder',
      message: 'SUPABASE_URL still contains a placeholder value.'
    });
  } else if (!isValidHttpUrl(supabaseUrl)) {
    issues.push({
      key: 'SUPABASE_URL',
      reason: 'invalid',
      message: 'SUPABASE_URL must be a valid http(s) URL.'
    });
  }

  const publishableKey = (env.SUPABASE_PUBLISHABLE_KEY || '').trim();
  const anonKey = (env.SUPABASE_ANON_KEY || '').trim();
  const effectiveSupabaseKey = publishableKey || anonKey;
  if (!effectiveSupabaseKey) {
    issues.push({
      key: 'SUPABASE_PUBLISHABLE_KEY',
      reason: 'missing',
      message: 'SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY) is missing.'
    });
  } else if (isPlaceholderEnvValue(effectiveSupabaseKey)) {
    issues.push({
      key: publishableKey ? 'SUPABASE_PUBLISHABLE_KEY' : 'SUPABASE_ANON_KEY',
      reason: 'placeholder',
      message: 'SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY) still contains a placeholder value.'
    });
  }

  const matchTokenSecret = (env.MATCH_TOKEN_SECRET || '').trim();
  if (!matchTokenSecret) {
    issues.push({
      key: 'MATCH_TOKEN_SECRET',
      reason: 'missing',
      message: 'MATCH_TOKEN_SECRET is missing.'
    });
  } else if (isPlaceholderEnvValue(matchTokenSecret)) {
    issues.push({
      key: 'MATCH_TOKEN_SECRET',
      reason: 'placeholder',
      message: 'MATCH_TOKEN_SECRET still contains a placeholder value.'
    });
  }

  const result: EnvValidationResult = {
    ok: issues.length === 0,
    mode,
    issues
  };

  if (issues.length === 0) {
    return result;
  }

  const summaryList = issues.map((issue) => `- ${issue.message}`).join('\n');

  if (mode === 'production') {
    const errorMessage =
      `[LegacyX-GO Server] Invalid production environment configuration:\n${summaryList}\n` +
      'Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY), and MATCH_TOKEN_SECRET to real production values before starting the server.';
    if (options.throwOnProductionError !== false) {
      throw new Error(errorMessage);
    }
    return result;
  }

  if (mode === 'development') {
    const logger = options.logger ?? console;
    logger.warn(
      `[LegacyX-GO Server] Incomplete development environment configuration:\n${summaryList}\n` +
        'Copy .env.example to .env and configure your local Supabase and secret values. Auth/ranked features require valid Supabase credentials.'
    );
  }

  return result;
}
