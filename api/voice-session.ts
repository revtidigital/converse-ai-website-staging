import type { VercelRequest, VercelResponse } from "@vercel/node";
import crypto from "node:crypto";
import { VOICE_CONFIG } from "../src/lib/voice/config.js";
import type {
  VoiceSessionHandshakeRequest,
  VoiceSessionHandshakeResponse,
} from "../src/lib/voice/types.js";
import {
  checkVoiceSessionLimits,
  createStoredVoiceSession,
  getClientIp,
  signCloseToken,
} from "../server/voiceStore.js";

function isOriginAllowed(req: VercelRequest): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // Same-origin / server-to-server
  const allowed = (
    process.env.VOICE_ALLOWED_ORIGINS ||
    "https://theconverseai.com,https://www.theconverseai.com,https://staging.theconverseai.com,http://localhost:5173,http://localhost:8080,http://127.0.0.1:5173"
  )
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  return allowed.some((prefix) => origin.startsWith(prefix)) || origin.endsWith(".vercel.app");
}

export async function mintGeminiEphemeralToken(expiresAtMs: number): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }

  const expireTime = new Date(expiresAtMs).toISOString();
  const newSessionExpireTime = new Date(Date.now() + 2 * 60 * 1000).toISOString();

  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1alpha/auth_tokens?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        uses: 1,
        expireTime,
        newSessionExpireTime,
      }),
    },
  );

  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`Gemini auth_tokens failed (${resp.status}): ${errText}`);
  }

  const data = (await resp.json()) as { name?: string };
  if (!data.name) {
    throw new Error("Gemini auth_tokens response missing token name.");
  }
  return data.name;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!isOriginAllowed(req)) {
    return res.status(403).json({ error: "Origin not allowed" });
  }

  try {
    const ip = getClientIp(req.headers);
    const limitCheck = await checkVoiceSessionLimits(ip);
    if (!limitCheck.allowed) {
      return res.status(429).json({ error: limitCheck.reason || "Rate limit exceeded" });
    }

    const body = (req.body || {}) as Partial<VoiceSessionHandshakeRequest>;
    const now = Date.now();
    const expiresAt = now + VOICE_CONFIG.TOKEN_TTL_MS;
    const rolloverAt = now + VOICE_CONFIG.ROLLOVER_TRIGGER_MS;

    const ephemeralToken = await mintGeminiEphemeralToken(expiresAt);
    const sessionId = crypto.randomUUID();
    const closeToken = signCloseToken(sessionId, expiresAt);

    await createStoredVoiceSession({
      sessionId,
      ip,
      closeToken,
      expiresAt,
    });

    const response: VoiceSessionHandshakeResponse = {
      sessionId,
      closeToken,
      ephemeralToken,
      provider: VOICE_CONFIG.PROVIDER,
      model: VOICE_CONFIG.GEMINI_LIVE_MODEL,
      wsUrl: `${VOICE_CONFIG.GEMINI_WS_BASE}?access_token=${encodeURIComponent(ephemeralToken)}`,
      expiresAt,
      rolloverAt,
      dailyMinutesRemaining: limitCheck.dailyMinutesRemaining,
      siteIndexSummary: body.activePage
        ? `Active page: ${body.activePage.path} (${body.activePage.title})`
        : "",
    };

    return res.status(200).json(response);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to start voice session";
    return res.status(500).json({ error: message });
  }
}
