import { VOICE_CONFIG } from "./config";

/**
 * Synchronously unlocks Web Audio API inside a user gesture (click/tap).
 * Prevents iOS Safari and mobile Chrome from muting audio playback after
 * async /api/voice-session handshakes. SSR-safe.
 */
export function unlockAudioContextSync(
  existingCtx?: AudioContext | null,
): AudioContext | null {
  if (typeof window === "undefined") return null;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtx) return null;

  const ctx =
    existingCtx && existingCtx.state !== "closed"
      ? existingCtx
      : new AudioCtx({ sampleRate: VOICE_CONFIG.OUTPUT_SAMPLE_RATE });

  if (ctx.state === "suspended") {
    void ctx.resume();
  }

  // Play a 1-sample silent buffer synchronously to permanently unlock output
  try {
    const buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // Ignore if already unlocked or restricted
  }

  return ctx;
}

export interface SingleTabLock {
  claim: () => void;
  release: () => void;
}

/**
 * Ensures only one browser tab runs an active mic/S2S session at a time.
 * SSR-safe via typeof window / BroadcastChannel checks.
 */
export function createSingleTabLock(onPreempted: () => void): SingleTabLock {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return { claim: () => {}, release: () => {} };
  }

  const tabId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const channel = new BroadcastChannel(VOICE_CONFIG.BROADCAST_CHANNEL_NAME);
  let active = false;

  channel.onmessage = (ev: MessageEvent<{ type?: string; tabId?: string }>) => {
    if (ev.data?.type === "VOICE_TAB_CLAIM" && ev.data.tabId !== tabId && active) {
      active = false;
      onPreempted();
    }
  };

  return {
    claim: () => {
      active = true;
      channel.postMessage({ type: "VOICE_TAB_CLAIM", tabId });
    },
    release: () => {
      active = false;
      channel.close();
    },
  };
}
