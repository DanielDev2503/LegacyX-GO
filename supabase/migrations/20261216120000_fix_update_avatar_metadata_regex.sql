-- Phase 5 Hotfix: Fix double-escaped regex in update_avatar_metadata()
-- Standard conforming strings in PostgreSQL treated '\\.' as literal backslash + dot,
-- rejecting valid Supabase Storage WebP URLs on upload.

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

  IF v_clean_url !~* ('^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/avatars/' || v_uid::TEXT || '/[^?#]+\.webp(\?.*)?$') THEN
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
