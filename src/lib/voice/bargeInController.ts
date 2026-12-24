import { VOICE_CONFIG } from "./config";

export interface BargeInCallbacks {
  onDuckStart: (gain: number) => void;
  onDuckEnd: () => void;
  onBargeInCommit: (audioEndMs: number) => void;
}

/**
 * 2-stage smart barge-in & mobile speakerphone self-echo guard:
 * 1. Raises VAD energy threshold while agent is speaking + 130ms tail-gate.
 * 2. Applies 200ms audio ducking before hard-flushing playback so backchannels
 *    ("hmm", "ok", "haan") don't chop the agent's sentence.
 */
export class BargeInController {
  private callbacks: BargeInCallbacks;
  private isAgentSpeaking = false;
  private playbackStartedAt = 0;
  private lastPlaybackEndedAt = 0;
  private speechStartAt: number | null = null;
  private duckTimer: ReturnType<typeof setTimeout> | null = null;
  private ducking = false;

  constructor(callbacks: BargeInCallbacks) {
    this.callbacks = callbacks;
  }

  setAgentSpeaking(speaking: boolean): void {
    const now = Date.now();
    if (speaking && !this.isAgentSpeaking) {
      this.playbackStartedAt = now;
    } else if (!speaking && this.isAgentSpeaking) {
      this.lastPlaybackEndedAt = now;
      this.resetDucking();
    }
    this.isAgentSpeaking = speaking;
  }

  getActiveEnergyThreshold(): number {
    const now = Date.now();
    const inTailGate =
      !this.isAgentSpeaking &&
      now - this.lastPlaybackEndedAt < VOICE_CONFIG.PLAYBACK_TAIL_GATE_MS;

    return this.isAgentSpeaking || inTailGate
      ? VOICE_CONFIG.VAD_AGENT_SPEAKING_ENERGY_THRESHOLD
      : VOICE_CONFIG.VAD_BASE_ENERGY_THRESHOLD;
  }

  /**
   * Prevents speakerphone self-echo from reaching Gemini Live server VAD
   * while the agent is speaking or within the playback tail-gate window.
   */
  shouldGateOutgoingAudio(rmsEnergy: number): boolean {
    if (this.ducking) return false;
    const now = Date.now();
    const inTailGate =
      !this.isAgentSpeaking &&
      now - this.lastPlaybackEndedAt < VOICE_CONFIG.PLAYBACK_TAIL_GATE_MS;
    if (!this.isAgentSpeaking && !inTailGate) return false;
    return rmsEnergy < VOICE_CONFIG.VAD_AGENT_SPEAKING_ENERGY_THRESHOLD;
  }

  /**
   * Feed RMS energy of the current mic frame (0.0 - 1.0).
   */
  processMicEnergy(rmsEnergy: number): boolean {
    const now = Date.now();
    const threshold = this.getActiveEnergyThreshold();
    const isVoice = rmsEnergy >= threshold;

    if (!isVoice) {
      this.speechStartAt = null;
      return false;
    }

    if (this.speechStartAt === null) {
      this.speechStartAt = now;
    }

    const speechDurationMs = now - this.speechStartAt;

    if (
      this.isAgentSpeaking &&
      !this.ducking &&
      speechDurationMs >= VOICE_CONFIG.BARGE_IN_MIN_SPEECH_MS
    ) {
      this.ducking = true;
      this.callbacks.onDuckStart(VOICE_CONFIG.DUCKING_GAIN);

      if (this.duckTimer) clearTimeout(this.duckTimer);
      this.duckTimer = setTimeout(() => {
        if (this.speechStartAt !== null && this.isAgentSpeaking) {
          const audioEndMs = Math.max(0, Date.now() - this.playbackStartedAt);
          this.isAgentSpeaking = false;
          this.lastPlaybackEndedAt = Date.now();
          this.ducking = false;
          this.callbacks.onBargeInCommit(audioEndMs);
        } else {
          this.resetDucking();
        }
      }, VOICE_CONFIG.DUCKING_DURATION_MS);
    }

    return true;
  }

  private resetDucking(): void {
    if (this.duckTimer) {
      clearTimeout(this.duckTimer);
      this.duckTimer = null;
    }
    if (this.ducking) {
      this.ducking = false;
      this.callbacks.onDuckEnd();
    }
  }

  dispose(): void {
    this.resetDucking();
    this.speechStartAt = null;
  }
}
