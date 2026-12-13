-- ============================================================================
-- Phase 2B: Diseño de Cancha (Pitch Cosmetics)
-- Agrega equipped_pitch_id a profiles, amplía cosmetic_catalog con category='pitch',
-- siembra Cyber-Pitch Clásico + 7 canchas elaboradas, y actualiza equip_cosmetic().
-- ============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS equipped_pitch_id TEXT NOT NULL DEFAULT 'pitch_cyber_default';

-- Preservar protección de columnas privilegiadas incluyendo equipped_pitch_id
CREATE OR REPLACE FUNCTION public.protect_profile_privileged_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND COALESCE(current_setting('app.bypass_profile_guard', true), '') <> 'on' THEN
    NEW.role := OLD.role;
    NEW.is_verified := OLD.is_verified;
    NEW.verification_code := OLD.verification_code;
    NEW.code_expires_at := OLD.code_expires_at;
    NEW.username := OLD.username;
    NEW.email := OLD.email;
    NEW.xp := OLD.xp;
    NEW.level := OLD.level;
    NEW.prestige := OLD.prestige;
    NEW.coins := OLD.coins;
    NEW.avatar_url := OLD.avatar_url;
    NEW.avatar_preset_id := OLD.avatar_preset_id;
    NEW.avatar_updated_at := OLD.avatar_updated_at;
    NEW.equipped_frame_id := OLD.equipped_frame_id;
    NEW.equipped_tag_id := OLD.equipped_tag_id;
    NEW.equipped_turbo_id := OLD.equipped_turbo_id;
    NEW.equipped_magnus_id := OLD.equipped_magnus_id;
    NEW.equipped_explosion_id := OLD.equipped_explosion_id;
    NEW.equipped_ball_id := OLD.equipped_ball_id;
    NEW.equipped_pitch_id := OLD.equipped_pitch_id;
  END IF;
  RETURN NEW;
END;
$function$;

-- Ampliar CHECK constraint de category en cosmetic_catalog para incluir 'pitch'
DO $$
DECLARE
  v_con_name TEXT;
BEGIN
  FOR v_con_name IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'cosmetic_catalog'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%category%'
  LOOP
    EXECUTE format('ALTER TABLE public.cosmetic_catalog DROP CONSTRAINT IF EXISTS %I', v_con_name);
  END LOOP;
END $$;

ALTER TABLE public.cosmetic_catalog
  ADD CONSTRAINT cosmetic_catalog_category_check
  CHECK (category IN (
    'avatar_preset',
    'frame',
    'tag',
    'ball',
    'turbo',
    'magnus',
    'goal_explosion',
    'pitch'
  ));

-- Semilla de las 8 canchas (Base Cyber-Pitch gratis + Jardín Botánico gratis + 6 comprables en Tienda)
INSERT INTO public.cosmetic_catalog
  (id, category, name, description, rarity, price_coins, unlock_source, unlock_requirement, metadata, is_active)
VALUES
  (
    'pitch_cyber_default',
    'pitch',
    'Cyber-Pitch Clásico',
    'Superficie táctica nocturna con cuadrícula Cyber-Aero y marcaje holográfico cian.',
    'common',
    0,
    'free',
    NULL,
    '{"pitchId":"pitch_cyber_default"}'::jsonb,
    TRUE
  ),
  (
    'pitch_botanical_garden',
    'pitch',
    'Jardín Botánico',
    'Césped diagonal esmeralda con arbustos en flor en las esquinas, matas silvestres y redes blancas.',
    'rare',
    0,
    'free',
    NULL,
    '{"pitchId":"pitch_botanical_garden"}'::jsonb,
    TRUE
  ),
  (
    'pitch_urban_street',
    'pitch',
    'Cancha Callejera Urbana',
    'Asfalto urbano con alcantarillas metálicas, aceras de concreto, zonas pintadas y esténcil LX.',
    'rare',
    280,
    'shop',
    NULL,
    '{"pitchId":"pitch_urban_street"}'::jsonb,
    TRUE
  ),
  (
    'pitch_world_stadium',
    'pitch',
    'Estadio Mundialista Pro',
    'Césped bicromático de campeonato, pista olímpica, vallas LED, banquillos y reflectores.',
    'rare',
    340,
    'shop',
    NULL,
    '{"pitchId":"pitch_world_stadium"}'::jsonb,
    TRUE
  ),
  (
    'pitch_arctic_ice',
    'pitch',
    'Palacio de Hielo Ártico',
    'Glaciar pulido con reflejos diagonales, mandala de copo central y cristales hexagonales.',
    'epic',
    440,
    'shop',
    NULL,
    '{"pitchId":"pitch_arctic_ice"}'::jsonb,
    TRUE
  ),
  (
    'pitch_volcanic_magma',
    'pitch',
    'Arena Volcánica Magma',
    'Caldera de basalto oscuro con pozos de magma en esquinas, fisuras ardientes y trazos incandescentes.',
    'epic',
    480,
    'shop',
    NULL,
    '{"pitchId":"pitch_volcanic_magma"}'::jsonb,
    TRUE
  ),
  (
    'pitch_imperial_gold',
    'pitch',
    'Coliseo Dorado Imperial',
    'Mármol esmeralda-obsidiana con filigrana Art Déco áurea, corona de laurel y joyas en esquina.',
    'legendary',
    640,
    'shop',
    NULL,
    '{"pitchId":"pitch_imperial_gold"}'::jsonb,
    TRUE
  ),
  (
    'pitch_cosmic_galaxy',
    'pitch',
    'Galaxia Nebulosa Espacial',
    'Cancha astral suspendida en el vacío con nebulosas vibrantes, estrellas, constelaciones y planetas.',
    'legendary',
    720,
    'shop',
    NULL,
    '{"pitchId":"pitch_cosmic_galaxy"}'::jsonb,
    TRUE
  )
ON CONFLICT (id) DO UPDATE
SET
  category = EXCLUDED.category,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  rarity = EXCLUDED.rarity,
  price_coins = EXCLUDED.price_coins,
  unlock_source = EXCLUDED.unlock_source,
  unlock_requirement = EXCLUDED.unlock_requirement,
  metadata = EXCLUDED.metadata,
  is_active = EXCLUDED.is_active;

-- Actualizar equip_cosmetic para soportar category = 'pitch'
CREATE OR REPLACE FUNCTION public.equip_cosmetic(p_cosmetic_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_prof RECORD;
  v_item RECORD;
  v_owned BOOLEAN;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Debes iniciar sesión.');
  END IF;

  SELECT id, is_verified, username INTO v_prof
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
