import type { StructuredKVEntities } from "./types";

/**
 * Dual Memory Manager for unlimited-duration S2S calls:
 * 1. Rolling prose summary (bounded length so token cost & latency stay flat)
 * 2. Immutable Structured KV Entities store (exact facts like email/phone/budget never drift)
 */
export class DualMemoryManager {
  private proseTurns: string[] = [];
  private rollingSummary = "";
  private kvEntities: StructuredKVEntities = {};
  private readonly maxRawTurns = 8;

  addTurn(role: "user" | "assistant", text: string): void {
    const clean = text.trim();
    if (!clean) return;
    this.proseTurns.push(`${role === "user" ? "U" : "A"}: ${clean}`);
    if (this.proseTurns.length > this.maxRawTurns) {
      const overflow = this.proseTurns.splice(0, this.proseTurns.length - this.maxRawTurns);
      const compact = overflow.map((t) => t.slice(0, 120)).join(" | ");
      this.rollingSummary = [this.rollingSummary, compact]
        .filter(Boolean)
        .join(" / ")
        .slice(-1200);
    }
  }

  setEntity(key: keyof StructuredKVEntities | string, value: string): void {
    const clean = value.trim();
    if (!clean) return;
    this.kvEntities[key] = clean;
  }

  getEntities(): StructuredKVEntities {
    return { ...this.kvEntities };
  }

  getRollingSummary(): string {
    const recent = this.proseTurns.join(" | ");
    return [this.rollingSummary, recent].filter(Boolean).join(" || ").slice(-1600);
  }

  reset(): void {
    this.proseTurns = [];
    this.rollingSummary = "";
    this.kvEntities = {};
  }
}
