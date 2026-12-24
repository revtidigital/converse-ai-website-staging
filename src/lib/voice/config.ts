/**
 * Central configuration for the Gemini Multimodal Live S2S Voice Agent.
 * All timings, thresholds, and limits are tuned for real-world mobile + desktop traffic.
 */

export const VOICE_CONFIG = {
  // Provider & Model
  PROVIDER: "gemini-live" as const,
  GEMINI_LIVE_MODEL: "models/gemini-2.5-flash-native-audio-preview-12-2025",
  GEMINI_WS_BASE:
    "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained",

  // Audio Format (Gemini Live expects 16kHz PCM16 mono input, outputs 24kHz PCM16)
  INPUT_SAMPLE_RATE: 16000,
  OUTPUT_SAMPLE_RATE: 24000,

  // Barge-In & Speakerphone Self-Echo Guard
  BARGE_IN_MIN_SPEECH_MS: 350,
  VAD_BASE_ENERGY_THRESHOLD: 0.012, // Balanced: captures headset voice clearly, ignores distant room chatter
  VAD_AGENT_SPEAKING_ENERGY_THRESHOLD: 0.065, // High threshold during playback to prevent self-cut
  PLAYBACK_TAIL_GATE_MS: 250, // Ignore mic echo 250ms after agent finishes speaking
  DUCKING_DURATION_MS: 200, // Lower agent volume for 200ms before hard flush
  DUCKING_GAIN: 0.2,

  // 18-Second Silence Watchdog
  WATCHDOG_IDLE_MS: 18_000,
  WATCHDOG_MAX_NUDGES: 2,

  // Form-Fill Retries
  MAX_VOICE_FIELD_RETRIES: 2,

  // Unlimited Talk Time: Seamless Turn-Boundary Rollover (no 12-min hard cutoff)
  TOKEN_TTL_MS: 15 * 60 * 1000, // 15 min ephemeral token lifetime
  ROLLOVER_TRIGGER_MS: 12 * 60 * 1000, // Schedule turn-boundary rollover at 12 min
  HEARTBEAT_INTERVAL_MS: 25_000,
  HEARTBEAT_TIMEOUT_MS: 90_000,

  // Tab Visibility & Zombie Cleanup
  VISIBILITY_GRACE_MS: 45_000, // 45s grace when user switches tab to copy email/phone
  BROADCAST_CHANNEL_NAME: "converse_voice_single_tab_lock",

  // Backend Quotas & Guardrails (Unlimited UX, protected backend)
  RATE_LIMIT_WINDOW_MS: 60_000,
  RATE_LIMIT_MAX_HANDSHAKES_PER_MIN: 10,
  MAX_CONCURRENT_SESSIONS_PER_IP: 2,
  DAILY_AUDIO_MINUTES_PER_IP: 120,
  TOOL_TIMEOUT_MS: 8_000,
} as const;
