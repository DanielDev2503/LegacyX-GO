-- ============================================================================
-- LEGACYX-GO — TYPED ERROR CODES FOR SUPABASE RPC RESPONSES
-- Preserves existing Spanish `error` strings for backwards compatibility while
-- attaching machine-readable `error_code` (and `error_params` when applicable)
-- so clients can localize RPC failures in ES/EN/PT.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.equip_cosmetic(p_cosmetic_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_prof RECORD;
  v_item RECORD;
  v_owned BOOLEAN := FALSE;
  v_req_level INT := 0;
  v_req_prestige INT := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Debes iniciar sesión.',
      'error_code', 'UNAUTHORIZED'
    );
  END IF;

  SELECT id, is_verified, username, level, prestige INTO v_prof
  FROM public.profiles WHERE id = v_uid FOR UPDATE;

  IF NOT FOUND OR NOT COALESCE(v_prof.is_verified, FALSE) OR v_prof.username ILIKE 'inv_%' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Cuenta verificada requerida.',
      'error_code', 'AUTH_ACCOUNT_NOT_VERIFIED'
    );
  END IF;

  PERFORM set_config('app.bypass_profile_guard', 'on', true);

  IF p_cosmetic_id = 'tag_none' THEN
    UPDATE public.profiles SET equipped_tag_id = NULL WHERE id = v_uid;
    RETURN jsonb_build_object('success', true, 'category', 'tag', 'cosmetic_id', NULL);
  END IF;

  SELECT * INTO v_item
  FROM public.cosmetic_catalog
  WHERE id = p_cosmetic_id AND is_active = TRUE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Cosmético no encontrado o inactivo.',
      'error_code', 'COSMETIC_NOT_FOUND'
    );
  END IF;

  IF v_item.unlock_source = 'free' THEN
    v_owned := TRUE;
  ELSE
    SELECT EXISTS (
      SELECT 1 FROM public.user_inventory
      WHERE user_id = v_uid AND cosmetic_id = p_cosmetic_id
    ) INTO v_owned;
  END IF;

  IF NOT v_owned AND v_item.unlock_source IN ('level', 'achievement') THEN
    PERFORM public.evaluate_unlocks_for_user(v_uid);
    SELECT EXISTS (
      SELECT 1 FROM public.user_inventory
      WHERE user_id = v_uid AND cosmetic_id = p_cosmetic_id
    ) INTO v_owned;

    IF NOT v_owned AND v_item.unlock_source = 'level' THEN
      v_req_level := COALESCE((v_item.unlock_requirement->>'level')::INT, 9999);
      v_req_prestige := COALESCE((v_item.unlock_requirement->>'prestige')::INT, 0);
      IF ((v_item.unlock_requirement->>'level') IS NOT NULL OR (v_item.unlock_requirement->>'prestige') IS NOT NULL)
         AND ((v_item.unlock_requirement->>'level') IS NULL OR COALESCE(v_prof.prestige, 0) > 0 OR COALESCE(v_prof.level, 1) >= v_req_level)
         AND ((v_item.unlock_requirement->>'prestige') IS NULL OR COALESCE(v_prof.prestige, 0) >= v_req_prestige) THEN
        INSERT INTO public.user_inventory (user_id, cosmetic_id, source)
        VALUES (v_uid, p_cosmetic_id, 'level')
        ON CONFLICT DO NOTHING;
        v_owned := TRUE;
      END IF;
    END IF;
  END IF;

  IF NOT v_owned THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'No has desbloqueado ni comprado este cosmético.',
      'error_code', 'COSMETIC_NOT_OWNED'
    );
  END IF;

  IF v_item.category = 'avatar_preset' THEN
    UPDATE public.profiles SET avatar_preset_id = v_item.id, avatar_url = NULL WHERE id = v_uid;
  ELSIF v_item.category = 'frame' THEN
    UPDATE public.profiles SET equipped_frame_id = v_item.id WHERE id = v_uid;
  ELSIF v_item.category = 'tag' THEN
    UPDATE public.profiles SET equipped_tag_id = v_item.id WHERE id = v_uid;
  ELSIF v_item.category = 'turbo' THEN
    UPDATE public.profiles SET equipped_turbo_id = v_item.id WHERE id = v_uid;
  ELSIF v_item.category = 'magnus' THEN
    UPDATE public.profiles SET equipped_magnus_id = v_item.id WHERE id = v_uid;
  ELSIF v_item.category = 'goal_explosion' THEN
    UPDATE public.profiles SET equipped_explosion_id = v_item.id WHERE id = v_uid;
  ELSIF v_item.category = 'ball' THEN
    UPDATE public.profiles SET equipped_ball_id = COALESCE(v_item.metadata->>'skin', v_item.id) WHERE id = v_uid;
  ELSIF v_item.category = 'pitch' THEN
    UPDATE public.profiles SET equipped_pitch_id = v_item.id WHERE id = v_uid;
  END IF;

  RETURN jsonb_build_object('success', true, 'category', v_item.category, 'cosmetic_id', v_item.id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.claim_rewarded_ad_coins()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_prof RECORD;
  v_daily_limit CONSTANT INTEGER := 5;
  v_reward_amount CONSTANT INTEGER := 50;
  v_cooldown_seconds CONSTANT INTEGER := 120;
  v_used_today INTEGER := 0;
  v_last_claimed_at TIMESTAMPTZ;
  v_cooldown_left INTEGER := 0;
  v_new_coins INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Debes iniciar sesión para reclamar monedas por anuncio.',
      'error_code', 'UNAUTHORIZED'
    );
  END IF;

  SELECT id, coins, is_verified, username
  INTO v_prof
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND OR NOT COALESCE(v_prof.is_verified, FALSE) OR v_prof.username ILIKE 'inv_%' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Solo cuentas verificadas pueden reclamar monedas por anuncio.',
      'error_code', 'AUTH_ACCOUNT_NOT_VERIFIED'
    );
  END IF;

  SELECT COUNT(*)::INTEGER, MAX(claimed_at)
  INTO v_used_today, v_last_claimed_at
  FROM public.ad_reward_claims
  WHERE user_id = v_uid
    AND claimed_at > NOW() - INTERVAL '24 hours';

  IF v_used_today >= v_daily_limit THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Has alcanzado el límite diario de 5 anuncios recompensados.',
      'error_code', 'AD_DAILY_LIMIT_REACHED',
      'used_today', v_used_today,
      'daily_limit', v_daily_limit,
      'remaining_today', 0,
      'reward_amount', v_reward_amount,
      'cooldown_seconds_left', 0,
      'coins', v_prof.coins
    );
  END IF;

  IF v_last_claimed_at IS NOT NULL THEN
    v_cooldown_left := GREATEST(
      0,
      CEIL(v_cooldown_seconds - EXTRACT(EPOCH FROM (NOW() - v_last_claimed_at)))::INTEGER
    );
    IF v_cooldown_left > 0 THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', format('Debes esperar %s segundos antes del próximo anuncio.', v_cooldown_left),
        'error_code', 'AD_COOLDOWN_ACTIVE',
        'error_params', jsonb_build_object('seconds', v_cooldown_left),
        'used_today', v_used_today,
        'daily_limit', v_daily_limit,
        'remaining_today', GREATEST(0, v_daily_limit - v_used_today),
        'reward_amount', v_reward_amount,
        'cooldown_seconds_left', v_cooldown_left,
        'coins', v_prof.coins
      );
    END IF;
  END IF;

  INSERT INTO public.ad_reward_claims (user_id, reward_amount)
  VALUES (v_uid, v_reward_amount);

  PERFORM set_config('app.bypass_profile_guard', 'on', true);

  UPDATE public.profiles
  SET coins = coins + v_reward_amount
  WHERE id = v_uid
  RETURNING coins INTO v_new_coins;

  v_used_today := v_used_today + 1;

  RETURN jsonb_build_object(
    'success', true,
    'reward_amount', v_reward_amount,
    'coins', v_new_coins,
    'used_today', v_used_today,
    'daily_limit', v_daily_limit,
    'remaining_today', GREATEST(0, v_daily_limit - v_used_today),
    'cooldown_seconds_left', v_cooldown_seconds
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.save_user_kits(p_local_kit JSONB, p_visitor_kit JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_prof RECORD;
  v_local JSONB;
  v_visitor JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Debes iniciar sesión para guardar tus equipaciones.',
      'error_code', 'UNAUTHORIZED'
    );
  END IF;

  SELECT id, username, is_verified, local_kit, visitor_kit
  INTO v_prof
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT FOUND OR NOT COALESCE(v_prof.is_verified, FALSE) OR v_prof.username ILIKE 'inv_%' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Solo cuentas verificadas pueden guardar equipaciones en la nube.',
      'error_code', 'AUTH_ACCOUNT_NOT_VERIFIED'
    );
  END IF;

  v_local := COALESCE(
    public._sanitize_kit_json(p_local_kit, 'RED', 'RED', '#e74c3c'),
    v_prof.local_kit
  );
  v_visitor := COALESCE(
    public._sanitize_kit_json(p_visitor_kit, 'BLUE', 'BLUE', '#00e5ff'),
    v_prof.visitor_kit
  );

  UPDATE public.profiles
  SET
    local_kit = v_local,
    visitor_kit = v_visitor
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'success', true,
    'local_kit', v_local,
    'visitor_kit', v_visitor
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_verification_code(p_email text, p_new_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
DECLARE
  v_profile public.profiles%ROWTYPE;
BEGIN
  IF p_new_code IS NULL OR p_new_code !~ '^[0-9]{6}$' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Formato de código inválido.',
      'error_code', 'AUTH_OTP_INVALID'
    );
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE LOWER(email) = LOWER(TRIM(p_email))
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Cuenta no encontrada.',
      'error_code', 'NOT_FOUND'
    );
  END IF;

  IF v_profile.is_verified THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Esta cuenta ya está verificada.',
      'error_code', 'AUTH_ALREADY_VERIFIED'
    );
  END IF;

  PERFORM set_config('app.bypass_profile_guard', 'on', true);

  UPDATE public.profiles
  SET
    verification_code = p_new_code,
    code_expires_at = NOW() + INTERVAL '15 minutes'
  WHERE id = v_profile.id;

  UPDATE auth.users
  SET raw_user_meta_data = jsonb_set(
    COALESCE(raw_user_meta_data, '{}'::jsonb),
    '{verification_code}',
    to_jsonb(p_new_code)
  )
  WHERE id = v_profile.id;

  RETURN jsonb_build_object('success', true, 'expires_in_minutes', 15);
END;
$function$;

CREATE OR REPLACE FUNCTION public.verify_account_code(p_email text, p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_profile public.profiles%ROWTYPE;
BEGIN
  IF p_code IS NULL OR p_code !~ '^[0-9]{6}$' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Código inválido. Debe contener 6 dígitos numéricos.',
      'error_code', 'AUTH_OTP_INVALID'
    );
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE LOWER(email) = LOWER(TRIM(p_email))
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'No se encontró una cuenta asociada a este correo.',
      'error_code', 'NOT_FOUND'
    );
  END IF;

  IF v_profile.is_verified THEN
    INSERT INTO public.player_rankings (player_id, elo)
    VALUES (v_profile.id, 1000)
    ON CONFLICT (player_id) DO NOTHING;

    RETURN jsonb_build_object(
      'success', true,
      'already_verified', true,
      'user_id', v_profile.id,
      'username', v_profile.username,
      'display_name', v_profile.display_name,
      'role', v_profile.role
    );
  END IF;

  IF v_profile.verification_code IS NULL OR v_profile.verification_code <> p_code THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'El código de verificación es incorrecto.',
      'error_code', 'AUTH_OTP_INVALID'
    );
  END IF;

  IF v_profile.code_expires_at IS NULL OR v_profile.code_expires_at < NOW() THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'El código de verificación ha expirado (15 min). Solicita uno nuevo.',
      'error_code', 'AUTH_OTP_EXPIRED'
    );
  END IF;

  PERFORM set_config('app.bypass_profile_guard', 'on', true);

  UPDATE public.profiles
  SET
    is_verified = TRUE,
    verification_code = NULL,
    code_expires_at = NULL
  WHERE id = v_profile.id;

  UPDATE auth.users
  SET email_confirmed_at = COALESCE(email_confirmed_at, NOW())
  WHERE id = v_profile.id;

  INSERT INTO public.player_rankings (player_id, elo)
  VALUES (v_profile.id, 1000)
  ON CONFLICT (player_id) DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'user_id', v_profile.id,
    'username', v_profile.username,
    'display_name', v_profile.display_name,
    'role', v_profile.role
  );
END;
$function$;
