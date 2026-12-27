-- The one-time replacement affects configuration only. Evidence has its own snapshots.
CREATE TABLE private.default_trigger_phrases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  text text NOT NULL CHECK (length(btrim(text)) BETWEEN 1 AND 200),
  normalized_text text NOT NULL UNIQUE CHECK (normalized_text <> ''),
  version integer NOT NULL DEFAULT 1,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON private.default_trigger_phrases FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON private.default_trigger_phrases TO vpn_sentry;

ALTER TABLE private.clip_trigger_phrases
  ADD COLUMN default_id uuid REFERENCES private.default_trigger_phrases ON DELETE SET NULL,
  ADD COLUMN custom_text boolean NOT NULL DEFAULT false,
  ADD COLUMN custom_enabled boolean NOT NULL DEFAULT false,
  ADD UNIQUE (default_id, channel_id);

-- Keep an explicit activation choice even while a personal duplicate hides the default.
CREATE TABLE private.hidden_phrase_choices (
  default_id uuid REFERENCES private.default_trigger_phrases ON DELETE CASCADE,
  channel_id uuid REFERENCES public.channels ON DELETE CASCADE,
  enabled boolean NOT NULL,
  PRIMARY KEY (default_id,channel_id)
);
REVOKE ALL ON private.hidden_phrase_choices FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON private.hidden_phrase_choices TO vpn_sentry;

-- Serialize catalog changes with initial channel population and local edits.
CREATE FUNCTION private.fill_default_phrases(target uuid) RETURNS void
LANGUAGE sql SET search_path = '' AS $$
  INSERT INTO private.clip_trigger_phrases(channel_id,default_id,text,normalized_text,enabled,custom_enabled)
  SELECT c.id,d.id,d.text,d.normalized_text,coalesce(h.enabled,d.enabled),h.enabled IS NOT NULL
  FROM public.channels c CROSS JOIN private.default_trigger_phrases d
  LEFT JOIN private.hidden_phrase_choices h ON h.channel_id=c.id AND h.default_id=d.id
  WHERE (target IS NULL OR c.id=target)
  ON CONFLICT DO NOTHING;
  DELETE FROM private.hidden_phrase_choices h USING private.clip_trigger_phrases p
    WHERE h.channel_id=p.channel_id AND h.default_id=p.default_id
      AND (target IS NULL OR h.channel_id=target);
$$;

CREATE FUNCTION private.initialize_channel_phrases() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM pg_advisory_xact_lock_shared(810081);
  PERFORM private.fill_default_phrases(NEW.id);
  RETURN NEW;
END;
$$;
CREATE TRIGGER initialize_channel_phrases AFTER INSERT ON public.channels
FOR EACH ROW EXECUTE FUNCTION private.initialize_channel_phrases();

CREATE FUNCTION private.sync_default_phrases() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    -- Edited copies become independent phrases through ON DELETE SET NULL.
    DELETE FROM private.clip_trigger_phrases
      WHERE default_id=OLD.id AND NOT custom_text AND NOT (custom_enabled AND enabled);
    RETURN OLD;
  END IF;
  IF TG_OP='UPDATE' THEN
    -- A channel's own phrase wins when the new spelling would duplicate it.
    WITH hidden AS (
    DELETE FROM private.clip_trigger_phrases p
      WHERE p.default_id=NEW.id AND NOT p.custom_text AND EXISTS (
        SELECT FROM private.clip_trigger_phrases other WHERE other.channel_id=p.channel_id
          AND other.id<>p.id AND other.normalized_text=NEW.normalized_text)
    RETURNING default_id,channel_id,enabled,custom_enabled
    )
    INSERT INTO private.hidden_phrase_choices(default_id,channel_id,enabled)
      SELECT default_id,channel_id,enabled FROM hidden WHERE custom_enabled;
    UPDATE private.clip_trigger_phrases SET
      text=NEW.text, normalized_text=NEW.normalized_text,
      version=version + (text IS DISTINCT FROM NEW.text)::integer,
      enabled=CASE WHEN custom_enabled THEN enabled ELSE NEW.enabled END,
      updated_at=now()
    WHERE default_id=NEW.id AND NOT custom_text;
  END IF;
  PERFORM private.fill_default_phrases(NULL);
  UPDATE private.clip_submissions s SET state='waiting_capacity',finished_at=NULL
    FROM private.clip_processing_consents cc
    WHERE s.channel_id=cc.channel_id AND s.state='needs_trigger_phrases'
      AND EXISTS (SELECT FROM private.clip_trigger_phrases p WHERE p.channel_id=s.channel_id AND p.enabled)
      AND ((s.capture_mode='manual' AND cc.manual_enabled AND cc.revoked_at IS NULL)
        OR (s.capture_mode='scheduled' AND cc.scheduled_enabled AND cc.scheduled_revoked_at IS NULL));
  RETURN NEW;
END;
$$;
CREATE TRIGGER sync_default_changes AFTER INSERT OR UPDATE ON private.default_trigger_phrases
FOR EACH ROW EXECUTE FUNCTION private.sync_default_phrases();
CREATE TRIGGER remove_default_copies BEFORE DELETE ON private.default_trigger_phrases
FOR EACH ROW EXECUTE FUNCTION private.sync_default_phrases();
REVOKE ALL ON FUNCTION private.fill_default_phrases(uuid), private.initialize_channel_phrases(),
  private.sync_default_phrases() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.fill_default_phrases(uuid) TO vpn_sentry;

DELETE FROM private.clip_trigger_phrases;
INSERT INTO private.default_trigger_phrases(text,normalized_text) VALUES
  ('vpn','vpn'),
  ('cadê a vpn agora?','cade a vpn agora'),
  ('ver lá na vpn','ver la na vpn'),
  ('tá na vpn?','ta na vpn'),
  ('tá conectado na vpn','ta conectado na vpn'),
  ('tua vpn tá conectada','tua vpn ta conectada'),
  ('vou ver na vpn','vou ver na vpn'),
  ('pegou na vpn?','pegou na vpn'),
  ('a vpn pegou isso?','a vpn pegou isso');
