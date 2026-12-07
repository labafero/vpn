ALTER TABLE private.clip_detections
  DROP CONSTRAINT IF EXISTS clip_detections_source_check;

ALTER TABLE private.clip_detections
  ADD CONSTRAINT clip_detections_source_check
  CHECK (source IN ('captions', 'openai', 'local_whisper'));
