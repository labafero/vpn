CREATE TABLE private.obs_agent_credentials (
  channel_id uuid PRIMARY KEY REFERENCES public.channels(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source_session_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX obs_agent_credentials_user_id_idx
  ON private.obs_agent_credentials(user_id);

ALTER TABLE private.obs_agent_credentials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.obs_agent_credentials FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON private.obs_agent_credentials TO vpn_sentry;
CREATE POLICY obs_agent_credentials_sentry ON private.obs_agent_credentials TO vpn_sentry
  USING (true) WITH CHECK (true);
