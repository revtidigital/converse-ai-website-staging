import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DualMemoryManager } from "../lib/voice/memoryManager";
import { maskPiiText, redactPiiObject } from "../lib/voice/observability";
import { SilenceWatchdog } from "../lib/voice/watchdog";

describe("Milestone 4: Watchdog, Dual Memory & PII-Safe Observability", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("fires max 2 nudges and pauses when tool or speech is busy", () => {
    const onNudge = vi.fn();
    const onMax = vi.fn();
    const wd = new SilenceWatchdog({ onNudge, onMaxNudgesReached: onMax });

    wd.start();
    wd.setToolBusy(true);
    vi.advanceTimersByTime(25_000);
    expect(onNudge).not.toHaveBeenCalled();

    wd.setToolBusy(false);
    vi.advanceTimersByTime(18_000);
    expect(onNudge).toHaveBeenCalledWith(1);

    vi.advanceTimersByTime(18_000);
    expect(onNudge).toHaveBeenCalledWith(2);

    vi.advanceTimersByTime(18_000);
    expect(onMax).toHaveBeenCalledTimes(1);
    wd.stop();
  });

  it("keeps structured KV entities immutable during rolling prose compression", () => {
    const mem = new DualMemoryManager();
    mem.setEntity("email", "founder@converseai.com");
    mem.setEntity("budget", "2,00,000");

    for (let i = 0; i < 15; i++) {
      mem.addTurn("user", `Long conversation turn number ${i} discussing features.`);
    }

    expect(mem.getEntities()).toEqual({
      email: "founder@converseai.com",
      budget: "2,00,000",
    });
    expect(mem.getRollingSummary().length).toBeLessThanOrEqual(1600);
  });

  it("masks PII in strings and objects before logging", () => {
    const masked = maskPiiText("Call me at +91 9822123456 or rahul@example.com");
    expect(masked).not.toContain("9822123456");
    expect(masked).not.toContain("rahul@example.com");

    const redacted = redactPiiObject({
      fullName: "Rahul",
      email: "rahul@example.com",
      note: "Contact 9822123456",
      ttfaMs: 240,
    });
    expect(redacted.fullName).toBe("[REDACTED]");
    expect(redacted.email).toBe("[REDACTED]");
    expect(redacted.note).toBe("Contact [PHONE_REDACTED]");
    expect(redacted.ttfaMs).toBe(240);
  });
});
