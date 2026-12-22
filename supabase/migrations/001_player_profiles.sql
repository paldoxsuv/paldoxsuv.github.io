-- Paldoxsuv: Private Survivor Cabinet profile table
-- Apply manually in a NEW Supabase project (SQL Editor or Supabase CLI).
-- Security model:
--   * Strictly private per-user row keyed by auth.users(id).
--   * RLS enabled & forced; zero public/anon access.
--   * No SECURITY DEFINER functions, no service_role shortcuts.

CREATE TABLE IF NOT EXISTS public.player_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  callsign text NOT NULL DEFAULT ''
    CONSTRAINT player_profiles_callsign_valid CHECK (
      char_length(callsign) = 0
      OR (
        char_length(callsign) BETWEEN 2 AND 24
        AND callsign ~ '^[A-Za-zА-Яа-яЁё0-9 _.-]+$'
      )
    ),
  roblox_username text NOT NULL DEFAULT ''
    CONSTRAINT player_profiles_roblox_username_valid CHECK (
      char_length(roblox_username) = 0
      OR (
        char_length(roblox_username) BETWEEN 3 AND 20
        AND roblox_username ~ '^[A-Za-z0-9_]+$'
      )
    ),
  preferred_language text NOT NULL DEFAULT 'ru'
    CONSTRAINT player_profiles_language_valid CHECK (
      preferred_language IN ('ru', 'en')
    ),
  playstyle text NOT NULL DEFAULT 'solo'
    CONSTRAINT player_profiles_playstyle_valid CHECK (
      playstyle IN ('solo', 'team', 'explore', 'build')
    ),
  region text NOT NULL DEFAULT 'europe'
    CONSTRAINT player_profiles_region_valid CHECK (
      region IN ('europe', 'na', 'asia', 'other')
    ),
  prep_callsign_set boolean NOT NULL DEFAULT false,
  prep_roblox_added boolean NOT NULL DEFAULT false,
  prep_style_chosen boolean NOT NULL DEFAULT false,
  prep_privacy_reviewed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.player_profiles IS
  'Private per-user Paldoxsuv survivor profile and early-access readiness checklist. Roblox username is optional and unverified.';

-- Automatically refresh updated_at on UPDATE using SECURITY INVOKER (never SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.touch_player_profiles_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_player_profiles_updated_at ON public.player_profiles;
CREATE TRIGGER trg_player_profiles_updated_at
  BEFORE UPDATE ON public.player_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_player_profiles_updated_at();

-- Enable and force Row Level Security
ALTER TABLE public.player_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_profiles FORCE ROW LEVEL SECURITY;

-- Least-privilege table grants: explicitly revoke anon & PUBLIC, allow only authenticated CRUD without DELETE
REVOKE ALL ON TABLE public.player_profiles FROM PUBLIC;
REVOKE ALL ON TABLE public.player_profiles FROM anon;
REVOKE ALL ON TABLE public.player_profiles FROM authenticated;

GRANT SELECT, INSERT, UPDATE ON TABLE public.player_profiles TO authenticated;

-- Strict owner-only RLS policies
DROP POLICY IF EXISTS player_profiles_select_own ON public.player_profiles;
CREATE POLICY player_profiles_select_own
  ON public.player_profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS player_profiles_insert_own
  ON public.player_profiles;
CREATE POLICY player_profiles_insert_own
  ON public.player_profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS player_profiles_update_own
  ON public.player_profiles;
CREATE POLICY player_profiles_update_own
  ON public.player_profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
