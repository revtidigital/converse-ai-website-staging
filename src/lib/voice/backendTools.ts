import type { VoiceStateEvent, VoiceToolCall, VoiceToolResult } from "./types";

export interface BackendToolRunnerOptions {
  getSessionAuth: () => { sessionId: string; closeToken: string } | null;
  sendStateEvent: (event: VoiceStateEvent) => void;
  onPendingSubmissionToast?: (opts: {
    summary: string;
    cancel: () => void;
  }) => void;
}

/**
 * Client-side orchestrator for backend tools (/api/voice-tool).
 * Handles:
 * - Per-turn AbortController cancellation on barge-in (prevents stale responses)
 * - Shared submission lock + 2.5s cancelable pending toast for submit_lead
 */
export class BackendToolRunner {
  private opts: BackendToolRunnerOptions;
  private inflightByTurn = new Map<string, AbortController>();
  private submissionLock = false;
  private pendingTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingCancelFn: (() => void) | null = null;

  constructor(opts: BackendToolRunnerOptions) {
    this.opts = opts;
  }

  abortTurn(turnId: string): void {
    const controller = this.inflightByTurn.get(turnId);
    if (controller) {
      controller.abort();
      this.inflightByTurn.delete(turnId);
    }
  }

  abortAll(): void {
    for (const c of this.inflightByTurn.values()) {
      c.abort();
    }
    this.inflightByTurn.clear();
  }

  /**
   * Called when user clicks the native page Submit button manually while a voice
   * pending toast may be counting down.
   */
  notifyManualSubmit(idempotencyKey: string): boolean {
    if (this.submissionLock) return false;
    this.submissionLock = true;
    if (this.pendingTimer) {
      clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
    this.pendingCancelFn = null;
    this.opts.sendStateEvent({
      type: "form_submitted_manually",
      payload: { idempotencyKey },
    });
    return true;
  }

  releaseSubmissionLock(): void {
    this.submissionLock = false;
  }

  async execute(call: VoiceToolCall): Promise<VoiceToolResult> {
    const auth = this.opts.getSessionAuth();
    if (!auth) {
      return {
        callId: call.callId,
        turnId: call.turnId,
        ok: false,
        error: "Voice session is not active.",
      };
    }

    if (call.name === "submit_lead") {
      return this.executeCancelableSubmit(call, auth);
    }

    const controller = new AbortController();
    this.inflightByTurn.set(call.turnId, controller);

    try {
      const resp = await fetch("/api/voice-tool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          sessionId: auth.sessionId,
          closeToken: auth.closeToken,
          turnId: call.turnId,
          toolName: call.name,
          args: call.args,
        }),
      });

      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        data?: unknown;
        error?: string;
      };

      if (!resp.ok || !json.ok) {
        return {
          callId: call.callId,
          turnId: call.turnId,
          ok: false,
          error: json.error || `Tool failed (${resp.status})`,
        };
      }

      return {
        callId: call.callId,
        turnId: call.turnId,
        ok: true,
        data: json.data,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return {
          callId: call.callId,
          turnId: call.turnId,
          ok: false,
          error: "ABORTED_BY_BARGE_IN",
        };
      }
      return {
        callId: call.callId,
        turnId: call.turnId,
        ok: false,
        error: err instanceof Error ? err.message : "Backend tool request failed",
      };
    } finally {
      this.inflightByTurn.delete(call.turnId);
    }
  }

  private async executeCancelableSubmit(
    call: VoiceToolCall,
    auth: { sessionId: string; closeToken: string },
  ): Promise<VoiceToolResult> {
    if (this.submissionLock) {
      return {
        callId: call.callId,
        turnId: call.turnId,
        ok: false,
        error: "Submission is already in progress.",
      };
    }

    this.submissionLock = true;
    const email = String(call.args.email || "").toLowerCase();
    const idempotencyKey = `lead:${auth.sessionId}:${email}:${Date.now()}`;

    const cancelled = await new Promise<boolean>((resolve) => {
      let settled = false;
      const cancel = () => {
        if (settled) return;
        settled = true;
        if (this.pendingTimer) {
          clearTimeout(this.pendingTimer);
          this.pendingTimer = null;
        }
        this.pendingCancelFn = null;
        resolve(true);
      };
      this.pendingCancelFn = cancel;

      this.opts.onPendingSubmissionToast?.({
        summary: `Submitting for ${String(call.args.fullName || email)}...`,
        cancel,
      });

      this.pendingTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.pendingTimer = null;
        this.pendingCancelFn = null;
        resolve(false);
      }, 2500);
    });

    if (cancelled) {
      this.submissionLock = false;
      this.opts.sendStateEvent({
        type: "submission_cancelled_by_user",
        payload: { callId: call.callId },
      });
      return {
        callId: call.callId,
        turnId: call.turnId,
        ok: false,
        error: "submission_cancelled_by_user",
      };
    }

    try {
      const resp = await fetch("/api/voice-tool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: auth.sessionId,
          closeToken: auth.closeToken,
          turnId: call.turnId,
          toolName: "submit_lead",
          idempotencyKey,
          args: call.args,
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        data?: unknown;
        error?: string;
      };
      if (!resp.ok || !json.ok) {
        return {
          callId: call.callId,
          turnId: call.turnId,
          ok: false,
          error: json.error || "Lead submission failed",
        };
      }
      return {
        callId: call.callId,
        turnId: call.turnId,
        ok: true,
        data: json.data,
      };
    } finally {
      this.submissionLock = false;
    }
  }

  cancelPendingSubmission(): void {
    this.pendingCancelFn?.();
  }
}
