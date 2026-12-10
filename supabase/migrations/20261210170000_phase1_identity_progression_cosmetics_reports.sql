-- LegacyX-GO Phase 1 Migration: Identity, PFP Storage, Progression (XP/Level/Prestige),
-- Cosmetic Catalog & Inventory, Daily Missions, Achievements, Reports, Global Chat & Mutes.

-- ============================================================================
-- 1. EXTEND public.profiles WITH IDENTITY, PROGRESSION & COSMETIC LOADOUT
-- ============================================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS avatar_preset_id TEXT NOT NULL DEFAULT 'preset_cyber_01',
  ADD COLUMN IF NOT EXISTS avatar_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS xp INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS level INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS prestige INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS coins INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS equipped_frame_id TEXT NOT NULL DEFAULT 'frame_default',
  ADD COLUMN IF NOT EXISTS equipped_tag_id TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS equipped_turbo_id TEXT NOT NULL DEFAULT 'turbo_classic',
  ADD COLUMN IF NOT EXISTS equipped_magnus_id TEXT NOT NULL DEFAULT 'magnus_cyan',
  ADD COLUMN IF NOT EXISTS equipped_explosion_id TEXT NOT NULL DEFAULT 'explosion_cyber_wave',
  ADD COLUMN IF NOT EXISTS equipped_ball_id TEXT NOT NULL DEFAULT 'classic',
  ADD COLUMN IF NOT EXISTS allow_dm_from TEXT NOT NULL DEFAULT 'friends';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_xp_non_negative') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_xp_non_negative CHECK (xp >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_level_range') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_level_range CHECK (level >= 1 AND level <= 100);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_prestige_non_negative') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_prestige_non_negative CHECK (prestige >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_coins_non_negative') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_coins_non_negative CHECK (coins >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_allow_dm_from_check') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_allow_dm_from_check CHECK (allow_dm_from IN ('all', 'friends', 'none'));
  END IF;
END $$;

-- ============================================================================
-- 2. UPDATE PRIVILEGED COLUMN GUARD TRIGGER ON public.profiles
-- ============================================================================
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
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_protect_profile_privileged_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_privileged_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_privileged_columns();

-- ============================================================================
-- 3. STORAGE BUCKET 'avatars' (PUBLIC READ, OWNER WRITE, WEBP <= 150 KB)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('avatars', 'avatars', true, 153600, ARRAY['image/webp'])
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Avatares legibles públicamente'
  ) THEN
    CREATE POLICY "Avatares legibles públicamente"
      ON storage.objects FOR SELECT
      USING (bucket_id = 'avatars');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Usuarios suben su propio avatar'
  ) THEN
    CREATE POLICY "Usuarios suben su propio avatar"
      ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (select auth.uid())::text);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Usuarios actualizan su propio avatar'
  ) THEN
    CREATE POLICY "Usuarios actualizan su propio avatar"
      ON storage.objects FOR UPDATE TO authenticated
      USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (select auth.uid())::text)
      WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (select auth.uid())::text);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Usuarios borran su propio avatar'
  ) THEN
    CREATE POLICY "Usuarios borran su propio avatar"
      ON storage.objects FOR DELETE TO authenticated
      USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (select auth.uid())::text);
  END IF;
END $$;

-- ============================================================================
-- 4. COSMETIC CATALOG & INVENTORY
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.cosmetic_catalog (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('avatar_preset', 'frame', 'tag', 'ball', 'turbo', 'magnus', 'goal_explosion')),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  rarity TEXT NOT NULL CHECK (rarity IN ('common', 'rare', 'epic', 'legendary', 'event')),
  price_coins INTEGER NOT NULL DEFAULT 0 CHECK (price_coins >= 0),
  unlock_source TEXT NOT NULL CHECK (unlock_source IN ('free', 'shop', 'level', 'achievement', 'event', 'story', 'career')),
  unlock_requirement JSONB,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_inventory (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cosmetic_id TEXT NOT NULL REFERENCES public.cosmetic_catalog(id) ON DELETE CASCADE,
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source TEXT NOT NULL DEFAULT 'free',
  PRIMARY KEY (user_id, cosmetic_id)
);

CREATE INDEX IF NOT EXISTS idx_cosmetic_catalog_category_active ON public.cosmetic_catalog (category, is_active);
CREATE INDEX IF NOT EXISTS idx_user_inventory_user_id ON public.user_inventory (user_id);

ALTER TABLE public.cosmetic_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_inventory ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'cosmetic_catalog' AND policyname = 'Catálogo cosmético activo legible públicamente'
  ) THEN
    CREATE POLICY "Catálogo cosmético activo legible públicamente"
      ON public.cosmetic_catalog FOR SELECT
      USING (is_active = TRUE);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_inventory' AND policyname = 'Usuarios leen su propio inventario'
  ) THEN
    CREATE POLICY "Usuarios leen su propio inventario"
      ON public.user_inventory FOR SELECT TO authenticated
      USING ((select auth.uid()) = user_id);
  END IF;
END $$;

-- ============================================================================
-- 5. PROGRESSION, DAILY MISSIONS, CAPS, ACHIEVEMENTS, REPORTS & GLOBAL CHAT
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.daily_missions (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  metric TEXT NOT NULL CHECK (metric IN ('matches', 'wins', 'goals', 'assists', 'saves', 'ranked_matches')),
  target_value INTEGER NOT NULL CHECK (target_value > 0),
  reward_xp INTEGER NOT NULL DEFAULT 100 CHECK (reward_xp >= 0),
  reward_coins INTEGER NOT NULL DEFAULT 50 CHECK (reward_coins >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.user_daily_missions (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mission_date DATE NOT NULL,
  mission_id TEXT NOT NULL REFERENCES public.daily_missions(id) ON DELETE CASCADE,
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0),
  claimed BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, mission_date, mission_id)
);

CREATE TABLE IF NOT EXISTS public.user_daily_caps (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cap_date DATE NOT NULL,
  casual_xp_earned INTEGER NOT NULL DEFAULT 0 CHECK (casual_xp_earned >= 0),
  casual_coins_earned INTEGER NOT NULL DEFAULT 0 CHECK (casual_coins_earned >= 0),
  casual_matches_rewarded INTEGER NOT NULL DEFAULT 0 CHECK (casual_matches_rewarded >= 0),
  PRIMARY KEY (user_id, cap_date)
);

CREATE TABLE IF NOT EXISTS public.progression_match_tokens (
  match_token TEXT PRIMARY KEY,
  mode TEXT NOT NULL CHECK (mode IN ('casual', 'ranked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_achievements (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, achievement_id)
);

CREATE TABLE IF NOT EXISTS public.player_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reported_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reported_nickname TEXT,
  room_id TEXT,
  reason TEXT NOT NULL CHECK (reason IN ('toxic_chat', 'offensive_avatar', 'cheating', 'griefing_afk', 'other')),
  details TEXT CHECK (details IS NULL OR char_length(details) <= 500),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.global_chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  region TEXT NOT NULL CHECK (region IN ('LATAM', 'NA', 'EU')),
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sender_username TEXT NOT NULL,
  sender_level INTEGER NOT NULL DEFAULT 1,
  sender_frame_id TEXT,
  sender_tag_id TEXT,
  sender_avatar_url TEXT,
  sender_avatar_preset_id TEXT,
  content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 240),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_mutes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  muted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reason TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_daily_missions_user_date ON public.user_daily_missions (user_id, mission_date);
CREATE INDEX IF NOT EXISTS idx_player_reports_status_created ON public.player_reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_global_chat_region_created ON public.global_chat_messages (region, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_mutes_user_expires ON public.user_mutes (user_id, expires_at DESC);

ALTER TABLE public.daily_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_daily_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_daily_caps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.progression_match_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.global_chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_mutes ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'daily_missions' AND policyname = 'Misiones diarias legibles públicamente') THEN
    CREATE POLICY "Misiones diarias legibles públicamente"
      ON public.daily_missions FOR SELECT USING (is_active = TRUE);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_daily_missions' AND policyname = 'Usuarios leen su progreso de misiones diarias') THEN
    CREATE POLICY "Usuarios leen su progreso de misiones diarias"
      ON public.user_daily_missions FOR SELECT TO authenticated
      USING ((select auth.uid()) = user_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_daily_caps' AND policyname = 'Usuarios leen su tope diario') THEN
    CREATE POLICY "Usuarios leen su tope diario"
      ON public.user_daily_caps FOR SELECT TO authenticated
      USING ((select auth.uid()) = user_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_achievements' AND policyname = 'Logros legibles públicamente') THEN
    CREATE POLICY "Logros legibles públicamente"
      ON public.user_achievements FOR SELECT USING (true);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'player_reports' AND policyname = 'Usuarios verificados crean reportes') THEN
    CREATE POLICY "Usuarios verificados crean reportes"
      ON public.player_reports FOR INSERT TO authenticated
      WITH CHECK (
        (select auth.uid()) = reporter_id
        AND (reported_id IS NULL OR reported_id <> reporter_id)
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (select auth.uid()) AND p.is_verified = TRUE
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'player_reports' AND policyname = 'Solo superadmin lee reportes') THEN
    CREATE POLICY "Solo superadmin lee reportes"
      ON public.player_reports FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (select auth.uid()) AND p.role = 'superadmin'::public.user_role AND p.is_verified = TRUE
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'player_reports' AND policyname = 'Solo superadmin gestiona reportes') THEN
    CREATE POLICY "Solo superadmin gestiona reportes"
      ON public.player_reports FOR UPDATE TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (select auth.uid()) AND p.role = 'superadmin'::public.user_role AND p.is_verified = TRUE
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (select auth.uid()) AND p.role = 'superadmin'::public.user_role AND p.is_verified = TRUE
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'global_chat_messages' AND policyname = 'Historial chat global legible públicamente') THEN
    CREATE POLICY "Historial chat global legible públicamente"
      ON public.global_chat_messages FOR SELECT USING (true);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_mutes' AND policyname = 'Usuarios y moderadores ven mutes') THEN
    CREATE POLICY "Usuarios y moderadores ven mutes"
      ON public.user_mutes FOR SELECT TO authenticated
      USING (
        (select auth.uid()) = user_id
        OR EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (select auth.uid())
            AND p.role IN ('superadmin'::public.user_role, 'representante'::public.user_role)
            AND p.is_verified = TRUE
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_mutes' AND policyname = 'Moderadores aplican mutes') THEN
    CREATE POLICY "Moderadores aplican mutes"
      ON public.user_mutes FOR ALL TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (select auth.uid())
            AND p.role IN ('superadmin'::public.user_role, 'representante'::public.user_role)
            AND p.is_verified = TRUE
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (select auth.uid())
            AND p.role IN ('superadmin'::public.user_role, 'representante'::public.user_role)
            AND p.is_verified = TRUE
        )
      );
  END IF;
END $$;

-- ============================================================================
-- 6. SEED INITIAL COSMETICS & DAILY MISSIONS
-- ============================================================================
INSERT INTO public.cosmetic_catalog (id, category, name, description, rarity, price_coins, unlock_source, unlock_requirement, metadata)
VALUES
  -- 10 Free Cyber-Pitch Avatar Presets
  ('preset_cyber_01', 'avatar_preset', 'Cyber Striker', 'Avatar vectorial Cyber-Pitch cian.', 'common', 0, 'free', NULL, '{"accent":"#00e5ff"}'::jsonb),
  ('preset_cyber_02', 'avatar_preset', 'Neon Keeper', 'Guardameta táctico de neón esmeralda.', 'common', 0, 'free', NULL, '{"accent":"#2ecc71"}'::jsonb),
  ('preset_cyber_03', 'avatar_preset', 'Golden Captain', 'Brazalete dorado de liderazgo.', 'common', 0, 'free', NULL, '{"accent":"#ffd700"}'::jsonb),
  ('preset_cyber_04', 'avatar_preset', 'Plasma Wing', 'Extremo veloz de plasma carmesí.', 'common', 0, 'free', NULL, '{"accent":"#ff4757"}'::jsonb),
  ('preset_cyber_05', 'avatar_preset', 'Tactical Droid', 'Núcleo sintético de precisión 60 Hz.', 'common', 0, 'free', NULL, '{"accent":"#38bdf8"}'::jsonb),
  ('preset_cyber_06', 'avatar_preset', 'Volt Midfielder', 'Motor de mediocampo eléctrico.', 'common', 0, 'free', NULL, '{"accent":"#a855f7"}'::jsonb),
  ('preset_cyber_07', 'avatar_preset', 'Matrix Phantom', 'Especialista en curvas Magnus.', 'common', 0, 'free', NULL, '{"accent":"#10b981"}'::jsonb),
  ('preset_cyber_08', 'avatar_preset', 'Apex Hawk', 'Visor aéreo de ataque rápido.', 'common', 0, 'free', NULL, '{"accent":"#f97316"}'::jsonb),
  ('preset_cyber_09', 'avatar_preset', 'Nova Crest', 'Emblema estelar azul cobalto.', 'common', 0, 'free', NULL, '{"accent":"#3b82f6"}'::jsonb),
  ('preset_cyber_10', 'avatar_preset', 'Pitch Legend', 'Silueta icónica LegacyX-GO.', 'common', 0, 'free', NULL, '{"accent":"#facc15"}'::jsonb),

  -- Initial Profile Frames
  ('frame_default', 'frame', 'Estándar Cyber', 'Marco base limpio del circuito Cyber-Pitch.', 'common', 0, 'free', NULL, '{"color":"#00e5ff","animated":false}'::jsonb),
  ('frame_cyan_grid', 'frame', 'Malla Cian', 'Desbloqueado al alcanzar Nivel 5.', 'rare', 0, 'level', '{"level":5}'::jsonb, '{"color":"#00e5ff","animated":false}'::jsonb),
  ('frame_neon_pulse', 'frame', 'Pulso Neón', 'Desbloqueado al alcanzar Nivel 15.', 'rare', 0, 'level', '{"level":15}'::jsonb, '{"color":"#2ecc71","animated":true}'::jsonb),
  ('frame_solar_flare', 'frame', 'Llamarada Solar', 'Desbloqueado al alcanzar Nivel 30.', 'epic', 0, 'level', '{"level":30}'::jsonb, '{"color":"#f97316","animated":true}'::jsonb),
  ('frame_gold_crest', 'frame', 'Corona Dorada', 'Desbloqueado al alcanzar Nivel 50.', 'legendary', 0, 'level', '{"level":50}'::jsonb, '{"color":"#ffd700","animated":true}'::jsonb),
  ('frame_prestige_prism', 'frame', 'Prisma Prestigio', 'Desbloqueado al alcanzar Prestigio 1.', 'legendary', 0, 'level', '{"prestige":1}'::jsonb, '{"color":"#a855f7","animated":true}'::jsonb),
  ('frame_power_striker', 'frame', 'Artillero Letal', 'Logro: 25 goles en partidos oficiales.', 'epic', 0, 'achievement', '{"achievement":"ach_goals_25"}'::jsonb, '{"color":"#ff4757","animated":true}'::jsonb),
  ('frame_curve_master', 'frame', 'Arquitecto Magnus', 'Logro: 15 asistencias oficiales.', 'epic', 0, 'achievement', '{"achievement":"ach_assists_15"}'::jsonb, '{"color":"#38bdf8","animated":true}'::jsonb),
  ('frame_iron_wall', 'frame', 'Muralla de Hierro', 'Logro: 50 atajadas oficiales.', 'epic', 0, 'achievement', '{"achievement":"ach_saves_50"}'::jsonb, '{"color":"#22c55e","animated":true}'::jsonb),
  ('frame_founder_beta', 'frame', 'Fundador Beta', 'Marco conmemorativo de la temporada inaugural.', 'event', 0, 'event', '{"event":"beta_launch"}'::jsonb, '{"color":"#facc15","animated":true}'::jsonb),

  -- Initial Player Tags (Titles)
  ('tag_novato', 'tag', 'Novato', 'Título inicial de debut en LegacyX-GO.', 'common', 0, 'free', NULL, '{"label":"Novato"}'::jsonb),
  ('tag_veterano', 'tag', 'Veterano', 'Alcanza Nivel 20.', 'rare', 0, 'level', '{"level":20}'::jsonb, '{"label":"Veterano"}'::jsonb),
  ('tag_elite', 'tag', 'Élite', 'Alcanza Nivel 50.', 'epic', 0, 'level', '{"level":50}'::jsonb, '{"label":"Élite"}'::jsonb),
  ('tag_leyenda', 'tag', 'Leyenda', 'Alcanza Prestigio 1.', 'legendary', 0, 'level', '{"prestige":1}'::jsonb, '{"label":"Leyenda"}'::jsonb),
  ('tag_francotirador', 'tag', 'Francotirador', 'Logro: 25 goles oficiales.', 'epic', 0, 'achievement', '{"achievement":"ach_goals_25"}'::jsonb, '{"label":"Francotirador"}'::jsonb),
  ('tag_mago_curva', 'tag', 'Mago de la Curva', 'Logro: 15 asistencias oficiales.', 'epic', 0, 'achievement', '{"achievement":"ach_assists_15"}'::jsonb, '{"label":"Mago de la Curva"}'::jsonb),
  ('tag_guante_oro', 'tag', 'Guante de Oro', 'Logro: 50 atajadas oficiales.', 'epic', 0, 'achievement', '{"achievement":"ach_saves_50"}'::jsonb, '{"label":"Guante de Oro"}'::jsonb),
  ('tag_imparable', 'tag', 'Imparable', 'Logro: 20 victorias oficiales.', 'legendary', 0, 'achievement', '{"achievement":"ach_wins_20"}'::jsonb, '{"label":"Imparable"}'::jsonb),
  ('tag_fundador_beta', 'tag', 'Fundador Beta', 'Emblema de evento inaugural.', 'event', 0, 'event', '{"event":"beta_launch"}'::jsonb, '{"label":"Fundador Beta"}'::jsonb),

  -- Base Free VFX & Existing 12 Free Ball Skins
  ('turbo_classic', 'turbo', 'Turbo Clásico', 'Estela cian estándar de propulsión.', 'common', 0, 'free', NULL, '{}'::jsonb),
  ('magnus_cyan', 'magnus', 'Estela Cian', 'Estela luminosa estándar de efecto Magnus.', 'common', 0, 'free', NULL, '{}'::jsonb),
  ('explosion_cyber_wave', 'goal_explosion', 'Onda Cyber', 'Onda expansiva radial estándar al anotar.', 'common', 0, 'free', NULL, '{"physics":"radial_push"}'::jsonb),
  ('ball_classic', 'ball', 'Clásico', 'Balón clásico LegacyX.', 'common', 0, 'free', NULL, '{"skin":"classic"}'::jsonb),
  ('ball_retro', 'ball', 'Retro', 'Balón de cuero cosido clásico.', 'common', 0, 'free', NULL, '{"skin":"retro"}'::jsonb),
  ('ball_neon', 'ball', 'Neón', 'Balón neón Cyber-Pitch.', 'common', 0, 'free', NULL, '{"skin":"neon"}'::jsonb),
  ('ball_cyber', 'ball', 'Cyber', 'Balón circuito esmeralda.', 'common', 0, 'free', NULL, '{"skin":"cyber"}'::jsonb),
  ('ball_gold', 'ball', 'Oro', 'Balón dorado de campeonato.', 'rare', 0, 'free', NULL, '{"skin":"gold"}'::jsonb),
  ('ball_solid', 'ball', 'Color Sólido', 'Balón minimalista personalizable.', 'common', 0, 'free', NULL, '{"skin":"solid"}'::jsonb),
  ('ball_champions', 'ball', 'Champions Starball', 'Balón estelar europeo.', 'epic', 0, 'free', NULL, '{"skin":"champions"}'::jsonb),
  ('ball_wc2006', 'ball', 'Teamgeist 2006', 'Balón clásico Alemania 2006.', 'rare', 0, 'free', NULL, '{"skin":"wc2006"}'::jsonb),
  ('ball_wc2010', 'ball', 'Jabulani 2010', 'Balón clásico Sudáfrica 2010.', 'rare', 0, 'free', NULL, '{"skin":"wc2010"}'::jsonb),
  ('ball_wc2014', 'ball', 'Brazuca 2014', 'Balón clásico Brasil 2014.', 'rare', 0, 'free', NULL, '{"skin":"wc2014"}'::jsonb),
  ('ball_wc2018', 'ball', 'Telstar 2018', 'Balón clásico Rusia 2018.', 'rare', 0, 'free', NULL, '{"skin":"wc2018"}'::jsonb),
  ('ball_wc2022', 'ball', 'Al Rihla 2022', 'Balón clásico Catar 2022.', 'rare', 0, 'free', NULL, '{"skin":"wc2022"}'::jsonb),
  ('ball_wc2026', 'ball', 'Trionda 2026', 'Balón oficial Norteamérica 2026.', 'epic', 0, 'free', NULL, '{"skin":"wc2026"}'::jsonb)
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
  is_active = TRUE;

INSERT INTO public.daily_missions (id, code, title, description, metric, target_value, reward_xp, reward_coins, is_active)
VALUES
  ('dm_play_3', 'PLAY_3', 'Calentamiento en Cancha', 'Completa 3 partidos multijugador oficiales (>= 60s).', 'matches', 3, 140, 60, TRUE),
  ('dm_win_2', 'WIN_2', 'Mentalidad Ganadora', 'Consigue 2 victorias en sala pública o Ranked.', 'wins', 2, 180, 90, TRUE),
  ('dm_score_5', 'SCORE_5', 'Olfato Goleador', 'Anota 5 goles en partidos multijugador.', 'goals', 5, 160, 80, TRUE),
  ('dm_assist_3', 'ASSIST_3', 'Visión de Juego', 'Registra 3 asistencias de gol.', 'assists', 3, 150, 75, TRUE),
  ('dm_save_4', 'SAVE_4', 'Cerrojo bajo los Tres Palos', 'Realiza 4 atajadas en partidos oficiales.', 'saves', 4, 160, 80, TRUE),
  ('dm_ranked_1', 'RANKED_1', 'Prueba Competitiva', 'Disputa 1 partido Clasificatorio (Ranked).', 'ranked_matches', 1, 200, 110, TRUE)
ON CONFLICT (id) DO UPDATE
SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  metric = EXCLUDED.metric,
  target_value = EXCLUDED.target_value,
  reward_xp = EXCLUDED.reward_xp,
  reward_coins = EXCLUDED.reward_coins,
  is_active = TRUE;

-- ============================================================================
-- 7. ATOMIC PROGRESSION, COSMETICS, AVATAR, MUTE & PLAYER CARD RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.compute_progression_level(p_total_xp INTEGER)
RETURNS TABLE (level INTEGER, prestige INTEGER)
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_remaining INTEGER := GREATEST(0, COALESCE(p_total_xp, 0));
  v_level INTEGER := 1;
  v_prestige INTEGER := 0;
  v_need INTEGER;
BEGIN
  LOOP
    IF v_level <= 10 THEN
      v_need := 100 + (v_level - 1) * 60;
    ELSE
      v_need := 640 + (v_level - 10) * 95;
    END IF;

    EXIT WHEN v_remaining < v_need;
    v_remaining := v_remaining - v_need;
    v_level := v_level + 1;
    IF v_level > 100 THEN
      v_prestige := v_prestige + 1;
      v_level := 1;
    END IF;
  END LOOP;

  RETURN QUERY SELECT v_level, v_prestige;
END;
$function$;

CREATE OR REPLACE FUNCTION public.evaluate_unlocks_for_user(p_user_id UUID)
RETURNS TEXT[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_prof RECORD;
  v_rank RECORD;
  v_unlocked TEXT[] := ARRAY[]::TEXT[];
  v_ach_id TEXT;
  v_cos_id TEXT;
BEGIN
  SELECT id, level, prestige, is_verified INTO v_prof
  FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND OR NOT COALESCE(v_prof.is_verified, FALSE) THEN
    RETURN v_unlocked;
  END IF;

  SELECT goals, assists, saves, wins INTO v_rank
  FROM public.player_rankings WHERE player_id = p_user_id;

  -- Level-based unlocks
  FOR v_cos_id IN
    SELECT cc.id
    FROM public.cosmetic_catalog cc
    WHERE cc.is_active = TRUE
      AND cc.unlock_source = 'level'
      AND (
        ((cc.unlock_requirement->>'level') IS NOT NULL AND (v_prof.prestige > 0 OR v_prof.level >= (cc.unlock_requirement->>'level')::INT))
        OR
        ((cc.unlock_requirement->>'prestige') IS NOT NULL AND v_prof.prestige >= (cc.unlock_requirement->>'prestige')::INT)
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.user_inventory ui WHERE ui.user_id = p_user_id AND ui.cosmetic_id = cc.id
      )
  LOOP
    INSERT INTO public.user_inventory (user_id, cosmetic_id, source)
    VALUES (p_user_id, v_cos_id, 'level')
    ON CONFLICT DO NOTHING;
    v_unlocked := array_append(v_unlocked, v_cos_id);
  END LOOP;

  -- Achievement evaluation
  IF COALESCE(v_rank.goals, 0) >= 25 THEN
    INSERT INTO public.user_achievements (user_id, achievement_id) VALUES (p_user_id, 'ach_goals_25') ON CONFLICT DO NOTHING;
  END IF;
  IF COALESCE(v_rank.assists, 0) >= 15 THEN
    INSERT INTO public.user_achievements (user_id, achievement_id) VALUES (p_user_id, 'ach_assists_15') ON CONFLICT DO NOTHING;
  END IF;
  IF COALESCE(v_rank.saves, 0) >= 50 THEN
    INSERT INTO public.user_achievements (user_id, achievement_id) VALUES (p_user_id, 'ach_saves_50') ON CONFLICT DO NOTHING;
  END IF;
  IF COALESCE(v_rank.wins, 0) >= 20 THEN
    INSERT INTO public.user_achievements (user_id, achievement_id) VALUES (p_user_id, 'ach_wins_20') ON CONFLICT DO NOTHING;
  END IF;

  FOR v_ach_id IN SELECT achievement_id FROM public.user_achievements WHERE user_id = p_user_id
  LOOP
    FOR v_cos_id IN
      SELECT cc.id
      FROM public.cosmetic_catalog cc
      WHERE cc.is_active = TRUE
        AND cc.unlock_source = 'achievement'
        AND cc.unlock_requirement->>'achievement' = v_ach_id
        AND NOT EXISTS (
          SELECT 1 FROM public.user_inventory ui WHERE ui.user_id = p_user_id AND ui.cosmetic_id = cc.id
        )
    LOOP
      INSERT INTO public.user_inventory (user_id, cosmetic_id, source)
      VALUES (p_user_id, v_cos_id, 'achievement')
      ON CONFLICT DO NOTHING;
      v_unlocked := array_append(v_unlocked, v_cos_id);
    END LOOP;
  END LOOP;

  RETURN v_unlocked;
END;
$function$;

CREATE OR REPLACE FUNCTION public.grant_match_progression(
  p_match_token TEXT,
  p_mode TEXT,
  p_duration_seconds INTEGER,
  p_player_updates JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_today DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_mode TEXT := CASE WHEN p_mode = 'ranked' THEN 'ranked' ELSE 'casual' END;
  v_item JSONB;
  v_uid UUID;
  v_prof RECORD;
  v_cap RECORD;
  v_won BOOLEAN;
  v_draw BOOLEAN;
  v_goals INTEGER;
  v_assists INTEGER;
  v_saves INTEGER;
  v_is_mvp BOOLEAN;
  v_raw_xp INTEGER;
  v_raw_coins INTEGER;
  v_grant_xp INTEGER;
  v_grant_coins INTEGER;
  v_new_xp INTEGER;
  v_lvl RECORD;
  v_unlocked TEXT[];
  v_results JSONB := '[]'::jsonb;
  v_mission RECORD;
  v_delta INTEGER;
BEGIN
  IF v_jwt_role <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Se requiere autorización del servidor para otorgar progresión.');
  END IF;

  IF p_match_token IS NULL OR TRIM(p_match_token) = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_token requerido.');
  END IF;

  IF COALESCE(p_duration_seconds, 0) < 60 THEN
    RETURN jsonb_build_object('success', false, 'error', 'La partida debe durar al menos 60 segundos para otorgar progresión.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.progression_match_tokens WHERE match_token = p_match_token) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Token de progresión ya procesado.');
  END IF;

  IF p_player_updates IS NULL OR jsonb_typeof(p_player_updates) <> 'array' OR jsonb_array_length(p_player_updates) < 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Se requieren al menos 2 jugadores participantes.');
  END IF;

  INSERT INTO public.progression_match_tokens (match_token, mode)
  VALUES (p_match_token, v_mode);

  PERFORM set_config('app.bypass_profile_guard', 'on', true);

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_player_updates)
  LOOP
    BEGIN
      v_uid := (v_item->>'player_id')::UUID;
    EXCEPTION WHEN OTHERS THEN
      CONTINUE;
    END;

    SELECT id, xp, level, prestige, coins, is_verified, username
    INTO v_prof
    FROM public.profiles
    WHERE id = v_uid
    FOR UPDATE;

    IF NOT FOUND OR NOT COALESCE(v_prof.is_verified, FALSE) OR v_prof.username ILIKE 'inv_%' THEN
      CONTINUE;
    END IF;

    v_won := COALESCE((v_item->>'won')::BOOLEAN, FALSE);
    v_draw := COALESCE((v_item->>'draw')::BOOLEAN, FALSE);
    v_goals := GREATEST(0, LEAST(25, COALESCE((v_item->>'goals')::INTEGER, 0)));
    v_assists := GREATEST(0, LEAST(25, COALESCE((v_item->>'assists')::INTEGER, 0)));
    v_saves := GREATEST(0, LEAST(50, COALESCE((v_item->>'saves')::INTEGER, 0)));
    v_is_mvp := COALESCE((v_item->>'is_mvp')::BOOLEAN, FALSE);

    IF v_mode = 'ranked' THEN
      v_raw_xp := 90 + (CASE WHEN v_won THEN 70 WHEN v_draw THEN 30 ELSE 15 END)
                  + v_goals * 20 + v_assists * 12 + v_saves * 8 + (CASE WHEN v_is_mvp THEN 45 ELSE 0 END);
      v_raw_coins := 40 + (CASE WHEN v_won THEN 35 WHEN v_draw THEN 15 ELSE 5 END)
                     + v_goals * 8 + v_assists * 5 + v_saves * 3 + (CASE WHEN v_is_mvp THEN 25 ELSE 0 END);
      v_grant_xp := v_raw_xp;
      v_grant_coins := v_raw_coins;
    ELSE
      v_raw_xp := 45 + (CASE WHEN v_won THEN 35 WHEN v_draw THEN 15 ELSE 5 END)
                  + v_goals * 10 + v_assists * 6 + v_saves * 4 + (CASE WHEN v_is_mvp THEN 20 ELSE 0 END);
      v_raw_coins := 20 + (CASE WHEN v_won THEN 15 WHEN v_draw THEN 6 ELSE 2 END)
                     + v_goals * 4 + v_assists * 2 + v_saves * 2 + (CASE WHEN v_is_mvp THEN 10 ELSE 0 END);

      INSERT INTO public.user_daily_caps (user_id, cap_date)
      VALUES (v_uid, v_today)
      ON CONFLICT DO NOTHING;

      SELECT * INTO v_cap
      FROM public.user_daily_caps
      WHERE user_id = v_uid AND cap_date = v_today
      FOR UPDATE;

      IF v_cap.casual_matches_rewarded >= 12 THEN
        v_grant_xp := 0;
        v_grant_coins := 0;
      ELSE
        v_grant_xp := LEAST(v_raw_xp, GREATEST(0, 600 - v_cap.casual_xp_earned));
        v_grant_coins := LEAST(v_raw_coins, GREATEST(0, 250 - v_cap.casual_coins_earned));
        UPDATE public.user_daily_caps
        SET
          casual_xp_earned = casual_xp_earned + v_grant_xp,
          casual_coins_earned = casual_coins_earned + v_grant_coins,
          casual_matches_rewarded = casual_matches_rewarded + 1
        WHERE user_id = v_uid AND cap_date = v_today;
      END IF;
    END IF;

    v_new_xp := v_prof.xp + v_grant_xp;
    SELECT * INTO v_lvl FROM public.compute_progression_level(v_new_xp);

    UPDATE public.profiles
    SET
      xp = v_new_xp,
      level = v_lvl.level,
      prestige = v_lvl.prestige,
      coins = v_prof.coins + v_grant_coins
    WHERE id = v_uid;

    -- Update daily missions progress for UTC date
    FOR v_mission IN SELECT * FROM public.daily_missions WHERE is_active = TRUE
    LOOP
      v_delta := CASE v_mission.metric
        WHEN 'matches' THEN 1
        WHEN 'wins' THEN CASE WHEN v_won THEN 1 ELSE 0 END
        WHEN 'goals' THEN v_goals
        WHEN 'assists' THEN v_assists
        WHEN 'saves' THEN v_saves
        WHEN 'ranked_matches' THEN CASE WHEN v_mode = 'ranked' THEN 1 ELSE 0 END
        ELSE 0
      END;

      IF v_delta > 0 THEN
        INSERT INTO public.user_daily_missions (user_id, mission_date, mission_id, progress, claimed)
        VALUES (v_uid, v_today, v_mission.id, LEAST(v_mission.target_value, v_delta), FALSE)
        ON CONFLICT (user_id, mission_date, mission_id) DO UPDATE
        SET
          progress = LEAST(v_mission.target_value, public.user_daily_missions.progress + v_delta),
          updated_at = NOW();
      END IF;
    END LOOP;

    v_unlocked := public.evaluate_unlocks_for_user(v_uid);

    v_results := v_results || jsonb_build_array(
      jsonb_build_object(
        'player_id', v_uid,
        'xp_gained', v_grant_xp,
        'coins_gained', v_grant_coins,
        'total_xp', v_new_xp,
        'level', v_lvl.level,
        'prestige', v_lvl.prestige,
        'coins', v_prof.coins + v_grant_coins,
        'unlocked_cosmetics', to_jsonb(v_unlocked)
      )
    );
  END LOOP;

  RETURN jsonb_build_object('success', true, 'mode', v_mode, 'players', v_results);
END;
$function$;

CREATE OR REPLACE FUNCTION public.claim_daily_mission(p_mission_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_today DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_prof RECORD;
  v_mission RECORD;
  v_progress RECORD;
  v_new_xp INTEGER;
  v_lvl RECORD;
  v_unlocked TEXT[];
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Debes iniciar sesión.');
  END IF;

  SELECT id, xp, level, prestige, coins, is_verified, username
  INTO v_prof
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND OR NOT COALESCE(v_prof.is_verified, FALSE) OR v_prof.username ILIKE 'inv_%' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo cuentas verificadas pueden reclamar misiones.');
  END IF;

  SELECT * INTO v_mission FROM public.daily_missions WHERE id = p_mission_id AND is_active = TRUE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Misión diaria no encontrada.');
  END IF;

  SELECT * INTO v_progress
  FROM public.user_daily_missions
  WHERE user_id = v_uid AND mission_date = v_today AND mission_id = p_mission_id
  FOR UPDATE;

  IF NOT FOUND OR v_progress.progress < v_mission.target_value THEN
    RETURN jsonb_build_object('success', false, 'error', 'La misión aún no está completada.');
  END IF;

  IF v_progress.claimed THEN
    RETURN jsonb_build_object('success', false, 'error', 'La recompensa ya fue reclamada.');
  END IF;

  PERFORM set_config('app.bypass_profile_guard', 'on', true);

  UPDATE public.user_daily_missions
  SET claimed = TRUE, updated_at = NOW()
  WHERE user_id = v_uid AND mission_date = v_today AND mission_id = p_mission_id;

  v_new_xp := v_prof.xp + v_mission.reward_xp;
  SELECT * INTO v_lvl FROM public.compute_progression_level(v_new_xp);

  UPDATE public.profiles
  SET
    xp = v_new_xp,
    level = v_lvl.level,
    prestige = v_lvl.prestige,
    coins = v_prof.coins + v_mission.reward_coins
  WHERE id = v_uid;

  v_unlocked := public.evaluate_unlocks_for_user(v_uid);

  RETURN jsonb_build_object(
    'success', true,
    'mission_id', p_mission_id,
    'xp_gained', v_mission.reward_xp,
    'coins_gained', v_mission.reward_coins,
    'xp', v_new_xp,
    'level', v_lvl.level,
    'prestige', v_lvl.prestige,
    'coins', v_prof.coins + v_mission.reward_coins,
    'unlocked_cosmetics', to_jsonb(v_unlocked)
  );
END;
$function$;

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
  END IF;

  RETURN jsonb_build_object('success', true, 'category', v_item.category, 'cosmetic_id', v_item.id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_avatar_metadata(p_avatar_url TEXT)
RETURNS JSONB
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

  IF v_clean_url IS NULL THEN
    UPDATE public.profiles SET avatar_url = NULL WHERE id = v_uid;
    RETURN jsonb_build_object('success', true, 'avatar_url', NULL);
  END IF;

  IF COALESCE(v_prof.prestige, 0) = 0 AND COALESCE(v_prof.level, 1) < 3 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Alcanza Nivel 3 para subir una foto de perfil personalizada.');
  END IF;

  IF v_prof.avatar_updated_at IS NOT NULL AND v_prof.avatar_updated_at > NOW() - INTERVAL '24 hours' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo puedes cambiar tu foto personalizada una vez cada 24 horas.');
  END IF;

  IF POSITION(('/storage/v1/object/public/avatars/' || v_uid::TEXT || '/') IN v_clean_url) = 0
     OR v_clean_url !~* '\.webp(\?.*)?$' THEN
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

CREATE OR REPLACE FUNCTION public.get_player_card(p_target_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_prof RECORD;
  v_rank RECORD;
  v_achievements TEXT[];
BEGIN
  SELECT
    p.id,
    p.username,
    p.display_name,
    p.role,
    p.is_verified,
    p.avatar_url,
    p.avatar_preset_id,
    p.xp,
    p.level,
    p.prestige,
    p.equipped_frame_id,
    p.equipped_tag_id,
    p.allow_dm_from,
    p.created_at
  INTO v_prof
  FROM public.profiles p
  WHERE p.id = p_target_user_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT
    COALESCE(r.elo, 1000) AS elo,
    COALESCE(r.matches_played, 0) AS matches_played,
    COALESCE(r.wins, 0) AS wins,
    COALESCE(r.losses, 0) AS losses,
    COALESCE(r.draws, 0) AS draws,
    COALESCE(r.goals, 0) AS goals,
    COALESCE(r.assists, 0) AS assists,
    COALESCE(r.saves, 0) AS saves,
    COALESCE(r.mvp_count, 0) AS mvp_count
  INTO v_rank
  FROM public.player_rankings r
  WHERE r.player_id = p_target_user_id;

  SELECT COALESCE(array_agg(ua.achievement_id ORDER BY ua.unlocked_at DESC), ARRAY[]::TEXT[])
  INTO v_achievements
  FROM public.user_achievements ua
  WHERE ua.user_id = p_target_user_id;

  RETURN jsonb_build_object(
    'found', true,
    'id', v_prof.id,
    'username', v_prof.username,
    'display_name', v_prof.display_name,
    'role', v_prof.role,
    'is_verified', v_prof.is_verified,
    'avatar_url', v_prof.avatar_url,
    'avatar_preset_id', v_prof.avatar_preset_id,
    'xp', v_prof.xp,
    'level', v_prof.level,
    'prestige', v_prof.prestige,
    'equipped_frame_id', v_prof.equipped_frame_id,
    'equipped_tag_id', v_prof.equipped_tag_id,
    'allow_dm_from', v_prof.allow_dm_from,
    'club', NULL,
    'elo', COALESCE(v_rank.elo, 1000),
    'matches_played', COALESCE(v_rank.matches_played, 0),
    'wins', COALESCE(v_rank.wins, 0),
    'losses', COALESCE(v_rank.losses, 0),
    'draws', COALESCE(v_rank.draws, 0),
    'goals', COALESCE(v_rank.goals, 0),
    'assists', COALESCE(v_rank.assists, 0),
    'saves', COALESCE(v_rank.saves, 0),
    'mvp_count', COALESCE(v_rank.mvp_count, 0),
    'achievements', to_jsonb(v_achievements),
    'created_at', v_prof.created_at
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.mute_user_global(
  p_target_username TEXT,
  p_minutes INTEGER DEFAULT 30,
  p_reason TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller_id UUID := (select auth.uid());
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_caller_role public.user_role;
  v_target_id UUID;
  v_mins INTEGER := GREATEST(1, LEAST(COALESCE(p_minutes, 30), 10080));
  v_expires TIMESTAMPTZ := NOW() + make_interval(mins => v_mins);
BEGIN
  IF v_jwt_role <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    IF v_caller_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
    END IF;
    SELECT role INTO v_caller_role
    FROM public.profiles WHERE id = v_caller_id AND is_verified = TRUE;
    IF v_caller_role NOT IN ('superadmin'::public.user_role, 'representante'::public.user_role) THEN
      RETURN jsonb_build_object('success', false, 'error', 'Solo superadmin o representante puede mutear en Chat Global.');
    END IF;
  END IF;

  SELECT id INTO v_target_id
  FROM public.profiles
  WHERE LOWER(username) = LOWER(TRIM(COALESCE(p_target_username, '')))
  LIMIT 1;

  IF v_target_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Usuario objetivo no encontrado.');
  END IF;

  INSERT INTO public.user_mutes (user_id, muted_by, reason, expires_at)
  VALUES (v_target_id, v_caller_id, NULLIF(TRIM(p_reason), ''), v_expires);

  RETURN jsonb_build_object('success', true, 'user_id', v_target_id, 'expires_at', v_expires);
END;
$function$;

-- Drop & recreate get_leaderboard with identity/cosmetic fields
DROP FUNCTION IF EXISTS public.get_leaderboard(text, integer);

CREATE OR REPLACE FUNCTION public.get_leaderboard(category TEXT, limit_count INT DEFAULT 50)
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
SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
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
    AND p.username NOT ILIKE 'inv_%'
  LIMIT GREATEST(1, LEAST(COALESCE(limit_count, 50), 200));
END;
$function$;

-- Grants
REVOKE ALL ON FUNCTION public.grant_match_progression(text, text, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_match_progression(text, text, integer, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.evaluate_unlocks_for_user(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.evaluate_unlocks_for_user(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.claim_daily_mission(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_daily_mission(text) TO authenticated;

REVOKE ALL ON FUNCTION public.equip_cosmetic(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.equip_cosmetic(text) TO authenticated;

REVOKE ALL ON FUNCTION public.update_avatar_metadata(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_avatar_metadata(text) TO authenticated;

REVOKE ALL ON FUNCTION public.mute_user_global(text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mute_user_global(text, integer, text) TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.get_player_card(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_leaderboard(text, integer) TO anon, authenticated;
