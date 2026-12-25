import type { VercelRequest, VercelResponse } from "@vercel/node";
import { z } from "zod";
import { VOICE_CONFIG } from "../src/lib/voice/config.js";
import { buildCompactSiteIndex } from "../src/lib/voice/siteIndex.js";
import { searchVoiceKnowledgeBase } from "../server/voiceKnowledgeBase.js";
import { bookCalendarSlot, checkCalendarAvailability } from "../server/googleCalendar.js";
import {
  checkAndClaimIdempotencyKey,
  verifyAndTouchVoiceSession,
} from "../server/voiceStore.js";

const VoiceToolRequestSchema = z.object({
  sessionId: z.string().min(1),
  closeToken: z.string().min(1),
  turnId: z.string().min(1),
  toolName: z.enum([
    "search_knowledge_base",
    "reason_and_calculate",
    "submit_lead",
    "check_calendar_availability",
    "book_calendar_slot",
  ]),
  idempotencyKey: z.string().optional(),
  args: z.record(z.unknown()).default({}),
});

const SubmitLeadArgsSchema = z.object({
  fullName: z.string().trim().min(1, "Full name is required"),
  email: z.string().trim().email("Valid email is required"),
  phone: z.string().trim().optional().default(""),
  company: z.string().trim().optional().default(""),
  serviceInterest: z.string().trim().optional().default(""),
  preferredDate: z.string().trim().optional().default(""),
  message: z.string().trim().optional().default(""),
  formSource: z.string().trim().optional().default("Voice Assistant - S2S"),
});

async function runReasoningModel(
  query: string,
  context: string,
  fallbackText: string,
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return fallbackText;
  }

  const siteIndex = buildCompactSiteIndex();
  const prompt = [
    "You are Converse AI's helpful, factual website assistant. Answer using ONLY the Website Map and Retrieved Knowledge Base Context below.",
    "Never answer general out-of-context topics (coding, weather, recipes, stocks, politics); politely decline and redirect to Converse AI.",
    "Be clear and concise (2-4 sentences). If pricing or custom setup is needed, offer to book a demo at /book-demo or contact +91-9982323333 / contact@theconverseai.com.",
    `Website Map:\n${siteIndex}`,
    `Retrieved Knowledge Base Context:\n${context}`,
    `Question:\n${query}`,
  ].join("\n\n");

  const models = ["gemini-3.5-flash-lite", "gemini-3.5-flash"];
  for (const model of models) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), Math.max(VOICE_CONFIG.TOOL_TIMEOUT_MS, 12_000));
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          apiKey,
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: 1200,
              thinkingConfig: { thinkingLevel: "minimal" },
            },
          }),
        },
      );

      if (!resp.ok) continue;
      const json = (await resp.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (text) return text;
    } catch {
      // Try next fallback model
    } finally {
      clearTimeout(timeout);
    }
  }

  return fallbackText;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const parsed = VoiceToolRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid voice tool request",
        details: parsed.error.flatten(),
      });
    }

    const { sessionId, closeToken, turnId, toolName, idempotencyKey, args } = parsed.data;
    const isTextFallback =
      sessionId === "text-fallback" &&
      closeToken === "text-fallback" &&
      (toolName === "search_knowledge_base" || toolName === "reason_and_calculate");
    if (!isTextFallback) {
      const session = await verifyAndTouchVoiceSession(sessionId, closeToken);
      if (!session) {
        return res.status(401).json({ error: "Invalid or expired voice session" });
      }
    }

    if (toolName === "search_knowledge_base") {
      const query = typeof args.query === "string" ? args.query : "";
      const pageHint = typeof args.page_hint === "string" ? args.page_hint : undefined;
      if (!query.trim()) {
        return res.status(400).json({ error: "query is required" });
      }
      const result = searchVoiceKnowledgeBase({ query, pageHint });
      return res.status(200).json({ ok: true, turnId, data: result });
    }

    if (toolName === "reason_and_calculate") {
      const query = typeof args.query === "string" ? args.query : "";
      const pageHint = typeof args.page_hint === "string" ? args.page_hint : undefined;
      if (!query.trim()) {
        return res.status(400).json({ error: "query is required" });
      }
      const kb = searchVoiceKnowledgeBase({ query, pageHint, limit: 8 });
      const contextText = kb.chunks
        .map((c) => `[${c.pagePath} - ${c.section}]: ${c.content}`)
        .join("\n");
      const fallbackText =
        "I can help with Converse AI's services, AI voice agents, WhatsApp automation, pricing, case studies, and booking a demo. Please visit /book-demo or contact +91-9982323333 / contact@theconverseai.com.";
      const answer = await runReasoningModel(query, contextText, fallbackText);
      return res.status(200).json({ ok: true, turnId, data: { answer } });
    }

    if (toolName === "check_calendar_availability") {
      const date = typeof args.date === "string" ? args.date.trim() : "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return res.status(400).json({ ok: false, turnId, error: "date (YYYY-MM-DD) is required" });
      }
      const availability = await checkCalendarAvailability(date);
      return res.status(200).json({ ok: true, turnId, data: availability });
    }

    if (toolName === "book_calendar_slot") {
      const fullName = typeof args.fullName === "string" ? args.fullName.trim() : "";
      const email = typeof args.email === "string" ? args.email.trim() : "";
      const date = typeof args.date === "string" ? args.date.trim() : "";
      const time = typeof args.time === "string" ? args.time.trim() : "";
      if (!fullName || !email || !date || !time) {
        return res.status(400).json({
          ok: false,
          turnId,
          error: "fullName, email, date (YYYY-MM-DD), and time (HH:MM) are required",
        });
      }
      const booking = await bookCalendarSlot({
        fullName,
        email,
        date,
        time,
        phone: typeof args.phone === "string" ? args.phone.trim() : undefined,
        notes: typeof args.notes === "string" ? args.notes.trim() : undefined,
      });
      return res.status(200).json({ ok: true, turnId, data: booking });
    }

    if (toolName === "submit_lead") {
      const leadCheck = SubmitLeadArgsSchema.safeParse(args);
      if (!leadCheck.success) {
        return res.status(400).json({
          ok: false,
          turnId,
          error: leadCheck.error.errors[0]?.message || "Invalid lead payload",
        });
      }

      const effectiveKey =
        idempotencyKey ||
        `voice:${sessionId}:${leadCheck.data.email.toLowerCase()}:${leadCheck.data.preferredDate}`;

      const { deduplicated, result } = await checkAndClaimIdempotencyKey(
        effectiveKey,
        async () => {
          const zohoMod = await import("./zoho-lead.js");
          let statusCode = 200;
          let jsonBody: unknown = { ok: true };

          const fakeRes = {
            setHeader: () => fakeRes,
            status: (code: number) => {
              statusCode = code;
              return fakeRes;
            },
            json: (data: unknown) => {
              jsonBody = data;
              return fakeRes;
            },
            end: () => fakeRes,
          } as unknown as VercelResponse;

          const fakeReq = {
            method: "POST",
            headers: req.headers,
            body: {
              fullName: leadCheck.data.fullName,
              email: leadCheck.data.email,
              phone: leadCheck.data.phone,
              company: leadCheck.data.company,
              plan: leadCheck.data.serviceInterest,
              demo_date: leadCheck.data.preferredDate,
              message: leadCheck.data.message,
              form_source: leadCheck.data.formSource,
              idempotencyKey: effectiveKey,
            },
          } as unknown as VercelRequest;

          await zohoMod.default(fakeReq, fakeRes);
          return { statusCode, data: jsonBody };
        },
      );

      const statusCode = (result as { statusCode?: number })?.statusCode ?? 200;
      if (statusCode >= 400) {
        return res.status(502).json({
          ok: false,
          turnId,
          deduplicated,
          error: "Lead submission failed",
          data: result,
        });
      }

      return res.status(200).json({
        ok: true,
        turnId,
        deduplicated,
        data: result,
      });
    }

    return res.status(400).json({ error: `Unsupported tool: ${toolName}` });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Backend tool execution failed";
    return res.status(500).json({ ok: false, error: message });
  }
}
