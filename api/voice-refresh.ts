import type { VercelRequest, VercelResponse } from "@vercel/node";
import { VOICE_CONFIG } from "../src/lib/voice/config.js";
import type { VoiceRefreshRequest, VoiceRefreshResponse } from "../src/lib/voice/types.js";
import { verifyAndTouchVoiceSession } from "../server/voiceStore.js";
import { mintGeminiEphemeralToken } from "./voice-session.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const body = (req.body || {}) as Partial<VoiceRefreshRequest>;
    if (!body.sessionId || !body.closeToken) {
      return res.status(400).json({ error: "sessionId and closeToken are required" });
    }

    const session = await verifyAndTouchVoiceSession(body.sessionId, body.closeToken);
    if (!session) {
      return res.status(401).json({ error: "Invalid or expired voice session" });
    }

    const now = Date.now();
    const expiresAt = now + VOICE_CONFIG.TOKEN_TTL_MS;
    const rolloverAt = now + VOICE_CONFIG.ROLLOVER_TRIGGER_MS;
    const ephemeralToken = await mintGeminiEphemeralToken(expiresAt);

    const response: VoiceRefreshResponse = {
      sessionId: session.sessionId,
      ephemeralToken,
      wsUrl: `${VOICE_CONFIG.GEMINI_WS_BASE}?access_token=${encodeURIComponent(ephemeralToken)}`,
      expiresAt,
      rolloverAt,
    };

    return res.status(200).json(response);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to refresh voice session";
    return res.status(500).json({ error: message });
  }
}
