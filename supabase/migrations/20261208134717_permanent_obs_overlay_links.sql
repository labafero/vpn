ALTER TABLE private.obs_overlay_keys ADD COLUMN encrypted_key jsonb;

-- Keep active URLs working across the rollout, including on the previous API.
UPDATE private.obs_overlay_keys
SET expires_at = 'infinity'::timestamptz
WHERE expires_at > now();
