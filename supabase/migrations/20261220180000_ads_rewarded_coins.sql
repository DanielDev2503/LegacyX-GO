-- LegacyX-GO Phase 1 Ads: Rewarded Ad Coin Claims & Atomic RPCs
-- Strictly enforces daily limit (5 per rolling 24h), 120s cooldown, verified non-guest account,
-- and safe bypass of trg_protect_profile_privileged_columns inside SECURITY DEFINER RPC.

CREATE TABLE IF NOT EXISTS public.ad_reward_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reward_amount INTEGER NOT NULL DEFAULT 50 CHECK (reward_amount > 0 AND reward_amount <= 500),
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ad_reward_claims_user_claimed_at
  ON public.ad_reward_claims (user_id, claimed_at DESC);

ALTER TABLE public.ad_reward_claims ENABLE ROW LEVEL SECURITY;

REVOKE INSERT, UPDATE, DELETE ON public.ad_reward_claims FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ad_reward_claims TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'ad_reward_claims'
      AND policyname = 'Usuarios leen su historial de anuncios recompensados'
  ) THEN
    CREATE POLICY "Usuarios leen su historial de anuncios recompensados"
      ON public.ad_reward_claims FOR SELECT TO authenticated
      USING ((select auth.uid()) = user_id);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.get_rewarded_ad_status()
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
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Debes iniciar sesión para ver anuncios recompensados.',
      'used_today', 0,
      'daily_limit', v_daily_limit,
      'remaining_today', 0,
      'reward_amount', v_reward_amount,
      'cooldown_seconds_left', 0
    );
  END IF;

  SELECT id, coins, is_verified, username
  INTO v_prof
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT FOUND OR NOT COALESCE(v_prof.is_verified, FALSE) OR v_prof.username ILIKE 'inv_%' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Solo cuentas verificadas pueden ganar monedas con anuncios.',
      'used_today', 0,
      'daily_limit', v_daily_limit,
      'remaining_today', 0,
      'reward_amount', v_reward_amount,
      'cooldown_seconds_left', 0
    );
  END IF;

  SELECT COUNT(*)::INTEGER, MAX(claimed_at)
  INTO v_used_today, v_last_claimed_at
  FROM public.ad_reward_claims
  WHERE user_id = v_uid
    AND claimed_at > NOW() - INTERVAL '24 hours';

  IF v_last_claimed_at IS NOT NULL THEN
    v_cooldown_left := GREATEST(
      0,
      CEIL(v_cooldown_seconds - EXTRACT(EPOCH FROM (NOW() - v_last_claimed_at)))::INTEGER
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'used_today', v_used_today,
    'daily_limit', v_daily_limit,
    'remaining_today', GREATEST(0, v_daily_limit - v_used_today),
    'reward_amount', v_reward_amount,
    'cooldown_seconds_left', v_cooldown_left,
    'coins', v_prof.coins
  );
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
      'error', 'Debes iniciar sesión para reclamar monedas por anuncio.'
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
      'error', 'Solo cuentas verificadas pueden reclamar monedas por anuncio.'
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

REVOKE ALL ON FUNCTION public.get_rewarded_ad_status() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.claim_rewarded_ad_coins() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_rewarded_ad_status() TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_rewarded_ad_coins() TO authenticated;
