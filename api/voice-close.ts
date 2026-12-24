import type { VercelRequest, VercelResponse } from "@vercel/node";
import type { VoiceCloseRequest } from "../src/lib/voice/types.js";
import { closeStoredVoiceSession } from "../server/voiceStore.js";

/**
 * Supports navigator.sendBeacon() Blob JSON payloads where custom headers cannot be sent.
 * Auth is verified via closeToken inside the request body.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    let parsed: Partial<VoiceCloseRequest> = {};
    if (typeof req.body === "string") {
      parsed = JSON.parse(req.body || "{}") as Partial<VoiceCloseRequest>;
    } else if (req.body && typeof req.body === "object") {
      parsed = req.body as Partial<VoiceCloseRequest>;
    }

    if (!parsed.sessionId || !parsed.closeToken) {
      return res.status(400).json({ error: "sessionId and closeToken are required" });
    }

    const closed = await closeStoredVoiceSession({
      sessionId: parsed.sessionId,
      closeToken: parsed.closeToken,
      audioSecondsUsed: parsed.audioSecondsUsed,
      rollingSummary: parsed.rollingSummary,
      kvEntities: parsed.kvEntities,
      transcriptRedacted: parsed.transcriptRedacted,
      metrics: parsed.metrics as unknown as Record<string, unknown> | undefined,
    });

    if (!closed) {
      return res.status(404).json({ error: "Session not found or token mismatch" });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to close voice session";
    return res.status(500).json({ error: message });
  }
}
