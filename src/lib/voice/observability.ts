import type { VoiceObservabilityMetrics } from "./types";

const EMAIL_REGEX = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE_REGEX = /\+?\d[\d\s-]{8,15}\d/g;

/**
 * Redacts PII (emails and phone numbers) before shipping logs or traces.
 */
export function maskPiiText(input: string): string {
  return input
    .replace(EMAIL_REGEX, "[EMAIL_REDACTED]")
    .replace(PHONE_REGEX, "[PHONE_REDACTED]");
}

export function redactPiiObject(
  obj: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    const lower = k.toLowerCase();
    if (
      lower.includes("email") ||
      lower.includes("phone") ||
      lower.includes("name") ||
      lower === "closetoken"
    ) {
      out[k] = "[REDACTED]";
    } else if (typeof v === "string") {
      out[k] = maskPiiText(v);
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      out[k] = redactPiiObject(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export class VoiceObservabilityTracker {
  private metrics: VoiceObservabilityMetrics;
  private firstAudioWaitStart: number | null = null;

  constructor(sessionId: string) {
    this.metrics = {
      sessionId,
      ttfaMs: null,
      bargeInCount: 0,
      staleToolDiscards: 0,
      reconnectCount: 0,
      rolloverCount: 0,
      nudgeCount: 0,
      audioSecondsTotal: 0,
    };
  }

  markUserTurnEnd(): void {
    this.firstAudioWaitStart = Date.now();
  }

  markFirstAudioReceived(): void {
    if (this.firstAudioWaitStart !== null) {
      this.metrics.ttfaMs = Date.now() - this.firstAudioWaitStart;
      this.firstAudioWaitStart = null;
    }
  }

  increment(
    field:
      | "bargeInCount"
      | "staleToolDiscards"
      | "reconnectCount"
      | "rolloverCount"
      | "nudgeCount",
  ): void {
    this.metrics[field] += 1;
  }

  getSafeSnapshot(audioSecondsTotal: number): VoiceObservabilityMetrics {
    return {
      ...this.metrics,
      audioSecondsTotal: Math.max(0, Math.round(audioSecondsTotal)),
    };
  }
}
