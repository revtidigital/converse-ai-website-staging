-- Voice Agent session state, daily quotas, idempotency, and PII-masked conversation context
CREATE TABLE IF NOT EXISTS public.voice_sessions (
  session_id TEXT PRIMARY KEY,
  ip_hash TEXT NOT NULL,
  close_token_hash TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  last_heartbeat_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  audio_seconds_used INTEGER NOT NULL DEFAULT 0,
  rolling_summary TEXT,
  kv_entities JSONB,
  transcript_redacted JSONB,
  metrics JSONB
);

CREATE INDEX IF NOT EXISTS idx_voice_sessions_ip_status
  ON public.voice_sessions (ip_hash, status);

CREATE INDEX IF NOT EXISTS idx_voice_sessions_created_at
  ON public.voice_sessions (created_at);

CREATE TABLE IF NOT EXISTS public.voice_daily_quotas (
  ip_hash TEXT NOT NULL,
  day_utc TEXT NOT NULL,
  audio_seconds_used INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ip_hash, day_utc)
);

CREATE TABLE IF NOT EXISTS public.voice_idempotency_keys (
  idempotency_key TEXT PRIMARY KEY,
  response_json JSONB NOT NULL,
  created_at BIGINT NOT NULL
);

-- Restrict direct anon/authenticated client access; server uses service_role key
ALTER TABLE public.voice_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_daily_quotas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_idempotency_keys ENABLE ROW LEVEL SECURITY;
