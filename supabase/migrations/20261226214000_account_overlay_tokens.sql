-- Keep the production channel keys untouched while Preview shares this database.
CREATE TABLE private.account_overlay_tokens (
  owner_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  encrypted_key jsonb NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  channel_id uuid REFERENCES public.channels(id) ON DELETE SET NULL,
  selected_at timestamptz
);
CREATE INDEX account_overlay_tokens_channel_idx ON private.account_overlay_tokens(channel_id);
ALTER TABLE private.account_overlay_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.account_overlay_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON private.account_overlay_tokens TO vpn_sentry;
CREATE POLICY account_overlay_tokens_sentry ON private.account_overlay_tokens TO vpn_sentry
  USING (true) WITH CHECK (true);

GRANT SELECT (user_id) ON public.editorial_members TO vpn_sentry;
CREATE POLICY overlay_editorial_members_sentry ON public.editorial_members FOR SELECT TO vpn_sentry
  USING (true);
