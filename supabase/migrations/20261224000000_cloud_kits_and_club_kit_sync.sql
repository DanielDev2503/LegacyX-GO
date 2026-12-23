-- LegacyX-GO: Cloud-persisted personal team kits (local_kit, visitor_kit)
-- Atomic SECURITY DEFINER RPC save_user_kits with strict sanitization and auth checks.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS local_kit JSONB DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS visitor_kit JSONB DEFAULT NULL;

CREATE OR REPLACE FUNCTION public._sanitize_kit_json(p_raw JSONB, p_fallback_name TEXT, p_fallback_tag TEXT, p_fallback_primary TEXT)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_name TEXT;
  v_tag TEXT;
  v_primary TEXT;
  v_secondary TEXT;
  v_tertiary TEXT;
  v_pattern TEXT;
  v_has_outline BOOLEAN;
  v_outline_color TEXT;
BEGIN
  IF p_raw IS NULL OR jsonb_typeof(p_raw) <> 'object' THEN
    RETURN NULL;
  END IF;

  v_name := LEFT(BTRIM(COALESCE(p_raw->>'name', p_fallback_name)), 25);
  IF v_name = '' THEN
    v_name := p_fallback_name;
  END IF;

  v_tag := UPPER(LEFT(BTRIM(COALESCE(p_raw->>'tag', p_fallback_tag)), 4));
  IF v_tag = '' THEN
    v_tag := p_fallback_tag;
  END IF;

  v_primary := LOWER(BTRIM(COALESCE(p_raw->>'primaryColor', p_fallback_primary)));
  IF v_primary !~ '^#[0-9a-f]{6}$' THEN
    v_primary := p_fallback_primary;
  END IF;

  v_secondary := LOWER(BTRIM(COALESCE(p_raw->>'secondaryColor', '#ffffff')));
  IF v_secondary !~ '^#[0-9a-f]{6}$' THEN
    v_secondary := '#ffffff';
  END IF;

  v_tertiary := LOWER(BTRIM(COALESCE(p_raw->>'tertiaryColor', '#ffffff')));
  IF v_tertiary !~ '^#[0-9a-f]{6}$' THEN
    v_tertiary := '#ffffff';
  END IF;

  v_pattern := LEFT(BTRIM(COALESCE(p_raw->>'pattern', 'solid')), 32);
  IF v_pattern = '' OR v_pattern !~ '^[a-z0-9_-]+$' THEN
    v_pattern := 'solid';
  END IF;

  v_has_outline := COALESCE(
    CASE
      WHEN jsonb_typeof(p_raw->'hasOutline') = 'boolean' THEN (p_raw->>'hasOutline')::BOOLEAN
      WHEN jsonb_typeof(p_raw->'outline') = 'boolean' THEN (p_raw->>'outline')::BOOLEAN
      WHEN LOWER(COALESCE(p_raw->>'outlineColor', 'none')) IN ('#000000', '#000') THEN TRUE
      ELSE FALSE
    END,
    FALSE
  );

  v_outline_color := CASE WHEN v_has_outline THEN '#000000' ELSE 'none' END;

  RETURN jsonb_build_object(
    'name', v_name,
    'tag', v_tag,
    'primaryColor', v_primary,
    'secondaryColor', v_secondary,
    'tertiaryColor', v_tertiary,
    'pattern', v_pattern,
    'hasOutline', v_has_outline,
    'outline', v_has_outline,
    'outlineColor', v_outline_color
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
    RETURN jsonb_build_object('success', false, 'error', 'Debes iniciar sesión para guardar tus equipaciones.');
  END IF;

  SELECT id, username, is_verified, local_kit, visitor_kit
  INTO v_prof
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT FOUND OR NOT COALESCE(v_prof.is_verified, FALSE) OR v_prof.username ILIKE 'inv_%' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo cuentas verificadas pueden guardar equipaciones en la nube.');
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

REVOKE EXECUTE ON FUNCTION public.save_user_kits(JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_user_kits(JSONB, JSONB) TO authenticated;
