-- ============================================================================
-- LEGACYX-GO — LFG QUICK-CHAT ALLOWLIST & LOWERED CLUB CREATION THRESHOLD
-- 1. Updates public.post_global_chat_message (superseding
--    20261215190000_phase3_seasons_channels_hardening.sql) so verified Level 1
--    and Level 2 accounts can publish allowlisted preset LFG messages while
--    free-text Global Chat remains gated at Level 3.
-- 2. Updates public.create_club (superseding
--    20261210180000_phase2_economy_social_clubs_chat.sql) to require Level 3
--    and 250 Legacy Credits.
-- ============================================================================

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
  v_is_lfg_preset BOOLEAN := FALSE;
  v_msg_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'No autenticado.',
      'error_code', 'UNAUTHORIZED'
    );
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
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Mensaje vacío.',
      'error_code', 'CHAT_INVALID_MESSAGE'
    );
  END IF;

  SELECT id, username, role, is_verified, level, prestige, avatar_url, avatar_preset_id, equipped_frame_id, equipped_tag_id
  INTO v_prof
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT FOUND OR NOT COALESCE(v_prof.is_verified, FALSE) OR v_prof.username ILIKE 'inv_%' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Solo cuentas verificadas pueden escribir en Chat Global.',
      'error_code', 'CHAT_GUEST_READ_ONLY'
    );
  END IF;

  v_is_lfg_preset := LOWER(v_clean) IN (
    'busco 2v2 casual',
    'busco 3v3 ranked',
    'sala abierta'
  );

  IF v_prof.role NOT IN ('superadmin'::public.user_role, 'representante'::public.user_role)
     AND COALESCE(v_prof.prestige, 0) = 0
     AND COALESCE(v_prof.level, 1) < 3
     AND NOT v_is_lfg_preset THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Alcanza Nivel 3 para escribir en el Chat Global.',
      'error_code', 'CHAT_LEVEL_REQUIRED',
      'error_params', jsonb_build_object('minLevel', 3)
    );
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_mutes um
    WHERE um.user_id = v_uid AND um.expires_at > NOW()
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Estás silenciado temporalmente en el Chat Global.',
      'error_code', 'CHAT_MUTED'
    );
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

CREATE OR REPLACE FUNCTION public.create_club(
  p_name TEXT,
  p_acronym TEXT,
  p_crest_id TEXT DEFAULT 'crest_cyber',
  p_primary_color TEXT DEFAULT '#00e5ff',
  p_secondary_color TEXT DEFAULT '#0f172a',
  p_accent_color TEXT DEFAULT '#ffd700',
  p_description TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_clean_name VARCHAR(24) := LEFT(TRIM(COALESCE(p_name, '')), 24);
  v_clean_acronym VARCHAR(4) := UPPER(LEFT(REGEXP_REPLACE(TRIM(COALESCE(p_acronym, '')), '[^A-Za-z0-9]', '', 'g'), 4));
  v_prof RECORD;
  v_club_id UUID;
  v_cost CONSTANT INTEGER := 250;
  v_new_balance INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Debes iniciar sesión para crear un Club.');
  END IF;

  IF length(v_clean_name) < 3 OR length(v_clean_acronym) < 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Nombre (3-24) y Acrónimo (2-4 caracteres) obligatorios.');
  END IF;

  SELECT id, username, is_verified, level, prestige, coins
  INTO v_prof
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND OR NOT COALESCE(v_prof.is_verified, FALSE) OR v_prof.username ILIKE 'inv_%' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cuenta oficial verificada requerida.');
  END IF;

  IF COALESCE(v_prof.prestige, 0) = 0 AND COALESCE(v_prof.level, 1) < 3 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Necesitas Nivel 3 para fundar un Club.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.club_members WHERE user_id = v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ya perteneces a un Club.');
  END IF;

  IF COALESCE(v_prof.coins, 0) < v_cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'Requiere 250 Créditos Legacy para fundar un Club.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.clubs
    WHERE LOWER(name) = LOWER(v_clean_name) OR UPPER(acronym) = UPPER(v_clean_acronym)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'El nombre o acrónimo de club ya está en uso.');
  END IF;

  v_new_balance := v_prof.coins - v_cost;
  PERFORM set_config('app.bypass_profile_guard', 'on', true);
  UPDATE public.profiles SET coins = v_new_balance WHERE id = v_uid;

  INSERT INTO public.clubs (
    name, acronym, crest_id, primary_color, secondary_color, accent_color, description, president_id,
    kit_home, kit_away
  )
  VALUES (
    v_clean_name, v_clean_acronym, COALESCE(NULLIF(TRIM(p_crest_id), ''), 'crest_cyber'),
    COALESCE(NULLIF(TRIM(p_primary_color), ''), '#00e5ff'),
    COALESCE(NULLIF(TRIM(p_secondary_color), ''), '#0f172a'),
    COALESCE(NULLIF(TRIM(p_accent_color), ''), '#ffd700'),
    LEFT(TRIM(COALESCE(p_description, '')), 240),
    v_uid,
    jsonb_build_object('pattern', 'solid', 'primaryColor', COALESCE(NULLIF(TRIM(p_primary_color), ''), '#00e5ff'), 'secondaryColor', COALESCE(NULLIF(TRIM(p_secondary_color), ''), '#0f172a'), 'tertiaryColor', '#ffffff', 'hasOutline', true),
    jsonb_build_object('pattern', 'solid', 'primaryColor', COALESCE(NULLIF(TRIM(p_accent_color), ''), '#ffd700'), 'secondaryColor', COALESCE(NULLIF(TRIM(p_secondary_color), ''), '#0f172a'), 'tertiaryColor', '#ffffff', 'hasOutline', true)
  )
  RETURNING id INTO v_club_id;

  INSERT INTO public.club_members (club_id, user_id, role)
  VALUES (v_club_id, v_uid, 'president');

  INSERT INTO public.wallet_transactions (user_id, amount, balance_after, reason, reference_id)
  VALUES (v_uid, -v_cost, v_new_balance, 'create_club', v_club_id::TEXT);

  RETURN jsonb_build_object('success', true, 'club_id', v_club_id, 'coins', v_new_balance);
END;
$function$;

REVOKE ALL ON FUNCTION public.post_global_chat_message(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_global_chat_message(text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.create_club(text, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_club(text, text, text, text, text, text, text) TO authenticated;
