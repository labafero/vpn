CREATE TABLE private.obs_overlay_keys (
  channel_id uuid PRIMARY KEY REFERENCES public.channels(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
ALTER TABLE private.obs_overlay_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.obs_overlay_keys FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON private.obs_overlay_keys TO vpn_sentry;
CREATE POLICY obs_overlay_keys_sentry ON private.obs_overlay_keys TO vpn_sentry
  USING (true) WITH CHECK (true);
