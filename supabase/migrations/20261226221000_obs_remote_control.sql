ALTER TABLE private.account_overlay_tokens
  ADD COLUMN active_source text NOT NULL DEFAULT 'oculto',
  ADD COLUMN show_data boolean NOT NULL DEFAULT false;

CREATE TABLE private.obs_scene_controls (
  channel_id uuid PRIMARY KEY REFERENCES private.obs_agent_credentials(channel_id) ON DELETE CASCADE,
  instance_id uuid NOT NULL,
  scenes jsonb NOT NULL CHECK (jsonb_typeof(scenes) = 'array' AND jsonb_array_length(scenes) <= 200),
  active_id uuid,
  last_seen timestamptz NOT NULL DEFAULT now(),
  target_id uuid,
  deadline timestamptz
);
ALTER TABLE private.obs_scene_controls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.obs_scene_controls FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON private.obs_scene_controls TO vpn_sentry;
CREATE POLICY obs_scene_controls_sentry ON private.obs_scene_controls TO vpn_sentry
  USING (true) WITH CHECK (true);
