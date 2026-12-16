-- ============================================================================
-- LEGACYX-GO — PHASE 4 MIGRATION:
-- 1. Sync equip_cosmetic with evaluate_unlocks_for_user (fix owned frames equip)
-- 2. Backfill earned inventory unlocks for all verified users
-- 3. Remove 24h avatar re-upload lockout (replace with 15s anti-spam cooldown)
-- 4. Grant Yami all active cosmetics + 100,000 Legacy Credits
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
    RETURN jsonb_build_object('success', false, 'error', 'Debes iniciar sesión.');
  END IF;

  SELECT id, is_verified, username, level, prestige INTO v_prof
  FROM public.profiles WHERE id = v_uid FOR UPDATE;

  IF NOT FOUND OR NOT COALESCE(v_prof.is_verified, FALSE) OR v_prof.username ILIKE 'inv_%' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cuenta verificada requerida.');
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
    RETURN jsonb_build_object('success', false, 'error', 'Cosmético no encontrado o inactivo.');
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
    RETURN jsonb_build_object('success', false, 'error', 'No has desbloqueado ni comprado este cosmético.');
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

CREATE OR REPLACE FUNCTION public.update_avatar_metadata(p_avatar_url text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_prof RECORD;
  v_clean_url TEXT := NULLIF(TRIM(COALESCE(p_avatar_url, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Debes iniciar sesión.');
  END IF;

  SELECT id, is_verified, username, level, prestige, avatar_updated_at
  INTO v_prof
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND OR NOT COALESCE(v_prof.is_verified, FALSE) OR v_prof.username ILIKE 'inv_%' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo cuentas verificadas pueden usar foto personalizada.');
  END IF;

  PERFORM set_config('app.bypass_profile_guard', 'on', true);

  IF COALESCE(v_prof.prestige, 0) = 0 AND COALESCE(v_prof.level, 1) < 3 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Alcanza Nivel 3 para subir una foto de perfil personalizada.');
  END IF;

  IF v_prof.avatar_updated_at IS NOT NULL AND v_prof.avatar_updated_at > NOW() - INTERVAL '15 seconds' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Espera unos segundos antes de cambiar tu foto nuevamente.');
  END IF;

  IF v_clean_url IS NULL THEN
    UPDATE public.profiles SET avatar_url = NULL, avatar_updated_at = NOW() WHERE id = v_uid;
    RETURN jsonb_build_object('success', true, 'avatar_url', NULL);
  END IF;

  IF v_clean_url !~* ('^https://[a-z0-9-]+\\.supabase\\.co/storage/v1/object/public/avatars/' || v_uid::TEXT || '/[^?#]+\\.webp(\\?.*)?$') THEN
    RETURN jsonb_build_object('success', false, 'error', 'URL de avatar inválida. Debe ser un WebP en tu carpeta de avatars.');
  END IF;

  UPDATE public.profiles
  SET
    avatar_url = v_clean_url,
    avatar_updated_at = NOW()
  WHERE id = v_uid;

  RETURN jsonb_build_object('success', true, 'avatar_url', v_clean_url, 'avatar_updated_at', NOW());
END;
$function$;

DO $$
DECLARE
  v_rec RECORD;
  v_yami_id UUID := '90726c1b-c001-4f86-bd4e-5682ff9c4216';
  v_prev_coins INT := 0;
BEGIN
  -- 1. Backfill earned level & achievement unlocks for all existing verified accounts
  FOR v_rec IN
    SELECT id FROM public.profiles WHERE COALESCE(is_verified, FALSE) = TRUE AND username NOT ILIKE 'inv_%'
  LOOP
    PERFORM public.evaluate_unlocks_for_user(v_rec.id);
  END LOOP;

  -- 2. Grant "Yami" every active cosmetic & 100,000 Legacy Credits
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = v_yami_id) THEN
    PERFORM set_config('app.bypass_profile_guard', 'on', true);

    INSERT INTO public.user_inventory (user_id, cosmetic_id, source)
    SELECT v_yami_id, cc.id, 'admin_grant'
    FROM public.cosmetic_catalog cc
    WHERE cc.is_active = TRUE
    ON CONFLICT (user_id, cosmetic_id) DO NOTHING;

    SELECT COALESCE(coins, 0) INTO v_prev_coins FROM public.profiles WHERE id = v_yami_id;

    UPDATE public.profiles
    SET coins = 100000
    WHERE id = v_yami_id;

    IF 100000 - v_prev_coins <> 0 THEN
      INSERT INTO public.wallet_transactions (user_id, amount, balance_after, reason, reference_id)
      VALUES (v_yami_id, 100000 - v_prev_coins, 100000, 'admin_grant', 'yami_creator_grant');
    END IF;
  END IF;
END $$;
