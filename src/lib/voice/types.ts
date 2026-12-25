/**
 * Shared TypeScript types for the pure Speech-to-Speech (S2S) Voice Agent.
 * Designed to be SSR/prerender-safe (no browser globals) and provider-agnostic
 * via VoiceTransportAdapter.
 */

export type VoiceProvider = "gemini-live" | "openai-realtime";

export type VoiceTransportMode = "webrtc" | "websocket" | "text-fallback";

export type VoiceConnectionStatus =
  | "idle"
  | "unlocking"
  | "connecting"
  | "connected"
  | "paused_os_interrupt"
  | "reconnecting"
  | "rolling_over"
  | "text_fallback"
  | "closed"
  | "error";

export type VoiceLocale = "en" | "hinglish";

export interface FormFieldSchema {
  name: string;
  label: string;
  type: "text" | "email" | "tel" | "select" | "textarea" | "date" | "checkbox";
  required?: boolean;
  options?: string[];
  manualLocked?: boolean;
  currentValue?: string;
}

export interface PageContextSnapshot {
  path: string;
  title: string;
  summary: string;
  formId?: string;
  formFields?: FormFieldSchema[];
}

export interface StructuredKVEntities {
  name?: string;
  email?: string;
  phone?: string;
  company?: string;
  serviceInterest?: string;
  budget?: string;
  preferredSlot?: string;
  [key: string]: string | undefined;
}

export interface VoiceSessionHandshakeRequest {
  locale?: VoiceLocale;
  activePage: PageContextSnapshot;
  deviceType?: "mobile" | "desktop";
}

export interface VoiceSessionHandshakeResponse {
  sessionId: string;
  closeToken: string;
  ephemeralToken: string;
  provider: VoiceProvider;
  model: string;
  wsUrl: string;
  expiresAt: number;
  rolloverAt: number;
  dailyMinutesRemaining: number;
  siteIndexSummary: string;
}

export interface VoiceRefreshRequest {
  sessionId: string;
  closeToken: string;
  rollingSummary?: string;
  kvEntities?: StructuredKVEntities;
  activePage?: PageContextSnapshot;
}

export interface VoiceRefreshResponse {
  sessionId: string;
  ephemeralToken: string;
  wsUrl: string;
  expiresAt: number;
  rolloverAt: number;
}

export interface VoiceCloseRequest {
  sessionId: string;
  closeToken: string;
  reason:
    | "user_hangup"
    | "watchdog_cap"
    | "visibility_timeout"
    | "pagehide"
    | "quota_cutoff"
    | "error";
  audioSecondsUsed?: number;
  rollingSummary?: string;
  kvEntities?: StructuredKVEntities;
  transcriptRedacted?: Array<{ role: "user" | "assistant"; text: string }>;
  metrics?: VoiceObservabilityMetrics;
}

export interface VoiceToolCall {
  callId: string;
  turnId: string;
  name: string;
  args: Record<string, unknown>;
}

export interface VoiceToolResult {
  callId: string;
  turnId: string;
  ok: boolean;
  data?: unknown;
  error?: string;
}

export type VoiceStateEventType =
  | "submission_cancelled_by_user"
  | "form_submitted_manually"
  | "silence_nudge"
  | "device_switched"
  | "turn_zero_greeting";

export interface VoiceStateEvent {
  type: VoiceStateEventType;
  payload?: Record<string, unknown>;
}

export interface VoiceTransportCallbacks {
  onStatusChange: (status: VoiceConnectionStatus) => void;
  onAudioOutput: (pcm16Base64: string, sampleRate: number) => void;
  onTranscriptDelta?: (role: "user" | "assistant", text: string, isFinal: boolean) => void;
  onTurnComplete?: () => void;
  onInterrupted?: () => void;
  onToolCall?: (call: VoiceToolCall) => void;
  onError?: (error: Error) => void;
}

/**
 * Thin provider-agnostic adapter boundary.
 * UI, barge-in, watchdog, and form tools talk only to this interface.
 */
export interface VoiceTransportAdapter {
  readonly mode: VoiceTransportMode;
  connect(params: {
    ephemeralToken: string;
    wsUrl: string;
    model: string;
    systemInstruction: string;
    callbacks: VoiceTransportCallbacks;
  }): Promise<void>;
  sendAudio(pcm16Base64: string, turnId: string): void;
  sendAudioStreamEnd(): void;
  sendText(text: string): void;
  sendCancel(audioEndMs?: number): void;
  sendContextUpdate(snapshot: PageContextSnapshot): void;
  sendStateEvent(event: VoiceStateEvent): void;
  sendToolResult(result: VoiceToolResult): void;
  injectTurnZeroGreeting(text: string): void;
  close(): Promise<void>;
}

export interface VoiceObservabilityMetrics {
  sessionId: string;
  ttfaMs: number | null;
  bargeInCount: number;
  staleToolDiscards: number;
  reconnectCount: number;
  rolloverCount: number;
  nudgeCount: number;
  audioSecondsTotal: number;
}
