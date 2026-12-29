-- Restrict public.profiles SELECT RLS to authenticated self-reads, hide OTP columns,
-- and preserve public leaderboard / rank summary / auth-helper RPCs via SECURITY DEFINER.

-- 1. Replace ALL permissive SELECT policies on public.profiles
DROP POLICY IF EXISTS "Perfiles públicos legibles por todos" ON public.profiles;
DROP POLICY IF EXISTS "Perfiles públicos visibles para todos" ON public.profiles;
DROP POLICY IF EXISTS "Usuarios pueden leer su propio perfil" ON public.profiles;

CREATE POLICY "Usuarios pueden leer su propio perfil"
  ON public.profiles FOR SELECT TO authenticated
  USING ((select auth.uid()) = id);

-- 2. Revoke table-level SELECT and OTP column reads from PUBLIC, anon, and authenticated.
--    Grant column-level SELECT only on non-OTP columns to authenticated.
--    service_role and SECURITY DEFINER RPCs retain full access.
REVOKE SELECT ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
REVOKE SELECT (verification_code, code_expires_at) ON TABLE public.profiles FROM PUBLIC, anon, authenticated;

GRANT SELECT (
  id,
  username,
  display_name,
  email,
  role,
  is_verified,
  name_changed,
  created_at,
  avatar_url,
  avatar_preset_id,
  avatar_updated_at,
  xp,
  level,
  prestige,
  coins,
  equipped_frame_id,
  equipped_tag_id,
  equipped_turbo_id,
  equipped_magnus_id,
  equipped_explosion_id,
  equipped_ball_id,
  equipped_pitch_id,
  allow_dm_from,
  local_kit,
  visitor_kit
) ON TABLE public.profiles TO authenticated;

-- 3. Preserve public leaderboards & rank summary RPCs with SECURITY DEFINER
--    matching exact production return signatures, without exposing email or OTP fields,
--    and escaping literal '_' in the 'inv\_%' placeholder filter.
CREATE OR REPLACE FUNCTION public.get_leaderboard(category TEXT, limit_count INT DEFAULT 50)
RETURNS TABLE (
  "position" BIGINT,
  player_id UUID,
  username VARCHAR(15),
  metric_value INTEGER,
  elo INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  RETURN QUERY
  SELECT
    ROW_NUMBER() OVER (
      ORDER BY
        CASE
          WHEN category = 'goals' THEN pr.goals
          WHEN category = 'assists' THEN pr.assists
          WHEN category = 'saves' THEN pr.saves
          ELSE pr.elo
        END DESC,
        pr.elo DESC,
        p.created_at ASC
    ) AS "position",
    p.id AS player_id,
    p.username,
    CASE
      WHEN category = 'goals' THEN pr.goals
      WHEN category = 'assists' THEN pr.assists
      WHEN category = 'saves' THEN pr.saves
      ELSE pr.elo
    END AS metric_value,
    pr.elo
  FROM public.player_rankings pr
  JOIN public.profiles p ON p.id = pr.player_id
  WHERE p.is_verified = TRUE
    AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
  LIMIT GREATEST(1, LEAST(COALESCE(limit_count, 50), 200));
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_leaderboard_v2(category TEXT, limit_count INT DEFAULT 50)
RETURNS TABLE (
  "position" BIGINT,
  player_id UUID,
  username VARCHAR(15),
  metric_value INTEGER,
  elo INTEGER,
  avatar_url TEXT,
  avatar_preset_id TEXT,
  equipped_frame_id TEXT,
  equipped_tag_id TEXT,
  level INTEGER,
  prestige INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  RETURN QUERY
  SELECT
    ROW_NUMBER() OVER (
      ORDER BY
        CASE
          WHEN category = 'goals' THEN pr.goals
          WHEN category = 'assists' THEN pr.assists
          WHEN category = 'saves' THEN pr.saves
          ELSE pr.elo
        END DESC,
        pr.elo DESC,
        p.created_at ASC
    ) AS "position",
    p.id AS player_id,
    p.username,
    CASE
      WHEN category = 'goals' THEN pr.goals
      WHEN category = 'assists' THEN pr.assists
      WHEN category = 'saves' THEN pr.saves
      ELSE pr.elo
    END AS metric_value,
    pr.elo,
    p.avatar_url,
    p.avatar_preset_id,
    p.equipped_frame_id,
    p.equipped_tag_id,
    p.level,
    p.prestige
  FROM public.player_rankings pr
  JOIN public.profiles p ON p.id = pr.player_id
  WHERE p.is_verified = TRUE
    AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
  LIMIT GREATEST(1, LEAST(COALESCE(limit_count, 50), 200));
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_leaderboard_v3(
  p_category TEXT DEFAULT 'elo',
  p_scope TEXT DEFAULT 'season',
  p_season_id TEXT DEFAULT NULL,
  p_limit INT DEFAULT 50
)
RETURNS TABLE (
  "position" BIGINT,
  player_id UUID,
  username VARCHAR(15),
  metric_value INTEGER,
  elo INTEGER,
  avatar_url TEXT,
  avatar_preset_id TEXT,
  equipped_frame_id TEXT,
  equipped_tag_id TEXT,
  level INTEGER,
  prestige INTEGER,
  season_id TEXT,
  season_name TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_scope TEXT := LOWER(TRIM(COALESCE(p_scope, 'season')));
  v_season_id TEXT := NULLIF(TRIM(COALESCE(p_season_id, '')), '');
  v_season_name TEXT := 'ALL-TIME';
BEGIN
  IF v_scope <> 'all_time' THEN
    IF v_season_id IS NULL THEN
      SELECT s.id, s.name INTO v_season_id, v_season_name
      FROM public.seasons s
      WHERE s.is_active = TRUE
      ORDER BY s.started_at DESC
      LIMIT 1;
    ELSE
      SELECT s.id, s.name INTO v_season_id, v_season_name
      FROM public.seasons s
      WHERE s.id = v_season_id OR s.code = v_season_id
      LIMIT 1;
    END IF;

    IF v_season_id IS NULL THEN
      v_season_id := 'preseason';
      v_season_name := 'PRE-TEMPORADA';
    END IF;

    RETURN QUERY
    SELECT
      ROW_NUMBER() OVER (
        ORDER BY
          CASE
            WHEN p_category = 'goals' THEN psr.goals
            WHEN p_category = 'assists' THEN psr.assists
            WHEN p_category = 'saves' THEN psr.saves
            ELSE psr.elo
          END DESC,
          psr.elo DESC,
          p.created_at ASC
      ) AS "position",
      p.id AS player_id,
      p.username,
      CASE
        WHEN p_category = 'goals' THEN psr.goals
        WHEN p_category = 'assists' THEN psr.assists
        WHEN p_category = 'saves' THEN psr.saves
        ELSE psr.elo
      END AS metric_value,
      psr.elo,
      p.avatar_url,
      p.avatar_preset_id,
      p.equipped_frame_id,
      p.equipped_tag_id,
      p.level,
      p.prestige,
      v_season_id AS season_id,
      v_season_name AS season_name
    FROM public.player_season_rankings psr
    JOIN public.profiles p ON p.id = psr.player_id
    WHERE psr.season_id = v_season_id
      AND p.is_verified = TRUE
      AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
    LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 200));
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    ROW_NUMBER() OVER (
      ORDER BY
        CASE
          WHEN p_category = 'goals' THEN pr.goals
          WHEN p_category = 'assists' THEN pr.assists
          WHEN p_category = 'saves' THEN pr.saves
          ELSE pr.elo
        END DESC,
        pr.elo DESC,
        p.created_at ASC
    ) AS "position",
    p.id AS player_id,
    p.username,
    CASE
      WHEN p_category = 'goals' THEN pr.goals
      WHEN p_category = 'assists' THEN pr.assists
      WHEN p_category = 'saves' THEN pr.saves
      ELSE pr.elo
    END AS metric_value,
    pr.elo,
    p.avatar_url,
    p.avatar_preset_id,
    p.equipped_frame_id,
    p.equipped_tag_id,
    p.level,
    p.prestige,
    'all_time'::TEXT AS season_id,
    'ALL-TIME'::TEXT AS season_name
  FROM public.player_rankings pr
  JOIN public.profiles p ON p.id = pr.player_id
  WHERE p.is_verified = TRUE
    AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 200));
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_leaderboard_paged(
  sort_by TEXT DEFAULT 'elo',
  row_limit INT DEFAULT 50,
  row_offset INT DEFAULT 0
)
RETURNS TABLE (
  player_id UUID,
  username VARCHAR(15),
  display_name VARCHAR(25),
  role user_role,
  elo INTEGER,
  matches_played INTEGER,
  wins INTEGER,
  losses INTEGER,
  draws INTEGER,
  goals INTEGER,
  assists INTEGER,
  saves INTEGER,
  mvp_count INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  RETURN QUERY
  SELECT
    p.id AS player_id,
    p.username,
    p.display_name,
    p.role,
    r.elo,
    r.matches_played,
    r.wins,
    r.losses,
    r.draws,
    r.goals,
    r.assists,
    r.saves,
    r.mvp_count
  FROM public.player_rankings r
  JOIN public.profiles p ON p.id = r.player_id
  WHERE p.is_verified = TRUE
    AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
  ORDER BY
    CASE WHEN sort_by = 'goals' THEN r.goals END DESC NULLS LAST,
    CASE WHEN sort_by = 'assists' THEN r.assists END DESC NULLS LAST,
    CASE WHEN sort_by = 'saves' THEN r.saves END DESC NULLS LAST,
    CASE WHEN sort_by = 'wins' THEN r.wins END DESC NULLS LAST,
    r.elo DESC
  LIMIT GREATEST(1, LEAST(COALESCE(row_limit, 50), 200))
  OFFSET GREATEST(0, COALESCE(row_offset, 0));
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_player_rank_summary(
  target_player_id UUID,
  category TEXT DEFAULT 'elo'
)
RETURNS TABLE (
  "position" BIGINT,
  player_id UUID,
  username VARCHAR(15),
  metric_value INTEGER,
  elo INTEGER,
  matches_played INTEGER,
  wins INTEGER,
  losses INTEGER,
  draws INTEGER,
  goals INTEGER,
  assists INTEGER,
  saves INTEGER,
  mvp_count INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  RETURN QUERY
  WITH ranked AS (
    SELECT
      ROW_NUMBER() OVER (
        ORDER BY
          CASE
            WHEN category = 'goals' THEN pr.goals
            WHEN category = 'assists' THEN pr.assists
            WHEN category = 'saves' THEN pr.saves
            ELSE pr.elo
          END DESC,
          pr.elo DESC,
          p.created_at ASC
      ) AS pos,
      p.id AS pid,
      p.username AS uname,
      CASE
        WHEN category = 'goals' THEN pr.goals
        WHEN category = 'assists' THEN pr.assists
        WHEN category = 'saves' THEN pr.saves
        ELSE pr.elo
      END AS mval,
      pr.elo AS pelo,
      pr.matches_played AS mp,
      pr.wins AS w,
      pr.losses AS l,
      pr.draws AS d,
      pr.goals AS g,
      pr.assists AS a,
      pr.saves AS s,
      pr.mvp_count AS mvp
    FROM public.player_rankings pr
    JOIN public.profiles p ON p.id = pr.player_id
    WHERE p.is_verified = TRUE
      AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
  )
  SELECT
    ranked.pos,
    ranked.pid,
    ranked.uname,
    ranked.mval,
    ranked.pelo,
    ranked.mp,
    ranked.w,
    ranked.l,
    ranked.d,
    ranked.g,
    ranked.a,
    ranked.s,
    ranked.mvp
  FROM ranked
  WHERE ranked.pid = target_player_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_player_rank_summary_v3(
  p_target_player_id UUID,
  p_category TEXT DEFAULT 'elo',
  p_scope TEXT DEFAULT 'season',
  p_season_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  "position" BIGINT,
  player_id UUID,
  username VARCHAR(15),
  metric_value INTEGER,
  elo INTEGER,
  matches_played INTEGER,
  wins INTEGER,
  losses INTEGER,
  draws INTEGER,
  goals INTEGER,
  assists INTEGER,
  saves INTEGER,
  mvp_count INTEGER,
  season_id TEXT,
  season_name TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_scope TEXT := LOWER(TRIM(COALESCE(p_scope, 'season')));
  v_season_id TEXT := NULLIF(TRIM(COALESCE(p_season_id, '')), '');
  v_season_name TEXT := 'ALL-TIME';
BEGIN
  IF v_scope <> 'all_time' THEN
    IF v_season_id IS NULL THEN
      SELECT s.id, s.name INTO v_season_id, v_season_name
      FROM public.seasons s
      WHERE s.is_active = TRUE
      ORDER BY s.started_at DESC
      LIMIT 1;
    ELSE
      SELECT s.id, s.name INTO v_season_id, v_season_name
      FROM public.seasons s
      WHERE s.id = v_season_id OR s.code = v_season_id
      LIMIT 1;
    END IF;

    IF v_season_id IS NULL THEN
      v_season_id := 'preseason';
      v_season_name := 'PRE-TEMPORADA';
    END IF;

    RETURN QUERY
    WITH ranked AS (
      SELECT
        ROW_NUMBER() OVER (
          ORDER BY
            CASE
              WHEN p_category = 'goals' THEN psr.goals
              WHEN p_category = 'assists' THEN psr.assists
              WHEN p_category = 'saves' THEN psr.saves
              ELSE psr.elo
            END DESC,
            psr.elo DESC,
            p.created_at ASC
        ) AS pos,
        p.id AS pid,
        p.username AS uname,
        CASE
          WHEN p_category = 'goals' THEN psr.goals
          WHEN p_category = 'assists' THEN psr.assists
          WHEN p_category = 'saves' THEN psr.saves
          ELSE psr.elo
        END AS mval,
        psr.elo AS pelo,
        psr.matches_played AS mp,
        psr.wins AS w,
        psr.losses AS l,
        psr.draws AS d,
        psr.goals AS g,
        psr.assists AS a,
        psr.saves AS s,
        psr.mvp_count AS mvp
      FROM public.player_season_rankings psr
      JOIN public.profiles p ON p.id = psr.player_id
      WHERE psr.season_id = v_season_id
        AND p.is_verified = TRUE
        AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
    )
    SELECT
      ranked.pos, ranked.pid, ranked.uname, ranked.mval, ranked.pelo,
      ranked.mp, ranked.w, ranked.l, ranked.d, ranked.g, ranked.a, ranked.s, ranked.mvp,
      v_season_id AS season_id,
      v_season_name AS season_name
    FROM ranked
    WHERE ranked.pid = p_target_player_id;
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    r."position",
    r.player_id,
    r.username,
    r.metric_value,
    r.elo,
    r.matches_played,
    r.wins,
    r.losses,
    r.draws,
    r.goals,
    r.assists,
    r.saves,
    r.mvp_count,
    'all_time'::TEXT AS season_id,
    'ALL-TIME'::TEXT AS season_name
  FROM public.get_player_rank_summary(p_target_player_id, p_category) r;
END;
$function$;

-- 4. Upgrade auth-helper RPCs that read public.profiles as anon (required because
--    the server runs without SUPABASE_SERVICE_ROLE_KEY and client fallback calls them).
DO $$
BEGIN
  IF to_regprocedure('public.check_account_availability(text, text)') IS NOT NULL THEN
    ALTER FUNCTION public.check_account_availability(text, text)
      SECURITY DEFINER
      SET search_path = public, pg_temp;
  END IF;

  IF to_regprocedure('public.resolve_login_identifier(text)') IS NOT NULL THEN
    ALTER FUNCTION public.resolve_login_identifier(text)
      SECURITY DEFINER
      SET search_path = public, pg_temp;
  END IF;
END $$;

GRANT EXECUTE ON FUNCTION public.get_leaderboard(text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_leaderboard_v2(text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_leaderboard_v3(text, text, text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_leaderboard_paged(text, integer, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_player_rank_summary(uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_player_rank_summary_v3(uuid, text, text, text) TO anon, authenticated;
DO $$
BEGIN
  IF to_regprocedure('public.check_account_availability(text, text)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.check_account_availability(text, text) TO anon, authenticated;
  END IF;

  IF to_regprocedure('public.resolve_login_identifier(text)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.resolve_login_identifier(text) TO anon, authenticated;
  END IF;
END $$;
