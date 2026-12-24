import { describe, expect, it, vi } from "vitest";
import { executeClientTool } from "../lib/voice/clientTools";
import { voiceFormRegistry } from "../lib/voice/formRegistry";
import {
  formatPhoneChunkedReadback,
  normalizeIndianBudget,
  normalizeSpokenEmail,
  normalizeSpokenPhone,
} from "../lib/voice/normalizer";
import { buildCompactSiteIndex, getPageContextSnapshot } from "../lib/voice/siteIndex";

describe("Milestone 2: Normalizer, Site Index & Client Tools", () => {
  it("normalizes spoken emails cleanly", () => {
    expect(normalizeSpokenEmail("Rahul dot Sharma at the rate gmail dot com")).toBe(
      "rahul.sharma@gmail.com",
    );
    expect(normalizeSpokenEmail("info at converse ai dot in")).toBe("info@converseai.in");
  });

  it("normalizes English and Hinglish spoken phone numbers with double/triple", () => {
    expect(normalizeSpokenPhone("plus nine one nine eight double two 123456")).toBe(
      "+919822123456",
    );
    expect(normalizeSpokenPhone("nau aath triple zero ek do teen char paanch")).toBe(
      "9800012345",
    );
    expect(formatPhoneChunkedReadback("9822123456")).toBe("9822-123-456");
  });

  it("normalizes Indian budget phrases", () => {
    expect(normalizeIndianBudget("pachas hazaar")).toBe("50,000");
    expect(normalizeIndianBudget("do lakh")).toBe("2,00,000");
    expect(normalizeIndianBudget("1.5 crore")).toBe("1,50,00,000");
  });

  it("builds compact site index and per-page snapshots", () => {
    const index = buildCompactSiteIndex();
    expect(index).toContain("/book-demo");
    expect(index).toContain("/services/ai-voice-agents");

    const demoSnap = getPageContextSnapshot("/book-demo/");
    expect(demoSnap.formId).toBe("book-demo-form");
    expect(demoSnap.formFields?.some((f) => f.name === "email")).toBe(true);
  });

  it("enforces manual_locked and max 2 voice retries on fill_form_field", () => {
    const setFieldValue = vi.fn();
    const unregister = voiceFormRegistry.register({
      formId: "test-form",
      getFields: () => [
        { name: "email", label: "Email", type: "email", required: true },
        { name: "phone", label: "Phone", type: "tel", required: true },
      ],
      setFieldValue,
    });

    const nav = vi.fn();

    // 1st & 2nd invalid attempts -> polite clarify, 3rd -> MAX_RETRIES_REACHED
    const r1 = executeClientTool(
      { callId: "1", turnId: "t1", name: "fill_form_field", args: { fieldName: "email", value: "bad" } },
      { navigate: nav },
    );
    expect(r1.ok).toBe(false);
    expect(r1.error).toContain("Validation failed");

    const r2 = executeClientTool(
      { callId: "2", turnId: "t1", name: "fill_form_field", args: { fieldName: "email", value: "bad2" } },
      { navigate: nav },
    );
    expect(r2.ok).toBe(false);

    const r3 = executeClientTool(
      { callId: "3", turnId: "t1", name: "fill_form_field", args: { fieldName: "email", value: "bad3" } },
      { navigate: nav },
    );
    expect(r3.ok).toBe(false);
    expect(r3.error).toContain("MAX_RETRIES_REACHED");

    // Valid phone succeeds with chunked readback
    const rPhone = executeClientTool(
      {
        callId: "4",
        turnId: "t2",
        name: "fill_form_field",
        args: { fieldName: "phone", value: "nine eight double two 123456" },
      },
      { navigate: nav },
    );
    expect(rPhone.ok).toBe(true);
    expect(setFieldValue).toHaveBeenCalledWith("phone", "9822123456");

    // Manual lock blocks overwrite unless confirmedOverwrite=true
    voiceFormRegistry.markManualEdit("phone");
    const lockedRes = executeClientTool(
      {
        callId: "5",
        turnId: "t3",
        name: "fill_form_field",
        args: { fieldName: "phone", value: "9999999999" },
      },
      { navigate: nav },
    );
    expect(lockedRes.ok).toBe(false);
    expect(lockedRes.error).toContain("manually edited");

    unregister();
  });

  it("normalizes dropdown labels to exact SelectItem values", () => {
    const setFieldValue = vi.fn();
    const snap = getPageContextSnapshot("/book-demo");
    const productField = snap.formFields?.find((f) => f.name === "product");
    expect(productField?.options).toContain("whatsapp-ai-chatbot");
    expect(productField?.options).toContain("omni-channel");

    const unregister = voiceFormRegistry.register({
      formId: "dropdown-test",
      getFields: () => snap.formFields || [],
      setFieldValue,
    });

    const res = executeClientTool(
      {
        callId: "6",
        turnId: "t4",
        name: "fill_form_field",
        args: { fieldName: "product", value: "WhatsApp AI Chatbot" },
      },
      { navigate: vi.fn() },
    );
    expect(res.ok).toBe(true);
    expect(setFieldValue).toHaveBeenCalledWith("product", "whatsapp-ai-chatbot");

    const res2 = executeClientTool(
      {
        callId: "7",
        turnId: "t5",
        name: "fill_form_field",
        args: { fieldName: "product", value: "End-to-End Agentic Automation" },
      },
      { navigate: vi.fn() },
    );
    expect(res2.ok).toBe(true);
    expect(setFieldValue).toHaveBeenCalledWith("product", "services");

    const navMock = vi.fn();
    const navRes = executeClientTool(
      {
        callId: "8",
        turnId: "t6",
        name: "navigate_to",
        args: { path: "/#voice-demos" },
      },
      { navigate: navMock },
    );
    expect(navRes.ok).toBe(true);
    expect(navMock).toHaveBeenCalledWith("/");

    unregister();
  });
});
