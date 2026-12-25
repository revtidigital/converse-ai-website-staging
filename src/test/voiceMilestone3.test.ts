import { describe, expect, it, vi } from "vitest";
import { searchVoiceKnowledgeBase } from "../../server/voiceKnowledgeBase";
import {
  bookCalendarSlot,
  buildCandidateSlots,
  checkCalendarAvailability,
} from "../../server/googleCalendar";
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

    const caseMetrics = searchVoiceKnowledgeBase({
      query: "share a real case study with metrics",
    });
    expect(caseMetrics.chunks.some((c) => c.pagePath === "/case-studies")).toBe(true);

    const decagonRes = searchVoiceKnowledgeBase({
      query: "difference between dev agency, DIY SaaS like Decagon, and managed model",
    });
    expect(decagonRes.chunks[0]?.id).toBe("positioning-compliance");

    const timelineRes = searchVoiceKnowledgeBase({
      query: "how fast does Agentic Process Automation go live",
    });
    expect(
      timelineRes.chunks.some(
        (c) => c.content.includes("30 days") || c.content.includes("Agentic"),
      ),
    ).toBe(true);

    const clientsRes = searchVoiceKnowledgeBase({
      query: "who are Converse AI's clients and trusted brands",
    });
    expect(clientsRes.chunks[0]?.id).toBe("home-clients");
    expect(clientsRes.chunks[0]?.content).toContain("Tata Motors");
    expect(clientsRes.chunks[0]?.content).toContain("Zuuro");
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

  it("excludes busy ranges from Google Calendar slots and handles unconfigured credentials gracefully", async () => {
    const slots = buildCandidateSlots("2026-12-28", [
      { start: "2026-12-28T10:30:00+05:30", end: "2026-12-28T11:30:00+05:30" },
    ]);
    expect(slots).toContain("10:00");
    expect(slots).not.toContain("10:30");
    expect(slots).not.toContain("11:00");
    expect(slots).toContain("11:30");

    const avail = await checkCalendarAvailability("2026-12-28");
    expect(avail.configured).toBe(false);
    expect(avail.availableSlots).toEqual([]);

    const booked = await bookCalendarSlot({
      fullName: "Test User",
      email: "test@example.com",
      date: "2026-12-28",
      time: "11:30",
    });
    expect(booked.configured).toBe(false);
    expect(booked.booked).toBe(false);
  });
});
