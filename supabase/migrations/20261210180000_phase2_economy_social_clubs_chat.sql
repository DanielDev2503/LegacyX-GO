-- ============================================================================
-- LegacyX-GO Phase 2 Migration:
-- Economy (Shop + Wallet Transactions), Social (Friendships & Blocks),
-- Persistent Clubs, Club Chat, Direct Messages & Updated Player Card RPC
-- ============================================================================
-- Run manually in Supabase SQL Editor or CLI (`supabase db push`).
-- Zero client-side trust: all coin deductions, club creations, and social links
-- are enforced atomically in PostgreSQL SECURITY DEFINER RPCs & RLS.

-- ============================================================================
-- 1. ECONOMY & WALLET AUDIT
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  reason TEXT NOT NULL,
  reference_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wallet_transactions_user_created
  ON public.wallet_transactions (user_id, created_at DESC);

ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'wallet_transactions' AND policyname = 'Users read own wallet transactions'
  ) THEN
    CREATE POLICY "Users read own wallet transactions"
      ON public.wallet_transactions
      FOR SELECT
      TO authenticated
      USING (user_id = (select auth.uid()));
  END IF;
END $$;

-- Seed Full Phase 2 Shop Catalog (6 Turbos, 6 Magnus, 6 Goal Explosions, 4 Shop Balls + Shop Addons)
INSERT INTO public.cosmetic_catalog (id, category, name, description, rarity, price_coins, unlock_source, unlock_requirement, metadata)
VALUES
  -- 6 Turbo Styles (turbo_classic already seeded free)
  ('turbo_lightning', 'turbo', 'Relámpago Plasma', 'Descargas eléctricas cian-violáceas al acelerar.', 'rare', 220, 'shop', NULL, '{"color":"#38bdf8","accent":"#a855f7"}'::jsonb),
  ('turbo_solar_fire', 'turbo', 'Fuego Solar', 'Propulsión de magma e incandescencia naranja.', 'rare', 260, 'shop', NULL, '{"color":"#f97316","accent":"#facc15"}'::jsonb),
  ('turbo_cyber_glitch', 'turbo', 'Cyber Glitch', 'Bloques digitales RGB y estela fragmentada.', 'epic', 380, 'shop', NULL, '{"color":"#22d3ee","accent":"#f43f5e"}'::jsonb),
  ('turbo_frost', 'turbo', 'Escarcha Ártica', 'Cristales hexagonales y bruma glacial.', 'epic', 360, 'shop', NULL, '{"color":"#bae6fd","accent":"#38bdf8"}'::jsonb),
  ('turbo_prismatic', 'turbo', 'Holográfico Prismático', 'Estela espectral multicolor de alta jerarquía.', 'legendary', 580, 'shop', NULL, '{"color":"#facc15","accent":"#ec4899"}'::jsonb),

  -- 6 Magnus Curve Styles (magnus_cyan already seeded free)
  ('magnus_helix', 'magnus', 'Doble Hélice ADN', 'Doble onda trenzada sobre la trayectoria curva.', 'rare', 240, 'shop', NULL, '{"color":"#00e5ff","accent":"#2ecc71"}'::jsonb),
  ('magnus_arc_lightning', 'magnus', 'Rayo Curvo', 'Segmentos eléctricos dentados envolviendo el balón.', 'rare', 280, 'shop', NULL, '{"color":"#60a5fa","accent":"#fef08a"}'::jsonb),
  ('magnus_golden_comet', 'magnus', 'Cometa Dorado', 'Polvo estelar áureo y núcleo luminoso.', 'epic', 420, 'shop', NULL, '{"color":"#ffd700","accent":"#fb923c"}'::jsonb),
  ('magnus_tactical_laser', 'magnus', 'Banda Táctica Láser', 'Cinta vectorial de precisión calibrada.', 'epic', 390, 'shop', NULL, '{"color":"#ef4444","accent":"#fca5a5"}'::jsonb),
  ('magnus_violet_flame', 'magnus', 'Flama Violeta', 'Llamarada dragón púrpura y magenta.', 'legendary', 600, 'shop', NULL, '{"color":"#c084fc","accent":"#f43f5e"}'::jsonb),

  -- 6 Goal Explosions (explosion_cyber_wave already seeded free)
  ('explosion_supernova', 'goal_explosion', 'Supernova Implosión', 'Atrae discos al punto del gol y los expulsa tras 1.5s.', 'legendary', 750, 'shop', NULL, '{"physics":"black_hole","color":"#a855f7","accent":"#ffd700"}'::jsonb),
  ('explosion_storm', 'goal_explosion', 'Tormenta Eléctrica', 'Relámpagos radiales y onda expansiva azul.', 'epic', 480, 'shop', NULL, '{"physics":"radial_push","color":"#38bdf8","accent":"#e0f2fe"}'::jsonb),
  ('explosion_champion_confetti', 'goal_explosion', 'Confeti Campeón', 'Explosión festiva multicolor con impulso radial.', 'rare', 320, 'shop', NULL, '{"physics":"radial_push","color":"#ffd700","accent":"#2ecc71"}'::jsonb),
  ('explosion_holo_emblem', 'goal_explosion', 'Emblema Sísmico', 'Doble pulso sísmico hexagonal con emblema LX.', 'legendary', 680, 'shop', NULL, '{"physics":"seismic_pulse","color":"#00e5ff","accent":"#38bdf8"}'::jsonb),
  ('explosion_pixel_shatter', 'goal_explosion', 'Píxel Shatter', 'Fragmentación retro en bloques voxelizados.', 'epic', 440, 'shop', NULL, '{"physics":"radial_push","color":"#fb7185","accent":"#facc15"}'::jsonb),

  -- 4 Shop-Exclusive Ball Skins (preserving all 12 existing ball skins as free)
  ('ball_plasma_orb', 'ball', 'Orbe de Plasma', 'Esfera energética cian-púrpura de tienda.', 'rare', 260, 'shop', NULL, '{"skin":"plasma_orb"}'::jsonb),
  ('ball_obsidian_pro', 'ball', 'Obsidiana Pro', 'Cuero negro mate con costuras doradas.', 'epic', 400, 'shop', NULL, '{"skin":"obsidian_pro"}'::jsonb),
  ('ball_solar_core', 'ball', 'Núcleo Solar', 'Bandas incandescentes de magma estelar.', 'epic', 420, 'shop', NULL, '{"skin":"solar_core"}'::jsonb),
  ('ball_prismatic_star', 'ball', 'Estrella Prismática', 'Geometría holográfica edición Tienda.', 'legendary', 620, 'shop', NULL, '{"skin":"prismatic_star"}'::jsonb),

  -- Shop Frames & Tags Addons
  ('frame_emerald_circuit', 'frame', 'Circuito Esmeralda', 'Marco táctico verde esmeralda con esquinas activas.', 'rare', 220, 'shop', NULL, '{"color":"#10b981","animated":true}'::jsonb),
  ('frame_crimson_blaze', 'frame', 'Llama Carmesí', 'Aro competitivo rojo plasma de alta intensidad.', 'epic', 380, 'shop', NULL, '{"color":"#ef4444","animated":true}'::jsonb),
  ('tag_estratega', 'tag', 'Estratega', 'Título de Tienda para organizadores de juego.', 'rare', 180, 'shop', NULL, '{"label":"Estratega"}'::jsonb),
  ('tag_galactico', 'tag', 'Galáctico', 'Título legendario de la Tienda Legacy.', 'legendary', 450, 'shop', NULL, '{"label":"Galáctico"}'::jsonb)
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

CREATE OR REPLACE FUNCTION public.purchase_cosmetic(p_cosmetic_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_item RECORD;
  v_prof RECORD;
  v_new_balance INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Debes iniciar sesión para comprar en la Tienda.');
  END IF;

  SELECT * INTO v_item
  FROM public.cosmetic_catalog
  WHERE id = p_cosmetic_id AND is_active = TRUE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Artículo cosmético no disponible.');
  END IF;

  IF v_item.unlock_source <> 'shop' OR COALESCE(v_item.price_coins, 0) <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Este artículo no se adquiere con monedas.');
  END IF;

  SELECT id, coins, is_verified, username
  INTO v_prof
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND OR NOT COALESCE(v_prof.is_verified, FALSE) OR v_prof.username ILIKE 'inv_%' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo cuentas verificadas pueden realizar compras.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_inventory WHERE user_id = v_uid AND cosmetic_id = p_cosmetic_id
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ya posees este cosmético.');
  END IF;

  IF COALESCE(v_prof.coins, 0) < v_item.price_coins THEN
    RETURN jsonb_build_object('success', false, 'error', 'Créditos Legacy insuficientes.');
  END IF;

  v_new_balance := v_prof.coins - v_item.price_coins;

  PERFORM set_config('app.bypass_profile_guard', 'on', true);
  UPDATE public.profiles
  SET coins = v_new_balance
  WHERE id = v_uid;

  INSERT INTO public.user_inventory (user_id, cosmetic_id, source)
  VALUES (v_uid, p_cosmetic_id, 'shop');

  INSERT INTO public.wallet_transactions (user_id, amount, balance_after, reason, reference_id)
  VALUES (v_uid, -v_item.price_coins, v_new_balance, 'purchase_cosmetic', p_cosmetic_id);

  RETURN jsonb_build_object(
    'success', true,
    'cosmetic_id', p_cosmetic_id,
    'coins', v_new_balance
  );
END;
$function$;

-- ============================================================================
-- 2. SOCIAL: FRIENDSHIPS & BLOCKS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.friendships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  addressee_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'blocked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_friendships_distinct CHECK (requester_id <> addressee_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_friendships_pair_unique
  ON public.friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));

CREATE INDEX IF NOT EXISTS idx_friendships_lookup
  ON public.friendships (addressee_id, status);

ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'friendships' AND policyname = 'Participants read own friendships'
  ) THEN
    CREATE POLICY "Participants read own friendships"
      ON public.friendships
      FOR SELECT
      TO authenticated
      USING (requester_id = (select auth.uid()) OR addressee_id = (select auth.uid()));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.send_friend_request(p_target_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_existing RECORD;
  v_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;
  IF p_target_user_id IS NULL OR p_target_user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'Usuario objetivo inválido.');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = v_uid AND is_verified = TRUE AND username NOT ILIKE 'inv_%'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo cuentas verificadas pueden añadir amigos.');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_target_user_id AND is_verified = TRUE AND username NOT ILIKE 'inv_%'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'El jugador objetivo no admite solicitudes.');
  END IF;

  SELECT * INTO v_existing
  FROM public.friendships
  WHERE LEAST(requester_id, addressee_id) = LEAST(v_uid, p_target_user_id)
    AND GREATEST(requester_id, addressee_id) = GREATEST(v_uid, p_target_user_id)
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.status = 'blocked' THEN
      RETURN jsonb_build_object('success', false, 'error', 'No es posible enviar solicitud a este usuario.');
    END IF;
    IF v_existing.status = 'accepted' THEN
      RETURN jsonb_build_object('success', false, 'error', 'Ya son amigos.');
    END IF;
    IF v_existing.status = 'pending' AND v_existing.addressee_id = v_uid THEN
      UPDATE public.friendships SET status = 'accepted', updated_at = NOW() WHERE id = v_existing.id;
      RETURN jsonb_build_object('success', true, 'status', 'accepted', 'friendship_id', v_existing.id);
    END IF;
    RETURN jsonb_build_object('success', true, 'status', 'pending', 'friendship_id', v_existing.id);
  END IF;

  INSERT INTO public.friendships (requester_id, addressee_id, status)
  VALUES (v_uid, p_target_user_id, 'pending')
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('success', true, 'status', 'pending', 'friendship_id', v_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.respond_friend_request(p_friendship_id UUID, p_action TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_row RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;

  SELECT * INTO v_row
  FROM public.friendships
  WHERE id = p_friendship_id
  FOR UPDATE;

  IF NOT FOUND OR v_row.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solicitud no encontrada.');
  END IF;

  IF v_row.addressee_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autorizado para responder esta solicitud.');
  END IF;

  IF p_action = 'accept' THEN
    UPDATE public.friendships SET status = 'accepted', updated_at = NOW() WHERE id = p_friendship_id;
    RETURN jsonb_build_object('success', true, 'status', 'accepted');
  ELSE
    DELETE FROM public.friendships WHERE id = p_friendship_id;
    RETURN jsonb_build_object('success', true, 'status', 'rejected');
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.remove_friend(p_target_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;

  DELETE FROM public.friendships
  WHERE status IN ('accepted', 'pending')
    AND LEAST(requester_id, addressee_id) = LEAST(v_uid, p_target_user_id)
    AND GREATEST(requester_id, addressee_id) = GREATEST(v_uid, p_target_user_id);

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.block_user(p_target_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;
  IF p_target_user_id IS NULL OR p_target_user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'Objetivo inválido.');
  END IF;

  DELETE FROM public.friendships
  WHERE LEAST(requester_id, addressee_id) = LEAST(v_uid, p_target_user_id)
    AND GREATEST(requester_id, addressee_id) = GREATEST(v_uid, p_target_user_id);

  INSERT INTO public.friendships (requester_id, addressee_id, status)
  VALUES (v_uid, p_target_user_id, 'blocked');

  RETURN jsonb_build_object('success', true, 'status', 'blocked');
END;
$function$;

CREATE OR REPLACE FUNCTION public.unblock_user(p_target_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;

  DELETE FROM public.friendships
  WHERE requester_id = v_uid AND addressee_id = p_target_user_id AND status = 'blocked';

  RETURN jsonb_build_object('success', true);
END;
$function$;

-- ============================================================================
-- 3. PERSISTENT CLUBS, MEMBERS, INVITES & ANNOUNCEMENTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.clubs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(24) NOT NULL UNIQUE,
  acronym VARCHAR(4) NOT NULL UNIQUE,
  crest_id TEXT NOT NULL DEFAULT 'crest_cyber',
  primary_color TEXT NOT NULL DEFAULT '#00e5ff',
  secondary_color TEXT NOT NULL DEFAULT '#0f172a',
  accent_color TEXT NOT NULL DEFAULT '#ffd700',
  outline_color TEXT NOT NULL DEFAULT '#000000',
  kit_home JSONB NOT NULL DEFAULT '{"pattern":"solid","primaryColor":"#e74c3c","secondaryColor":"#991b1b","tertiaryColor":"#ffffff","hasOutline":true}'::jsonb,
  kit_away JSONB NOT NULL DEFAULT '{"pattern":"solid","primaryColor":"#00e5ff","secondaryColor":"#0284c7","tertiaryColor":"#ffffff","hasOutline":true}'::jsonb,
  description TEXT NOT NULL DEFAULT '',
  president_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  club_elo INTEGER NOT NULL DEFAULT 1000,
  matches_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.club_members (
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('president', 'captain', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (club_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.club_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  inviter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invitee_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (club_id, invitee_id)
);

CREATE TABLE IF NOT EXISTS public.club_announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 400),
  pinned BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.clubs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_announcements ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'clubs' AND policyname = 'Public read clubs'
  ) THEN
    CREATE POLICY "Public read clubs" ON public.clubs FOR SELECT USING (TRUE);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_members' AND policyname = 'Public read club members'
  ) THEN
    CREATE POLICY "Public read club members" ON public.club_members FOR SELECT USING (TRUE);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_invites' AND policyname = 'Invitees read own club invites'
  ) THEN
    CREATE POLICY "Invitees read own club invites"
      ON public.club_invites FOR SELECT TO authenticated
      USING (invitee_id = (select auth.uid()) OR inviter_id = (select auth.uid()));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_announcements' AND policyname = 'Club members read announcements'
  ) THEN
    CREATE POLICY "Club members read announcements"
      ON public.club_announcements FOR SELECT TO authenticated
      USING (
        EXISTS (SELECT 1 FROM public.club_members cm WHERE cm.club_id = club_announcements.club_id AND cm.user_id = (select auth.uid()))
      );
  END IF;
END $$;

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
  v_cost CONSTANT INTEGER := 500;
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

  IF COALESCE(v_prof.prestige, 0) = 0 AND COALESCE(v_prof.level, 1) < 5 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Necesitas Nivel 5 para fundar un Club.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.club_members WHERE user_id = v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ya perteneces a un Club.');
  END IF;

  IF COALESCE(v_prof.coins, 0) < v_cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'Requiere 500 Créditos Legacy para fundar un Club.');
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

CREATE OR REPLACE FUNCTION public.invite_to_club(p_target_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_my_member RECORD;
  v_invite_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;

  SELECT * INTO v_my_member FROM public.club_members WHERE user_id = v_uid;
  IF NOT FOUND OR v_my_member.role NOT IN ('president', 'captain') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo el Presidente o Capitanes pueden invitar.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.club_members WHERE user_id = p_target_user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'El jugador ya pertenece a un Club.');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_target_user_id AND is_verified = TRUE AND username NOT ILIKE 'inv_%'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo cuentas verificadas pueden unirse a Clubes.');
  END IF;

  INSERT INTO public.club_invites (club_id, inviter_id, invitee_id, status)
  VALUES (v_my_member.club_id, v_uid, p_target_user_id, 'pending')
  ON CONFLICT (club_id, invitee_id) DO UPDATE
    SET inviter_id = EXCLUDED.inviter_id, status = 'pending', created_at = NOW()
  RETURNING id INTO v_invite_id;

  RETURN jsonb_build_object('success', true, 'invite_id', v_invite_id, 'club_id', v_my_member.club_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.respond_club_invite(p_invite_id UUID, p_accept BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_inv RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;

  SELECT * INTO v_inv FROM public.club_invites WHERE id = p_invite_id FOR UPDATE;
  IF NOT FOUND OR v_inv.invitee_id <> v_uid OR v_inv.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invitación de club no válida.');
  END IF;

  IF NOT p_accept THEN
    DELETE FROM public.club_invites WHERE id = p_invite_id;
    RETURN jsonb_build_object('success', true, 'accepted', false);
  END IF;

  IF EXISTS (SELECT 1 FROM public.club_members WHERE user_id = v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ya perteneces a otro Club.');
  END IF;

  INSERT INTO public.club_members (club_id, user_id, role) VALUES (v_inv.club_id, v_uid, 'member');
  DELETE FROM public.club_invites WHERE invitee_id = v_uid;

  RETURN jsonb_build_object('success', true, 'accepted', true, 'club_id', v_inv.club_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_club_identity(
  p_description TEXT DEFAULT NULL,
  p_crest_id TEXT DEFAULT NULL,
  p_primary_color TEXT DEFAULT NULL,
  p_secondary_color TEXT DEFAULT NULL,
  p_accent_color TEXT DEFAULT NULL,
  p_outline_color TEXT DEFAULT NULL,
  p_kit_home JSONB DEFAULT NULL,
  p_kit_away JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_member RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;

  SELECT * INTO v_member FROM public.club_members WHERE user_id = v_uid;
  IF NOT FOUND OR v_member.role NOT IN ('president', 'captain') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Sin permisos para editar la identidad del club.');
  END IF;

  UPDATE public.clubs
  SET
    description = COALESCE(LEFT(p_description, 240), description),
    crest_id = COALESCE(NULLIF(TRIM(p_crest_id), ''), crest_id),
    primary_color = COALESCE(NULLIF(TRIM(p_primary_color), ''), primary_color),
    secondary_color = COALESCE(NULLIF(TRIM(p_secondary_color), ''), secondary_color),
    accent_color = COALESCE(NULLIF(TRIM(p_accent_color), ''), accent_color),
    outline_color = COALESCE(NULLIF(TRIM(p_outline_color), ''), outline_color),
    kit_home = COALESCE(p_kit_home, kit_home),
    kit_away = COALESCE(p_kit_away, kit_away)
  WHERE id = v_member.club_id;

  RETURN jsonb_build_object('success', true, 'club_id', v_member.club_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.promote_club_member(p_target_user_id UUID, p_role TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_actor RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;

  SELECT * INTO v_actor FROM public.club_members WHERE user_id = v_uid;
  IF NOT FOUND OR v_actor.role <> 'president' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo el Presidente puede cambiar cargos.');
  END IF;

  IF p_role NOT IN ('captain', 'member') OR p_target_user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'Rol o usuario inválido.');
  END IF;

  UPDATE public.club_members
  SET role = p_role
  WHERE club_id = v_actor.club_id AND user_id = p_target_user_id;

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.leave_or_kick_club_member(p_target_user_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_actor RECORD;
  v_target UUID := COALESCE(p_target_user_id, v_uid);
  v_target_member RECORD;
  v_next_owner UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;

  SELECT * INTO v_actor FROM public.club_members WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'No perteneces a ningún club.');
  END IF;

  IF v_target <> v_uid AND v_actor.role NOT IN ('president', 'captain') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Sin permisos para expulsar miembros.');
  END IF;

  SELECT * INTO v_target_member
  FROM public.club_members
  WHERE club_id = v_actor.club_id AND user_id = v_target;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Miembro no encontrado en tu club.');
  END IF;

  IF v_target <> v_uid AND v_target_member.role = 'president' THEN
    RETURN jsonb_build_object('success', false, 'error', 'El Presidente no puede ser expulsado.');
  END IF;

  DELETE FROM public.club_members WHERE club_id = v_actor.club_id AND user_id = v_target;

  IF v_target_member.role = 'president' THEN
    SELECT user_id INTO v_next_owner
    FROM public.club_members
    WHERE club_id = v_actor.club_id
    ORDER BY CASE WHEN role = 'captain' THEN 0 ELSE 1 END, joined_at ASC
    LIMIT 1;

    IF v_next_owner IS NULL THEN
      DELETE FROM public.clubs WHERE id = v_actor.club_id;
    ELSE
      UPDATE public.club_members SET role = 'president' WHERE club_id = v_actor.club_id AND user_id = v_next_owner;
      UPDATE public.clubs SET president_id = v_next_owner WHERE id = v_actor.club_id;
    END IF;
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_club_leaderboard(p_limit INTEGER DEFAULT 50)
RETURNS TABLE (
  club_id UUID,
  name VARCHAR(24),
  acronym VARCHAR(4),
  crest_id TEXT,
  primary_color TEXT,
  accent_color TEXT,
  club_elo INTEGER,
  matches_played INTEGER,
  wins INTEGER,
  member_count BIGINT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    c.id AS club_id,
    c.name,
    c.acronym,
    c.crest_id,
    c.primary_color,
    c.accent_color,
    c.club_elo,
    c.matches_played,
    c.wins,
    COUNT(cm.user_id) AS member_count
  FROM public.clubs c
  LEFT JOIN public.club_members cm ON cm.club_id = c.id
  GROUP BY c.id
  ORDER BY c.club_elo DESC, c.wins DESC, c.created_at ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
$function$;

-- Update get_player_card so `club` is populated in Phase 2
CREATE OR REPLACE FUNCTION public.get_player_card(p_target_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_prof RECORD;
  v_rank RECORD;
  v_club RECORD;
  v_achievements TEXT[];
BEGIN
  SELECT
    p.id, p.username, p.display_name, p.role, p.is_verified,
    p.avatar_url, p.avatar_preset_id, p.xp, p.level, p.prestige,
    p.equipped_frame_id, p.equipped_tag_id, p.allow_dm_from, p.created_at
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

  SELECT c.id, c.name, c.acronym, c.crest_id, cm.role
  INTO v_club
  FROM public.club_members cm
  JOIN public.clubs c ON c.id = cm.club_id
  WHERE cm.user_id = p_target_user_id
  LIMIT 1;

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
    'club', CASE WHEN v_club.id IS NOT NULL THEN jsonb_build_object(
      'id', v_club.id,
      'name', v_club.name,
      'acronym', v_club.acronym,
      'crestId', v_club.crest_id,
      'role', v_club.role
    ) ELSE NULL END,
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

-- ============================================================================
-- 4. PERSISTENT CLUB CHAT & DIRECT MESSAGES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.club_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 400),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_club_messages_club_created
  ON public.club_messages (club_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.direct_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  receiver_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 400),
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_dm_distinct CHECK (sender_id <> receiver_id)
);

CREATE INDEX IF NOT EXISTS idx_direct_messages_pair_created
  ON public.direct_messages (LEAST(sender_id, receiver_id), GREATEST(sender_id, receiver_id), created_at DESC);

ALTER TABLE public.club_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.direct_messages ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_messages' AND policyname = 'Club members read club chat'
  ) THEN
    CREATE POLICY "Club members read club chat"
      ON public.club_messages FOR SELECT TO authenticated
      USING (
        EXISTS (SELECT 1 FROM public.club_members cm WHERE cm.club_id = club_messages.club_id AND cm.user_id = (select auth.uid()))
      );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'direct_messages' AND policyname = 'Participants read direct messages'
  ) THEN
    CREATE POLICY "Participants read direct messages"
      ON public.direct_messages FOR SELECT TO authenticated
      USING (sender_id = (select auth.uid()) OR receiver_id = (select auth.uid()));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.send_direct_message(p_receiver_id UUID, p_content TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_clean TEXT := TRIM(COALESCE(p_content, ''));
  v_rec RECORD;
  v_are_friends BOOLEAN := FALSE;
  v_msg_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = v_uid AND is_verified = TRUE AND username NOT ILIKE 'inv_%'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo cuentas verificadas pueden enviar mensajes privados.');
  END IF;
  IF p_receiver_id IS NULL OR p_receiver_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'Destinatario inválido.');
  END IF;
  IF length(v_clean) < 1 OR length(v_clean) > 400 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Mensaje debe tener entre 1 y 400 caracteres.');
  END IF;

  SELECT id, allow_dm_from, is_verified, username INTO v_rec
  FROM public.profiles WHERE id = p_receiver_id;

  IF NOT FOUND OR NOT COALESCE(v_rec.is_verified, FALSE) OR v_rec.username ILIKE 'inv_%' THEN
    RETURN jsonb_build_object('success', false, 'error', 'El destinatario no admite mensajes privados.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.friendships
    WHERE status = 'blocked'
      AND LEAST(requester_id, addressee_id) = LEAST(v_uid, p_receiver_id)
      AND GREATEST(requester_id, addressee_id) = GREATEST(v_uid, p_receiver_id)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'No puedes enviar mensajes privados a este usuario.');
  END IF;

  IF v_rec.allow_dm_from = 'none' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Este jugador tiene desactivados los mensajes privados.');
  END IF;

  IF v_rec.allow_dm_from = 'friends' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.friendships
      WHERE status = 'accepted'
        AND LEAST(requester_id, addressee_id) = LEAST(v_uid, p_receiver_id)
        AND GREATEST(requester_id, addressee_id) = GREATEST(v_uid, p_receiver_id)
    ) INTO v_are_friends;
    IF NOT v_are_friends THEN
      RETURN jsonb_build_object('success', false, 'error', 'Este jugador solo recibe mensajes privados de amigos.');
    END IF;
  END IF;

  INSERT INTO public.direct_messages (sender_id, receiver_id, content)
  VALUES (v_uid, p_receiver_id, v_clean)
  RETURNING id INTO v_msg_id;

  RETURN jsonb_build_object('success', true, 'id', v_msg_id);
END;
$function$;
