import { VOICE_CONFIG } from "./config";
import { GeminiLiveAdapter } from "./geminiLiveAdapter";
import type {
  PageContextSnapshot,
  StructuredKVEntities,
  VoiceConnectionStatus,
  VoiceRefreshResponse,
  VoiceStateEvent,
  VoiceToolResult,
  VoiceTransportAdapter,
  VoiceTransportCallbacks,
} from "./types";

export interface TransportManagerOptions {
  sessionId: string;
  closeToken: string;
  ephemeralToken: string;
  wsUrl: string;
  model: string;
  systemInstruction: string;
  rolloverAt: number;
  callbacks: VoiceTransportCallbacks;
  getRolloverPayload: () => {
    rollingSummary?: string;
    kvEntities?: StructuredKVEntities;
    activePage?: PageContextSnapshot;
  };
  isTurnIdle: () => boolean;
}

/**
 * Manages the active VoiceTransportAdapter with:
 * - Turn-boundary connect-before-disconnect rollover (unlimited talk time)
 * - Wi-Fi <-> 4G auto-reconnect with fresh ephemeral token
 * - Bluetooth devicechange & mobile OS call interrupt listeners
 */
export class VoiceTransportManager {
  private adapter: VoiceTransportAdapter;
  private opts: TransportManagerOptions;
  private rolloverTimer: ReturnType<typeof setTimeout> | null = null;
  private rolloverPending = false;
  private closedManually = false;
  private deviceChangeHandler: (() => void) | null = null;

  constructor(opts: TransportManagerOptions, adapter?: VoiceTransportAdapter) {
    this.opts = opts;
    this.adapter = adapter ?? new GeminiLiveAdapter();
  }

  private makeWrappedCallbacks(ownerAdapter: VoiceTransportAdapter): VoiceTransportCallbacks {
    return {
      ...this.opts.callbacks,
      onStatusChange: (status: VoiceConnectionStatus) => {
        // Ignore late close events from an old adapter replaced during rollover
        if (ownerAdapter !== this.adapter) return;
        this.opts.callbacks.onStatusChange(status);
        if (status === "closed" && !this.closedManually) {
          void this.reconnectWithFreshToken();
        }
      },
      onTurnComplete: () => {
        if (ownerAdapter !== this.adapter) return;
        this.opts.callbacks.onTurnComplete?.();
        if (this.rolloverPending && this.opts.isTurnIdle()) {
          void this.executeConnectBeforeDisconnectRollover();
        }
      },
    };
  }

  async start(): Promise<void> {
    try {
      await this.adapter.connect({
        ephemeralToken: this.opts.ephemeralToken,
        wsUrl: this.opts.wsUrl,
        model: this.opts.model,
        systemInstruction: this.opts.systemInstruction,
        callbacks: this.makeWrappedCallbacks(this.adapter),
      });
    } catch (firstErr) {
      if (this.closedManually) throw firstErr;
      // Retry once with a fresh ephemeral token if initial WebSocket handshake drops transiently
      const refreshResp = await fetch("/api/voice-refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: this.opts.sessionId,
          closeToken: this.opts.closeToken,
        }),
      });
      if (!refreshResp.ok) throw firstErr;
      const refreshed = (await refreshResp.json()) as VoiceRefreshResponse;
      this.opts.ephemeralToken = refreshed.ephemeralToken;
      this.opts.wsUrl = refreshed.wsUrl;
      this.opts.rolloverAt = refreshed.rolloverAt;
      this.adapter = new GeminiLiveAdapter();
      await this.adapter.connect({
        ephemeralToken: this.opts.ephemeralToken,
        wsUrl: this.opts.wsUrl,
        model: this.opts.model,
        systemInstruction: this.opts.systemInstruction,
        callbacks: this.makeWrappedCallbacks(this.adapter),
      });
    }

    this.scheduleRollover(this.opts.rolloverAt);
    this.attachDeviceChangeListener();
  }

  private scheduleRollover(rolloverAt: number): void {
    if (this.rolloverTimer) clearTimeout(this.rolloverTimer);
    const delayMs = Math.max(5_000, rolloverAt - Date.now());
    this.rolloverTimer = setTimeout(() => {
      this.rolloverPending = true;
      if (this.opts.isTurnIdle()) {
        void this.executeConnectBeforeDisconnectRollover();
      }
    }, delayMs);
  }

  private async executeConnectBeforeDisconnectRollover(): Promise<void> {
    if (!this.rolloverPending || this.closedManually) return;
    this.rolloverPending = false;

    try {
      const payload = this.opts.getRolloverPayload();
      const resp = await fetch("/api/voice-refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: this.opts.sessionId,
          closeToken: this.opts.closeToken,
          ...payload,
        }),
      });
      if (!resp.ok) throw new Error(`Refresh failed (${resp.status})`);
      const fresh = (await resp.json()) as VoiceRefreshResponse;

      const nextAdapter = new GeminiLiveAdapter();
      const summaryContext = [
        this.opts.systemInstruction,
        payload.rollingSummary ? `Rolling Summary: ${payload.rollingSummary}` : "",
        payload.kvEntities ? `Confirmed Entities: ${JSON.stringify(payload.kvEntities)}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      await nextAdapter.connect({
        ephemeralToken: fresh.ephemeralToken,
        wsUrl: fresh.wsUrl,
        model: this.opts.model,
        systemInstruction: summaryContext,
        callbacks: this.makeWrappedCallbacks(nextAdapter),
      });

      const oldAdapter = this.adapter;
      this.adapter = nextAdapter;
      await oldAdapter.close();
      this.scheduleRollover(fresh.rolloverAt);
    } catch (err) {
      this.opts.callbacks.onError?.(
        err instanceof Error ? err : new Error("Turn-boundary rollover failed"),
      );
    }
  }

  async reconnectWithFreshToken(): Promise<void> {
    if (this.closedManually) return;
    this.opts.callbacks.onStatusChange("reconnecting");
    try {
      const payload = this.opts.getRolloverPayload();
      const resp = await fetch("/api/voice-refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: this.opts.sessionId,
          closeToken: this.opts.closeToken,
          ...payload,
        }),
      });
      if (!resp.ok) throw new Error(`Reconnect refresh failed (${resp.status})`);
      const fresh = (await resp.json()) as VoiceRefreshResponse;

      const nextAdapter = new GeminiLiveAdapter();
      this.adapter = nextAdapter;
      await nextAdapter.connect({
        ephemeralToken: fresh.ephemeralToken,
        wsUrl: fresh.wsUrl,
        model: this.opts.model,
        systemInstruction: this.opts.systemInstruction,
        callbacks: this.makeWrappedCallbacks(nextAdapter),
      });
      this.scheduleRollover(fresh.rolloverAt);
    } catch (err) {
      this.opts.callbacks.onStatusChange("error");
      this.opts.callbacks.onError?.(
        err instanceof Error ? err : new Error("Auto-reconnect failed"),
      );
    }
  }

  private attachDeviceChangeListener(): void {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.addEventListener) return;
    this.deviceChangeHandler = () => {
      this.sendStateEvent({
        type: "device_switched",
        payload: { timestamp: Date.now() },
      });
    };
    navigator.mediaDevices.addEventListener("devicechange", this.deviceChangeHandler);
  }

  sendAudio(pcm16Base64: string, turnId: string): void {
    this.adapter.sendAudio(pcm16Base64, turnId);
  }

  sendAudioStreamEnd(): void {
    this.adapter.sendAudioStreamEnd();
  }

  sendText(text: string): void {
    this.adapter.sendText(text);
  }

  sendCancel(audioEndMs?: number): void {
    this.adapter.sendCancel(audioEndMs);
  }

  sendContextUpdate(snapshot: PageContextSnapshot): void {
    this.adapter.sendContextUpdate(snapshot);
  }

  sendStateEvent(event: VoiceStateEvent): void {
    this.adapter.sendStateEvent(event);
  }

  sendToolResult(result: VoiceToolResult): void {
    this.adapter.sendToolResult(result);
  }

  injectTurnZeroGreeting(text: string): void {
    this.adapter.injectTurnZeroGreeting(text);
  }

  async close(): Promise<void> {
    this.closedManually = true;
    if (this.rolloverTimer) {
      clearTimeout(this.rolloverTimer);
      this.rolloverTimer = null;
    }
    if (
      this.deviceChangeHandler &&
      typeof navigator !== "undefined" &&
      navigator.mediaDevices?.removeEventListener
    ) {
      navigator.mediaDevices.removeEventListener("devicechange", this.deviceChangeHandler);
    }
    await this.adapter.close();
  }
}

export { VOICE_CONFIG };
