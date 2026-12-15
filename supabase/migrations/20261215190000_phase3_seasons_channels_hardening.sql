-- ============================================================================
-- LegacyX-GO Phase 3: Seasons (Pre-Temporada / All-Time) + Global Chat Canales 1/2/3
-- ============================================================================

-- 1. Tabla de Temporadas y Pre-Temporada activa
CREATE TABLE IF NOT EXISTS public.seasons (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

ALTER TABLE public.seasons ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'seasons' AND policyname = 'Temporadas legibles públicamente'
  ) THEN
    CREATE POLICY "Temporadas legibles públicamente"
      ON public.seasons FOR SELECT USING (true);
  END IF;
END $$;

INSERT INTO public.seasons (id, code, name, is_active, started_at, ended_at)
VALUES ('preseason', 'preseason', 'PRE-TEMPORADA', TRUE, NOW(), NULL)
ON CONFLICT (id) DO UPDATE
SET name = COALESCE(NULLIF(public.seasons.name, ''), 'PRE-TEMPORADA');

-- Garantizar que al menos una temporada quede activa
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.seasons WHERE is_active = TRUE) THEN
    UPDATE public.seasons SET is_active = TRUE WHERE id = 'preseason';
  END IF;
END $$;

-- 2. Tabla de Rankings por Temporada
CREATE TABLE IF NOT EXISTS public.player_season_rankings (
  season_id TEXT NOT NULL REFERENCES public.seasons(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  elo INTEGER NOT NULL DEFAULT 1000,
  matches_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  goals INTEGER NOT NULL DEFAULT 0,
  assists INTEGER NOT NULL DEFAULT 0,
  saves INTEGER NOT NULL DEFAULT 0,
  mvp_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (season_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_season_rankings_elo
  ON public.player_season_rankings (season_id, elo DESC);
CREATE INDEX IF NOT EXISTS idx_season_rankings_goals
  ON public.player_season_rankings (season_id, goals DESC);
CREATE INDEX IF NOT EXISTS idx_season_rankings_assists
  ON public.player_season_rankings (season_id, assists DESC);
CREATE INDEX IF NOT EXISTS idx_season_rankings_saves
  ON public.player_season_rankings (season_id, saves DESC);

ALTER TABLE public.player_season_rankings ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'player_season_rankings' AND policyname = 'Rankings de temporada legibles públicamente'
  ) THEN
    CREATE POLICY "Rankings de temporada legibles públicamente"
      ON public.player_season_rankings FOR SELECT USING (true);
  END IF;
END $$;

-- Backfill inicial de Pre-Temporada desde player_rankings
INSERT INTO public.player_season_rankings (
  season_id, player_id, elo, matches_played, wins, losses, draws, goals, assists, saves, mvp_count, updated_at
)
SELECT
  'preseason',
  pr.player_id,
  pr.elo,
  pr.matches_played,
  pr.wins,
  pr.losses,
  pr.draws,
  pr.goals,
  pr.assists,
  pr.saves,
  pr.mvp_count,
  COALESCE(pr.updated_at, NOW())
FROM public.player_rankings pr
ON CONFLICT (season_id, player_id) DO NOTHING;

-- 3. Columna season_id en ranked_matches
ALTER TABLE public.ranked_matches
  ADD COLUMN IF NOT EXISTS season_id TEXT NOT NULL DEFAULT 'preseason';

-- 4. Actualizar report_ranked_match para actualizar All-Time + Temporada activa
CREATE OR REPLACE FUNCTION public.report_ranked_match(
  p_match_token TEXT,
  p_host_id UUID,
  p_stadium_id TEXT,
  p_duration_seconds INTEGER,
  p_red_score INTEGER,
  p_blue_score INTEGER,
  p_winner TEXT,
  p_status TEXT,
  p_player_updates JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller_id UUID;
  v_jwt_role TEXT;
  v_host_role public.user_role;
  v_host_verified BOOLEAN;
  v_match_id UUID;
  v_update JSONB;
  v_is_win BOOLEAN;
  v_is_draw BOOLEAN;
  v_active_season_id TEXT;
BEGIN
  v_jwt_role := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_caller_id := (select auth.uid());

  IF v_jwt_role <> 'service_role' THEN
    IF v_caller_id IS NULL OR v_caller_id <> p_host_id THEN
      RETURN jsonb_build_object('success', false, 'error', 'Solo el Host autorizado puede reportar la partida clasificatoria.');
    END IF;
  END IF;

  SELECT role, is_verified
  INTO v_host_role, v_host_verified
  FROM public.profiles
  WHERE id = p_host_id;

  IF NOT FOUND OR NOT COALESCE(v_host_verified, FALSE)
     OR v_host_role NOT IN ('representante'::public.user_role, 'superadmin'::public.user_role) THEN
    RETURN jsonb_build_object('success', false, 'error', 'El Host no posee permisos de representante o superadmin.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.ranked_matches WHERE match_token = p_match_token) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Token de partida ya procesado.');
  END IF;

  SELECT s.id INTO v_active_season_id
  FROM public.seasons s
  WHERE s.is_active = TRUE
  ORDER BY s.started_at DESC
  LIMIT 1;
  IF v_active_season_id IS NULL THEN
    v_active_season_id := 'preseason';
  END IF;

  INSERT INTO public.ranked_matches (
    match_token, host_id, stadium_id, duration_seconds,
    red_score, blue_score, winner, status, season_id
  ) VALUES (
    p_match_token, p_host_id, p_stadium_id, GREATEST(0, COALESCE(p_duration_seconds, 0)),
    GREATEST(0, COALESCE(p_red_score, 0)), GREATEST(0, COALESCE(p_blue_score, 0)),
    p_winner, COALESCE(p_status, 'COMPLETED'), v_active_season_id
  ) RETURNING id INTO v_match_id;

  IF p_status = 'COMPLETED' AND p_player_updates IS NOT NULL AND jsonb_typeof(p_player_updates) = 'array' THEN
    FOR v_update IN SELECT * FROM jsonb_array_elements(p_player_updates)
    LOOP
      IF (v_update->>'player_id') IS NOT NULL THEN
        v_is_draw := COALESCE((v_update->>'draw')::BOOLEAN, (v_update->>'result') = 'draw', false);
        v_is_win := COALESCE((v_update->>'won')::BOOLEAN, (v_update->>'result') = 'win', false);

        -- All-Time
        INSERT INTO public.player_rankings (player_id, elo)
        SELECT p.id, 1000
        FROM public.profiles p
        WHERE p.id = (v_update->>'player_id')::UUID
          AND p.is_verified = TRUE
        ON CONFLICT (player_id) DO NOTHING;

        UPDATE public.player_rankings pr
        SET
          elo = GREATEST(100, pr.elo + COALESCE((v_update->>'elo_delta')::INT, 0)),
          matches_played = pr.matches_played + 1,
          wins = pr.wins + CASE WHEN v_is_win THEN 1 ELSE 0 END,
          losses = pr.losses + CASE WHEN (NOT v_is_win AND NOT v_is_draw) THEN 1 ELSE 0 END,
          draws = pr.draws + CASE WHEN v_is_draw THEN 1 ELSE 0 END,
          goals = pr.goals + GREATEST(0, COALESCE((v_update->>'goals')::INT, 0)),
          assists = pr.assists + GREATEST(0, COALESCE((v_update->>'assists')::INT, 0)),
          saves = pr.saves + GREATEST(0, COALESCE((v_update->>'saves')::INT, 0)),
          mvp_count = pr.mvp_count + CASE WHEN COALESCE((v_update->>'is_mvp')::BOOLEAN, false) THEN 1 ELSE 0 END,
          updated_at = NOW()
        FROM public.profiles p
        WHERE pr.player_id = p.id
          AND p.id = (v_update->>'player_id')::UUID
          AND p.is_verified = TRUE
          AND p.username NOT ILIKE 'inv_%';

        -- Temporada activa
        INSERT INTO public.player_season_rankings (season_id, player_id, elo)
        SELECT v_active_season_id, p.id, 1000
        FROM public.profiles p
        WHERE p.id = (v_update->>'player_id')::UUID
          AND p.is_verified = TRUE
        ON CONFLICT (season_id, player_id) DO NOTHING;

        UPDATE public.player_season_rankings psr
        SET
          elo = GREATEST(100, psr.elo + COALESCE((v_update->>'elo_delta')::INT, 0)),
          matches_played = psr.matches_played + 1,
          wins = psr.wins + CASE WHEN v_is_win THEN 1 ELSE 0 END,
          losses = psr.losses + CASE WHEN (NOT v_is_win AND NOT v_is_draw) THEN 1 ELSE 0 END,
          draws = psr.draws + CASE WHEN v_is_draw THEN 1 ELSE 0 END,
          goals = psr.goals + GREATEST(0, COALESCE((v_update->>'goals')::INT, 0)),
          assists = psr.assists + GREATEST(0, COALESCE((v_update->>'assists')::INT, 0)),
          saves = psr.saves + GREATEST(0, COALESCE((v_update->>'saves')::INT, 0)),
          mvp_count = psr.mvp_count + CASE WHEN COALESCE((v_update->>'is_mvp')::BOOLEAN, false) THEN 1 ELSE 0 END,
          updated_at = NOW()
        FROM public.profiles p
        WHERE psr.season_id = v_active_season_id
          AND psr.player_id = p.id
          AND p.id = (v_update->>'player_id')::UUID
          AND p.is_verified = TRUE
          AND p.username NOT ILIKE 'inv_%';
      END IF;
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'match_id', v_match_id,
    'season_id', v_active_season_id,
    'status', COALESCE(p_status, 'COMPLETED')
  );
END;
$function$;

-- 5. RPC get_leaderboard_v3 (soporta scope = 'season' | 'all_time' + season metadata)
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
SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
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
      AND p.username NOT ILIKE 'inv_%'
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
    AND p.username NOT ILIKE 'inv_%'
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 200));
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
SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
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
        AND p.username NOT ILIKE 'inv_%'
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

-- 6. Chat Global por Canales (canal_1, canal_2, canal_3) con migración limpia desde LATAM/NA/EU
DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.global_chat_messages'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%region%'
  LOOP
    EXECUTE format('ALTER TABLE public.global_chat_messages DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END $$;

UPDATE public.global_chat_messages
SET region = CASE
  WHEN UPPER(region) = 'NA' THEN 'canal_2'
  WHEN UPPER(region) = 'EU' THEN 'canal_3'
  WHEN LOWER(region) IN ('canal_1', 'canal_2', 'canal_3') THEN LOWER(region)
  ELSE 'canal_1'
END;

ALTER TABLE public.global_chat_messages
  ADD CONSTRAINT global_chat_messages_channel_check
  CHECK (region IN ('canal_1', 'canal_2', 'canal_3', 'LATAM', 'NA', 'EU'));

CREATE OR REPLACE FUNCTION public.post_global_chat_message(
  p_region TEXT,
  p_content TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_prof RECORD;
  v_raw TEXT := LOWER(TRIM(COALESCE(p_region, 'canal_1')));
  v_channel TEXT;
  v_clean TEXT := LEFT(TRIM(REGEXP_REPLACE(COALESCE(p_content, ''), '[\r\n\t]+', ' ', 'g')), 240);
  v_msg_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;

  IF v_raw IN ('canal_1', '1', 'latam') THEN
    v_channel := 'canal_1';
  ELSIF v_raw IN ('canal_2', '2', 'na') THEN
    v_channel := 'canal_2';
  ELSIF v_raw IN ('canal_3', '3', 'eu') THEN
    v_channel := 'canal_3';
  ELSE
    v_channel := 'canal_1';
  END IF;

  IF length(v_clean) < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Mensaje vacío.');
  END IF;

  SELECT id, username, role, is_verified, level, prestige, avatar_url, avatar_preset_id, equipped_frame_id, equipped_tag_id
  INTO v_prof
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT FOUND OR NOT COALESCE(v_prof.is_verified, FALSE) OR v_prof.username ILIKE 'inv_%' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo cuentas verificadas pueden escribir en Chat Global.');
  END IF;

  IF v_prof.role NOT IN ('superadmin'::public.user_role, 'representante'::public.user_role)
     AND COALESCE(v_prof.prestige, 0) = 0
     AND COALESCE(v_prof.level, 1) < 3 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Alcanza Nivel 3 para escribir en el Chat Global.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_mutes um
    WHERE um.user_id = v_uid AND um.expires_at > NOW()
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Estás silenciado temporalmente en el Chat Global.');
  END IF;

  INSERT INTO public.global_chat_messages (
    region,
    sender_id,
    sender_username,
    sender_level,
    sender_frame_id,
    sender_tag_id,
    sender_avatar_url,
    sender_avatar_preset_id,
    content
  )
  VALUES (
    v_channel,
    v_prof.id,
    v_prof.username,
    GREATEST(1, COALESCE(v_prof.level, 1)),
    COALESCE(v_prof.equipped_frame_id, 'frame_default'),
    v_prof.equipped_tag_id,
    v_prof.avatar_url,
    COALESCE(v_prof.avatar_preset_id, 'preset_cyber_01'),
    v_clean
  )
  RETURNING id INTO v_msg_id;

  RETURN jsonb_build_object('success', true, 'id', v_msg_id, 'region', v_channel);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_leaderboard_v3(text, text, text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_player_rank_summary_v3(uuid, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.post_global_chat_message(text, text) TO authenticated;
