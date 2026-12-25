import { z } from "zod";
import { VOICE_CONFIG } from "./config";
import { voiceFormRegistry } from "./formRegistry";
import {
  formatPhoneChunkedReadback,
  normalizeIndianBudget,
  normalizeSpokenEmail,
  normalizeSpokenPhone,
} from "./normalizer";
import type { VoiceToolCall, VoiceToolResult } from "./types";

const EmailSchema = z.string().email("Invalid email format");
const PhoneSchema = z
  .string()
  .regex(/^\+?\d{10,15}$/, "Phone number must have 10 to 15 digits");
const NonEmptyTextSchema = z.string().trim().min(1, "Value cannot be empty");

export interface ClientToolContext {
  navigate: (path: string) => void;
}

function highlightDomField(fieldNameOrSelector: string): void {
  if (typeof document === "undefined") return;
  const el =
    document.querySelector(`[name="${fieldNameOrSelector}"]`) ||
    document.getElementById(fieldNameOrSelector) ||
    document.querySelector(fieldNameOrSelector);

  if (el instanceof HTMLElement) {
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("ring-2", "ring-primary", "ring-offset-2");
    setTimeout(() => {
      el.classList.remove("ring-2", "ring-primary", "ring-offset-2");
    }, 2200);
  }
}

const FIELD_ALIASES: Record<string, string> = {
  name: "name",
  "full name": "name",
  fullname: "name",
  email: "email",
  "work email": "email",
  "email address": "email",
  phone: "phone",
  "phone number": "phone",
  mobile: "phone",
  "contact number": "phone",
  product: "product",
  service: "product",
  "service of interest": "product",
  serviceinterest: "product",
  subject: "subject",
  message: "message",
  notes: "message",
  "project notes": "message",
  requirements: "message",
  company: "company",
  "company name": "company",
  role: "role",
  industry: "industry",
  teamsize: "teamSize",
  "team size": "teamSize",
  revenue: "revenue",
  region: "region",
  budget: "budget",
  timeline: "timeline",
  tools: "tools",
  calltime: "callTime",
  "preferred call time": "callTime",
  pains: "pains",
  "pain points": "pains",
  depts: "depts",
  departments: "depts",
  aimaturity: "aiMaturity",
  "ai maturity": "aiMaturity",
  datareadiness: "dataReadiness",
  "data readiness": "dataReadiness",
  compliance: "compliance",
  addon: "addon",
  "add-on": "addon",
  demodate: "demoDate",
  "preferred date": "demoDate",
  demotime: "demoTime",
  "preferred time": "demoTime",
  thoughts: "thoughts",
};

function normalizeFieldName(raw: string): string {
  const key = raw.trim().toLowerCase();
  return FIELD_ALIASES[key] || raw.trim();
}

const PRODUCT_VALUE_ALIASES: Record<string, string> = {
  "ai voice agents": "ai-voice-agents",
  "voice agents": "ai-voice-agents",
  "voice agent": "ai-voice-agents",
  "ai agent": "ai-agent",
  "end-to-end agentic automation": "services",
  "end to end agentic automation": "services",
  "agentic ai": "services",
  "agentic automation": "services",
  "conversational ai chatbot": "conversational-ai-chatbot",
  "ai chatbot": "conversational-ai-chatbot",
  chatbot: "conversational-ai-chatbot",
  "whatsapp ai chatbot": "whatsapp-ai-chatbot",
  "whatsapp chatbot": "whatsapp-ai-chatbot",
  "live chat": "live-chat",
  "omni channel": "omni-channel",
  omnichannel: "omni-channel",
  "pre-chat forms": "pre-chat-forms",
  "pre chat forms": "pre-chat-forms",
  "whatsapp marketing": "whatsapp-marketing",
  other: "other",
};

function normalizeSelectValue(raw: string, options?: string[]): string {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (options?.includes(trimmed)) return trimmed;
  if (options?.includes(lower)) return lower;
  const ciMatch = options?.find((o) => o.toLowerCase() === lower);
  if (ciMatch) return ciMatch;
  if (PRODUCT_VALUE_ALIASES[lower]) return PRODUCT_VALUE_ALIASES[lower];
  const slug = lower.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (options?.includes(slug)) return slug;
  if (options?.includes("services") && lower.includes("agentic")) return "services";
  if (options?.includes("ai-voice-agents") && lower.includes("voice")) return "ai-voice-agents";
  if (options?.includes("whatsapp-marketing") && lower.includes("whatsapp") && lower.includes("market")) {
    return "whatsapp-marketing";
  }
  if (options?.includes("whatsapp-ai-chatbot") && lower.includes("whatsapp")) return "whatsapp-ai-chatbot";
  if (options?.includes("omni-channel") && lower.includes("omni")) return "omni-channel";
  if (options?.includes("live-chat") && lower.includes("live chat")) return "live-chat";
  if (options?.includes("pre-chat-forms") && (lower.includes("pre-chat") || lower.includes("pre chat"))) {
    return "pre-chat-forms";
  }
  if (options?.includes("conversational-ai-chatbot") && lower.includes("chatbot")) {
    return "conversational-ai-chatbot";
  }
  if (options?.includes("ai-agent") && lower.includes("ai agent")) return "ai-agent";
  return trimmed;
}

export function executeClientTool(
  call: VoiceToolCall,
  ctx: ClientToolContext,
): VoiceToolResult {
  const { callId, turnId, name, args } = call;

  if (name === "navigate_to") {
    let rawPath = typeof args.path === "string" ? args.path.trim() : "";
    if (rawPath === "/voice-demos") rawPath = "/#voice-demos";
    if (!rawPath.startsWith("/")) {
      return { callId, turnId, ok: false, error: "Invalid route path" };
    }
    const [routePath, hash] = rawPath.split("#");
    ctx.navigate(routePath || "/");
    if (hash && typeof document !== "undefined") {
      let attempts = 0;
      const tryScroll = () => {
        const targetEl = document.getElementById(hash);
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
          return;
        }
        if (attempts < 16) {
          attempts += 1;
          setTimeout(tryScroll, 80);
        }
      };
      setTimeout(tryScroll, 120);
    }
    return { callId, turnId, ok: true, data: { navigatedTo: rawPath } };
  }

  if (name === "highlight_element") {
    const target = typeof args.target === "string" ? args.target.trim() : "";
    if (!target) {
      return { callId, turnId, ok: false, error: "Target selector or field name required" };
    }
    highlightDomField(target);
    return { callId, turnId, ok: true, data: { highlighted: target } };
  }

  if (name === "fill_form_field") {
    const rawFieldName = typeof args.fieldName === "string" ? args.fieldName.trim() : "";
    const fieldName = normalizeFieldName(rawFieldName);
    const rawValue = typeof args.value === "string" ? args.value : String(args.value ?? "");
    const confirmedOverwrite = args.confirmedOverwrite === true;

    if (!fieldName) {
      return { callId, turnId, ok: false, error: "fieldName is required" };
    }

    if (voiceFormRegistry.isManualLocked(fieldName) && !confirmedOverwrite) {
      return {
        callId,
        turnId,
        ok: false,
        error: `Field '${fieldName}' was manually edited by the user. Ask the user for confirmation before overwriting.`,
      };
    }

    const fields = voiceFormRegistry.getFieldsSnapshot();
    const schema = fields?.find((f) => f.name === fieldName);
    const fieldType = schema?.type || "text";

    let normalized = rawValue.trim();
    let validationError: string | null = null;

    if (fieldType === "email" || fieldName.toLowerCase().includes("email")) {
      normalized = normalizeSpokenEmail(rawValue);
      const res = EmailSchema.safeParse(normalized);
      if (!res.success) validationError = res.error.errors[0]?.message || "Invalid email";
    } else if (fieldType === "tel" || fieldName.toLowerCase().includes("phone")) {
      normalized = normalizeSpokenPhone(rawValue);
      const res = PhoneSchema.safeParse(normalized);
      if (!res.success) validationError = res.error.errors[0]?.message || "Invalid phone";
    } else if (fieldName.toLowerCase().includes("budget")) {
      normalized = normalizeIndianBudget(rawValue);
    } else if (fieldType === "select") {
      normalized = normalizeSelectValue(rawValue, schema?.options);
      const res = NonEmptyTextSchema.safeParse(normalized);
      if (!res.success) validationError = res.error.errors[0]?.message || "Empty value";
    } else if (fieldType === "checkbox") {
      const lower = rawValue.trim().toLowerCase();
      normalized = /^(true|yes|haan|ha|ok|okay|yeah|agree|checked|1|confirm)$/.test(lower) ? "true" : "";
    } else {
      const res = NonEmptyTextSchema.safeParse(normalized);
      if (!res.success) validationError = res.error.errors[0]?.message || "Empty value";
    }

    if (validationError) {
      const retries = voiceFormRegistry.incrementVoiceRetry(fieldName);
      if (retries > VOICE_CONFIG.MAX_VOICE_FIELD_RETRIES) {
        highlightDomField(fieldName);
        return {
          callId,
          turnId,
          ok: false,
          error: `MAX_RETRIES_REACHED for '${fieldName}'. Politely ask the user to type it directly in the highlighted field.`,
        };
      }
      return {
        callId,
        turnId,
        ok: false,
        error: `Validation failed for '${fieldName}' (${validationError}). Politely ask the user to clarify.`,
      };
    }

    const applied = voiceFormRegistry.applyFieldValue(fieldName, normalized);
    if (!applied) {
      return {
        callId,
        turnId,
        ok: false,
        error: "No active form on the current page. Navigate to /book-demo or /contact-us first.",
      };
    }

    highlightDomField(fieldName);
    return {
      callId,
      turnId,
      ok: true,
      data: {
        fieldName,
        value: normalized,
        readback:
          fieldType === "tel" || fieldName.toLowerCase().includes("phone")
            ? formatPhoneChunkedReadback(normalized)
            : normalized,
      },
    };
  }

  return { callId, turnId, ok: false, error: `Unknown client tool: ${name}` };
}
