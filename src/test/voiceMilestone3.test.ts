import { describe, expect, it, vi } from "vitest";
import { searchVoiceKnowledgeBase } from "../../server/voiceKnowledgeBase";
import { BackendToolRunner } from "../lib/voice/backendTools";

describe("Milestone 3: Per-Page RAG & BackendToolRunner", () => {
  it("boosts active page chunks and handles cross-page queries fast", () => {
    const samePage = searchVoiceKnowledgeBase({
      query: "what languages and features are supported?",
      pageHint: "/services/ai-voice-agents",
    });
    expect(samePage.chunks[0]?.pagePath).toBe("/services/ai-voice-agents");
    expect(samePage.latencyMs).toBeLessThan(50);

    const crossPage = searchVoiceKnowledgeBase({
      query: "whatsapp shop catalog and sales ai sdr",
    });
    const paths = crossPage.chunks.map((c) => c.pagePath);
    expect(paths).toContain("/whatsapp-shop");
    expect(paths).toContain("/services/sales-ai");

    const locationRes = searchVoiceKnowledgeBase({
      query: "where is converse ai located jaipur address",
    });
    expect(locationRes.chunks[0]?.content).toContain("Jaipur");
  });

  it("emits submission_cancelled_by_user when user cancels pending toast", async () => {
    const sendStateEvent = vi.fn();
    const runner = new BackendToolRunner({
      getSessionAuth: () => ({ sessionId: "s1", closeToken: "c1" }),
      sendStateEvent,
      onPendingSubmissionToast: ({ cancel }) => {
        setTimeout(() => cancel(), 20);
      },
    });

    const res = await runner.execute({
      callId: "call-1",
      turnId: "turn-1",
      name: "submit_lead",
      args: { fullName: "Rahul", email: "rahul@example.com" },
    });

    expect(res.ok).toBe(false);
    expect(res.error).toBe("submission_cancelled_by_user");
    expect(sendStateEvent).toHaveBeenCalledWith({
      type: "submission_cancelled_by_user",
      payload: { callId: "call-1" },
    });
  });

  it("notifies S2S when user submits form manually", () => {
    const sendStateEvent = vi.fn();
    const runner = new BackendToolRunner({
      getSessionAuth: () => ({ sessionId: "s1", closeToken: "c1" }),
      sendStateEvent,
    });

    expect(runner.notifyManualSubmit("idem-123")).toBe(true);
    expect(runner.notifyManualSubmit("idem-123")).toBe(false); // Locked while in-flight
    expect(sendStateEvent).toHaveBeenCalledWith({
      type: "form_submitted_manually",
      payload: { idempotencyKey: "idem-123" },
    });
  });
});
