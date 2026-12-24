import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import crypto from "node:crypto";
import { VOICE_CONFIG } from "../src/lib/voice/config.js";

/**
 * Serverless-safe shared state store for Voice Agent endpoints.
 * Uses Supabase when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are configured,
 * with a local-dev fallback map when running single-process locally without DB keys.
 */

export interface StoredVoiceSession {
  sessionId: string;
  ipHash: string;
  closeTokenHash: string;
  createdAt: number;
  lastHeartbeatAt: number;
  expiresAt: number;
  status: "active" | "closed";
  audioSecondsUsed: number;
}

const localSessions = new Map<string, StoredVoiceSession>();
const localRateHits = new Map<string, number[]>();
const localDailySeconds = new Map<string, { day: string; seconds: number }>();
const localIdempotency = new Map<string, { createdAt: number; result: unknown }>();

let cachedSupabase: SupabaseClient | null | undefined;

function getSupabaseAdmin(): SupabaseClient | null {
  if (cachedSupabase !== undefined) return cachedSupabase;
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    cachedSupabase = null;
    return null;
  }
  cachedSupabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedSupabase;
}

export function hashValue(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

function getHmacSecret(): string {
  return (
    process.env.VOICE_SESSION_SECRET ||
    process.env.GEMINI_API_KEY ||
    "converse-ai-dev-fallback-secret"
  );
}

/**
 * Mints a stateless HMAC-SHA256 signed closeToken so verification works
 * across separate Vercel serverless containers even without Redis/Supabase.
 */
export function signCloseToken(sessionId: string, expiresAt: number): string {
  const payload = `${sessionId}.${expiresAt}`;
  const sig = crypto
    .createHmac("sha256", getHmacSecret())
    .update(payload)
    .digest("hex");
  return `${payload}.${sig}`;
}

export function verifySignedCloseToken(
  sessionId: string,
  closeToken: string,
): { valid: boolean; expiresAt?: number } {
  const parts = closeToken.split(".");
  if (parts.length !== 3) return { valid: false };
  const [tokenSid, expStr, sig] = parts;
  if (tokenSid !== sessionId) return { valid: false };
  const expiresAt = Number(expStr);
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) {
    return { valid: false };
  }
  const expectedSig = crypto
    .createHmac("sha256", getHmacSecret())
    .update(`${tokenSid}.${expStr}`)
    .digest("hex");
  if (sig.length !== expectedSig.length) return { valid: false };
  const match = crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig));
  return match ? { valid: true, expiresAt } : { valid: false };
}

export function getClientIp(headers: Record<string, string | string[] | undefined>): string {
  const fwd = headers["x-forwarded-for"];
  const raw = Array.isArray(fwd) ? fwd[0] : fwd;
  if (raw) return raw.split(",")[0].trim();
  const realIp = headers["x-real-ip"];
  return (Array.isArray(realIp) ? realIp[0] : realIp) || "127.0.0.1";
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Checks per-IP handshake rate limit, concurrency cap, and daily audio-minute quota.
 */
export async function checkVoiceSessionLimits(ip: string): Promise<{
  allowed: boolean;
  reason?: string;
  dailyMinutesRemaining: number;
}> {
  const ipHash = hashValue(ip);
  const now = Date.now();
  const day = todayUtc();
  const maxDailySeconds = VOICE_CONFIG.DAILY_AUDIO_MINUTES_PER_IP * 60;

  const sb = getSupabaseAdmin();
  if (sb) {
    // 1. Clean stale heartbeats for this IP and count active concurrent sessions
    const staleCutoff = now - VOICE_CONFIG.HEARTBEAT_TIMEOUT_MS;
    await sb
      .from("voice_sessions")
      .update({ status: "closed" })
      .eq("ip_hash", ipHash)
      .eq("status", "active")
      .lt("last_heartbeat_at", staleCutoff);

    const { count: activeCount } = await sb
      .from("voice_sessions")
      .select("session_id", { count: "exact", head: true })
      .eq("ip_hash", ipHash)
      .eq("status", "active");

    if ((activeCount ?? 0) >= VOICE_CONFIG.MAX_CONCURRENT_SESSIONS_PER_IP) {
      return {
        allowed: false,
        reason: "Too many concurrent voice sessions from this network.",
        dailyMinutesRemaining: 0,
      };
    }

    // 2. Check rate limit (handshakes in last minute)
    const rateCutoff = now - VOICE_CONFIG.RATE_LIMIT_WINDOW_MS;
    const { count: recentCount } = await sb
      .from("voice_sessions")
      .select("session_id", { count: "exact", head: true })
      .eq("ip_hash", ipHash)
      .gte("created_at", rateCutoff);

    if ((recentCount ?? 0) >= VOICE_CONFIG.RATE_LIMIT_MAX_HANDSHAKES_PER_MIN) {
      return {
        allowed: false,
        reason: "Rate limit exceeded. Please wait a moment.",
        dailyMinutesRemaining: 0,
      };
    }

    // 3. Check daily audio-minute quota
    const { data: quotaRow } = await sb
      .from("voice_daily_quotas")
      .select("audio_seconds_used")
      .eq("ip_hash", ipHash)
      .eq("day_utc", day)
      .maybeSingle();

    const used = quotaRow?.audio_seconds_used ?? 0;
    const remainingSec = Math.max(0, maxDailySeconds - used);
    if (remainingSec <= 0) {
      return {
        allowed: false,
        reason: "Daily voice quota reached for this network.",
        dailyMinutesRemaining: 0,
      };
    }

    return {
      allowed: true,
      dailyMinutesRemaining: Math.ceil(remainingSec / 60),
    };
  }

  // Local-dev fallback (single-process)
  const hits = (localRateHits.get(ipHash) || []).filter(
    (t) => now - t < VOICE_CONFIG.RATE_LIMIT_WINDOW_MS,
  );
  if (hits.length >= VOICE_CONFIG.RATE_LIMIT_MAX_HANDSHAKES_PER_MIN) {
    return {
      allowed: false,
      reason: "Rate limit exceeded. Please wait a moment.",
      dailyMinutesRemaining: 0,
    };
  }
  hits.push(now);
  localRateHits.set(ipHash, hits);

  let activeCount = 0;
  for (const s of localSessions.values()) {
    if (s.ipHash === ipHash && s.status === "active") {
      if (now - s.lastHeartbeatAt > VOICE_CONFIG.HEARTBEAT_TIMEOUT_MS) {
        s.status = "closed";
      } else {
        activeCount++;
      }
    }
  }
  if (activeCount >= VOICE_CONFIG.MAX_CONCURRENT_SESSIONS_PER_IP) {
    return {
      allowed: false,
      reason: "Too many concurrent voice sessions.",
      dailyMinutesRemaining: 0,
    };
  }

  const daily = localDailySeconds.get(ipHash);
  const used = daily && daily.day === day ? daily.seconds : 0;
  const remainingSec = Math.max(0, maxDailySeconds - used);
  if (remainingSec <= 0) {
    return {
      allowed: false,
      reason: "Daily voice quota reached.",
      dailyMinutesRemaining: 0,
    };
  }

  return {
    allowed: true,
    dailyMinutesRemaining: Math.ceil(remainingSec / 60),
  };
}

export async function createStoredVoiceSession(params: {
  sessionId: string;
  ip: string;
  closeToken: string;
  expiresAt: number;
}): Promise<void> {
  const now = Date.now();
  const record: StoredVoiceSession = {
    sessionId: params.sessionId,
    ipHash: hashValue(params.ip),
    closeTokenHash: hashValue(params.closeToken),
    createdAt: now,
    lastHeartbeatAt: now,
    expiresAt: params.expiresAt,
    status: "active",
    audioSecondsUsed: 0,
  };

  const sb = getSupabaseAdmin();
  if (sb) {
    await sb.from("voice_sessions").insert({
      session_id: record.sessionId,
      ip_hash: record.ipHash,
      close_token_hash: record.closeTokenHash,
      created_at: record.createdAt,
      last_heartbeat_at: record.lastHeartbeatAt,
      expires_at: record.expiresAt,
      status: record.status,
      audio_seconds_used: 0,
    });
    return;
  }

  localSessions.set(record.sessionId, record);
}

export async function verifyAndTouchVoiceSession(
  sessionId: string,
  closeToken: string,
): Promise<StoredVoiceSession | null> {
  const signed = verifySignedCloseToken(sessionId, closeToken);
  const tokenHash = hashValue(closeToken);
  const now = Date.now();

  const sb = getSupabaseAdmin();
  if (sb) {
    const { data } = await sb
      .from("voice_sessions")
      .select("*")
      .eq("session_id", sessionId)
      .eq("close_token_hash", tokenHash)
      .eq("status", "active")
      .maybeSingle();

    if (data) {
      await sb
        .from("voice_sessions")
        .update({ last_heartbeat_at: now })
        .eq("session_id", sessionId);

      return {
        sessionId: data.session_id,
        ipHash: data.ip_hash,
        closeTokenHash: data.close_token_hash,
        createdAt: data.created_at,
        lastHeartbeatAt: now,
        expiresAt: data.expires_at,
        status: data.status,
        audioSecondsUsed: data.audio_seconds_used ?? 0,
      };
    }
  }

  const s = localSessions.get(sessionId);
  if (s && s.closeTokenHash === tokenHash && s.status === "active") {
    s.lastHeartbeatAt = now;
    return s;
  }

  // Stateless fallback across Vercel serverless function containers
  if (signed.valid && signed.expiresAt) {
    return {
      sessionId,
      ipHash: "",
      closeTokenHash: tokenHash,
      createdAt: now,
      lastHeartbeatAt: now,
      expiresAt: signed.expiresAt,
      status: "active",
      audioSecondsUsed: 0,
    };
  }

  return null;
}

export async function closeStoredVoiceSession(params: {
  sessionId: string;
  closeToken: string;
  audioSecondsUsed?: number;
  rollingSummary?: string;
  kvEntities?: Record<string, unknown>;
  transcriptRedacted?: Array<{ role: string; text: string }>;
  metrics?: Record<string, unknown>;
}): Promise<boolean> {
  const signed = verifySignedCloseToken(params.sessionId, params.closeToken);
  const tokenHash = hashValue(params.closeToken);
  const seconds = Math.max(0, Math.round(params.audioSecondsUsed ?? 0));
  const day = todayUtc();

  const sb = getSupabaseAdmin();
  if (sb) {
    const { data } = await sb
      .from("voice_sessions")
      .select("ip_hash, status")
      .eq("session_id", params.sessionId)
      .eq("close_token_hash", tokenHash)
      .maybeSingle();

    if (data) {
      await sb
        .from("voice_sessions")
        .update({
          status: "closed",
          audio_seconds_used: seconds,
          ...(params.rollingSummary ? { rolling_summary: params.rollingSummary } : {}),
          ...(params.kvEntities ? { kv_entities: params.kvEntities } : {}),
          ...(params.transcriptRedacted ? { transcript_redacted: params.transcriptRedacted } : {}),
          ...(params.metrics ? { metrics: params.metrics } : {}),
        })
        .eq("session_id", params.sessionId);

      if (seconds > 0) {
        const { data: existingQuota } = await sb
          .from("voice_daily_quotas")
          .select("audio_seconds_used")
          .eq("ip_hash", data.ip_hash)
          .eq("day_utc", day)
          .maybeSingle();

        const nextSeconds = (existingQuota?.audio_seconds_used ?? 0) + seconds;
        await sb.from("voice_daily_quotas").upsert({
          ip_hash: data.ip_hash,
          day_utc: day,
          audio_seconds_used: nextSeconds,
        });
      }
      return true;
    }
  }

  const s = localSessions.get(params.sessionId);
  if (s && s.closeTokenHash === tokenHash) {
    s.status = "closed";
    s.audioSecondsUsed = seconds;

    if (seconds > 0) {
      const prev = localDailySeconds.get(s.ipHash);
      const base = prev && prev.day === day ? prev.seconds : 0;
      localDailySeconds.set(s.ipHash, { day, seconds: base + seconds });
    }
    return true;
  }

  // Stateless HMAC fallback across separate Vercel serverless containers
  return signed.valid;
}

/**
 * Server-side idempotency guard shared by both native form submit and voice submit_lead.
 */
export async function checkAndClaimIdempotencyKey<T>(
  key: string,
  compute: () => Promise<T>,
): Promise<{ deduplicated: boolean; result: T }> {
  const sb = getSupabaseAdmin();
  if (sb) {
    const { data: existing } = await sb
      .from("voice_idempotency_keys")
      .select("response_json")
      .eq("idempotency_key", key)
      .maybeSingle();

    if (existing) {
      return { deduplicated: true, result: existing.response_json as T };
    }

    const result = await compute();
    await sb.from("voice_idempotency_keys").upsert({
      idempotency_key: key,
      response_json: result,
      created_at: Date.now(),
    });
    return { deduplicated: false, result };
  }

  const cached = localIdempotency.get(key);
  if (cached) {
    return { deduplicated: true, result: cached.result as T };
  }
  const result = await compute();
  localIdempotency.set(key, { createdAt: Date.now(), result });
  return { deduplicated: false, result };
}
