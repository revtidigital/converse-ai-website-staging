import { GENERATED_WEBSITE_CHUNKS } from "./voiceKnowledgeData.generated.js";

/**
 * Per-page partitioned + unified fast RAG index for Converse AI.
 * Combines curated high-signal chunks + auto-extracted full-website chunks (134+ chunks).
 */

export interface KnowledgeChunk {
  id: string;
  pagePath: string;
  section: string;
  keywords: string[];
  content: string;
}

export const VOICE_KB_CHUNKS: KnowledgeChunk[] = [
  {
    id: "home-overview",
    pagePath: "/",
    section: "Platform Overview",
    keywords: ["converse ai", "platform", "overview", "what do you do", "services", "automation"],
    content:
      "Converse AI builds enterprise AI Voice Agents, WhatsApp AI Chatbots, OmniChannel Support Inboxes, and Agentic Workflow Automation. Businesses use Converse AI to automate customer support, qualify leads 24/7, book demos/appointments, and integrate AI into existing CRMs like Zoho, HubSpot, and Salesforce.",
  },
  {
    id: "voice-agents-core",
    pagePath: "/services/ai-voice-agents",
    section: "AI Voice Agents",
    keywords: [
      "voice agent",
      "speech to speech",
      "inbound",
      "outbound",
      "calling",
      "hindi",
      "hinglish",
      "multilingual",
      "accent",
    ],
    content:
      "Converse AI Voice Agents handle inbound and outbound phone/web calls 24/7 in Hindi, Hinglish, Indian English, and global accents with ultra-low latency. Capabilities include instant lead qualification, appointment & demo booking, CRM updates, order tracking, and seamless human escalation.",
  },
  {
    id: "agentic-automation",
    pagePath: "/services/agentic-automation",
    section: "Agentic Automation",
    keywords: ["agentic", "automation", "workflow", "crm", "erp", "email", "tickets", "operations"],
    content:
      "Agentic Automation connects autonomous AI agents directly to your CRM, ERP, email, and ticketing tools to execute multi-step workflows—such as triaging support tickets, updating deal stages, sending personalized follow-ups, and reconciling operational data without manual intervention.",
  },
  {
    id: "ai-integration",
    pagePath: "/services/ai-integration",
    section: "AI Integration",
    keywords: ["integration", "api", "webhook", "zoho", "hubspot", "salesforce", "shopify", "custom stack"],
    content:
      "AI Integration embeds LLMs, voice pipelines, and RAG into your existing software stack via secure REST APIs, webhooks, and enterprise connectors (Zoho CRM, HubSpot, Salesforce, Shopify, WhatsApp Business API, and custom SQL/Supabase backends).",
  },
  {
    id: "custom-ai-agents",
    pagePath: "/services/custom-ai-agents",
    section: "Custom AI Agents",
    keywords: ["custom", "bespoke", "domain", "healthcare", "real estate", "ecommerce", "fintech"],
    content:
      "Custom AI Agents are purpose-built for industry-specific workflows across healthcare, real estate, e-commerce, SaaS, and financial services—trained on your internal SOPs, compliance guardrails, and tone of voice.",
  },
  {
    id: "knowledge-intelligence",
    pagePath: "/services/knowledge-intelligence",
    section: "Knowledge Intelligence",
    keywords: ["rag", "knowledge base", "search", "documents", "pdf", "sop", "copilot"],
    content:
      "Knowledge Intelligence turns scattered PDFs, help docs, Notion pages, and product catalogs into a grounded enterprise RAG engine with semantic search, citations, and zero-hallucination guardrails.",
  },
  {
    id: "sales-ai",
    pagePath: "/services/sales-ai",
    section: "Sales AI",
    keywords: ["sales", "sdr", "leads", "qualification", "follow up", "pipeline", "conversion"],
    content:
      "Sales AI automates inbound lead response in under 5 seconds, qualifies prospects over voice or WhatsApp, handles objections, books calendar slots directly for account executives, and syncs structured notes to your CRM.",
  },
  {
    id: "ai-strategy-audit",
    pagePath: "/services/ai-strategy-audit",
    section: "AI Strategy Audit",
    keywords: ["audit", "strategy", "roi", "roadmap", "assessment", "consulting"],
    content:
      "The AI Strategy Audit evaluates your current customer support, sales, and operational workflows to deliver a prioritized ROI roadmap, build-vs-buy recommendations, and a 30-60-90 day deployment plan.",
  },
  {
    id: "whatsapp-chatbot",
    pagePath: "/whatsapp-ai-chatbot",
    section: "WhatsApp AI Chatbot",
    keywords: ["whatsapp", "chatbot", "meta", "business api", "automated replies", "support"],
    content:
      "Official Meta WhatsApp Business API AI Chatbot that resolves customer queries 24/7, captures leads, sends rich media/PDFs, supports multilingual conversations, and hands off complex cases to live human agents.",
  },
  {
    id: "whatsapp-shop",
    pagePath: "/whatsapp-shop",
    section: "WhatsApp Shop",
    keywords: ["whatsapp shop", "catalog", "ecommerce", "checkout", "orders", "commerce"],
    content:
      "WhatsApp Shop lets customers browse product catalogs, ask AI for recommendations, add items to cart, and complete orders directly inside WhatsApp.",
  },
  {
    id: "whatsapp-marketing",
    pagePath: "/whatsapp-marketing",
    section: "WhatsApp Marketing",
    keywords: ["whatsapp marketing", "broadcast", "campaign", "drip", "retargeting", "ctr"],
    content:
      "WhatsApp Marketing enables segmented broadcast campaigns, automated cart-abandonment nudges, and click-to-WhatsApp ad flows with real-time delivery and conversion tracking.",
  },
  {
    id: "chatbot-livechat-omni",
    pagePath: "/omni-channel",
    section: "Chatbot, Live Chat & OmniChannel",
    keywords: ["chatbot", "live chat", "omnichannel", "inbox", "teams", "csat", "reports"],
    content:
      "Converse AI's OmniChannel suite unifies Website AI Chatbot, Live Chat, WhatsApp, and Email into one shared team inbox—complete with pre-chat forms, agent capacity routing, private notes, live visitor view, CSAT reports, and team analytics.",
  },
  {
    id: "pricing-plans",
    pagePath: "/pricing",
    section: "Pricing & Plans",
    keywords: ["pricing", "cost", "plan", "plans", "price", "smb", "enterprise", "quote"],
    content:
      "Converse AI offers flexible plans tailored for growing SMBs as well as custom enterprise deployments based on call/message volume, channels (Voice, WhatsApp, Web), and CRM integrations. Users can book a free demo or request an AI Strategy Audit for an exact custom quote.",
  },
  {
    id: "case-studies-roi",
    pagePath: "/case-studies",
    section: "Case Studies & ROI",
    keywords: ["case study", "case studies", "roi", "results", "clients", "metrics"],
    content:
      "Converse AI clients have achieved faster lead response times (under 5 seconds), higher demo booking rates, 60-80% L1 support automation, and 24/7 multilingual coverage across India and global markets.",
  },
  {
    id: "book-demo-contact",
    pagePath: "/contact-us",
    section: "Office Location, Contact & Hours",
    keywords: [
      "location",
      "address",
      "office",
      "where",
      "jaipur",
      "rajasthan",
      "india",
      "phone",
      "number",
      "email",
      "hours",
      "timing",
      "contact",
      "book demo",
      "demo",
      "schedule",
    ],
    content:
      "Converse AI's office is located at F-21, Madhuban Colony, Barkat Nagar, Tonk Phatak, Jaipur, Rajasthan 302015, India. Phone: +91-9982323333 and +91-7023084065. Email: contact@theconverseai.com and himanshu@theconverseai.com. Business Hours: Monday to Saturday, 10:00 AM - 7:00 PM IST. Visitors can also book a free demo at /book-demo or ask the Voice Assistant to fill the form.",
  },
  {
    id: "blog-overview",
    pagePath: "/blog",
    section: "Converse AI Blog",
    keywords: ["blog", "articles", "posts", "read", "agentic ai", "whatsapp automation", "guides"],
    content:
      "Converse AI's official blog is hosted at https://blog.theconverseai.com (also accessible via /blog). It publishes in-depth articles and guides on agentic AI, WhatsApp automation, AI voice agents, and AI for mid-market teams.",
  },
  {
    id: "positioning-compliance",
    pagePath: "/",
    section: "Positioning vs Platforms & Compliance",
    keywords: [
      "vapi",
      "wati",
      "sierra",
      "decagon",
      "compare",
      "comparison",
      "managed",
      "gdpr",
      "ccpa",
      "dpdp",
      "compliance",
      "security",
    ],
    content:
      "Unlike DIY software platforms (Vapi, Wati, Sierra, Decagon) where you build and run bots yourself, or dev agencies that hand over code, Converse AI delivers AI agents as a fully managed service (Scope, Build, Deploy, Run & Maintain) with fixed-fee, fixed-timeline delivery and client IP ownership. Converse AI is GDPR-compliant, CCPA-aligned, India DPDP compliant, Meta Tech Provider Partner verified, and never trains models on client data.",
  },
  {
    id: "home-clients",
    pagePath: "/",
    section: "Our Clients & Trusted Brands",
    keywords: [
      "clients",
      "client",
      "brands",
      "customers",
      "trusted",
      "tata motors",
      "zuuro",
      "mapsor",
      "meghaa modi",
      "zapp loans",
      "readiprint",
      "heritage food diary",
      "who uses",
    ],
    content:
      "Converse AI is trusted by 500+ businesses including featured clients on our Home page: Tata Motors, Zuuro, Mapsor Experiential Weddings, Meghaa Modi Design Studio, Zapp Loans, Readiprint Fashions, and Heritage Food Diary.",
  },
  {
    id: "smb-solutions",
    pagePath: "/solutions/ai-for-smb",
    section: "AI for SMBs",
    keywords: ["smb", "small business", "startup", "affordable", "quick setup"],
    content:
      "AI for SMBs provides turnkey voice, WhatsApp, and website chat automation that goes live quickly without needing a large in-house engineering team.",
  },
];

export interface RagSearchResult {
  chunks: Array<{
    id: string;
    pagePath: string;
    section: string;
    content: string;
    score: number;
  }>;
  latencyMs: number;
}

const STOP_WORDS = new Set([
  "what",
  "which",
  "where",
  "when",
  "how",
  "who",
  "are",
  "the",
  "and",
  "for",
  "with",
  "this",
  "that",
  "your",
  "you",
  "can",
  "does",
  "kya",
  "hai",
  "mein",
  "aur",
  "kaise",
]);

const ALL_KB_CHUNKS: KnowledgeChunk[] = [
  ...VOICE_KB_CHUNKS,
  ...GENERATED_WEBSITE_CHUNKS,
];

/**
 * Fast, partitioned per-page + unified RAG lookup (<10ms).
 */
export function searchVoiceKnowledgeBase(params: {
  query: string;
  pageHint?: string;
  limit?: number;
}): RagSearchResult {
  const start = Date.now();
  const limit = Math.max(1, Math.min(5, params.limit ?? 3));
  const q = params.query.toLowerCase().trim();
  const tokens = q
    .replace(/[^\w\s/-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2 && !STOP_WORDS.has(t));

  const normalizedHint = params.pageHint
    ? params.pageHint === "/"
      ? "/"
      : params.pageHint.replace(/\/+$/, "").toLowerCase()
    : undefined;

  const ranked = ALL_KB_CHUNKS.map((chunk) => {
    let score = 0;

    // Strong boost if query is on the hinted page
    if (normalizedHint && chunk.pagePath.toLowerCase() === normalizedHint) {
      score += 15;
    }

    const haystack = `${chunk.section} ${chunk.content}`.toLowerCase();
    for (const kw of chunk.keywords) {
      if (q.includes(kw)) score += 5;
    }
    if (
      chunk.id === "positioning-compliance" &&
      /\b(vapi|wati|sierra|decagon|agency|diy|saas|managed|compare|vs|versus)\b/.test(q)
    ) {
      score += 14;
    }
    if (
      chunk.id === "home-clients" &&
      /\b(client|clients|brand|brands|company|companies|customer|customers|trusted|tata|zuuro|mapsor|zapp|readiprint|heritage)\b/.test(
        q,
      )
    ) {
      score += 14;
    }
    if (
      (chunk.id === "case-studies-roi" || chunk.id.startsWith("case_studies_data")) &&
      /\b(case\s*stud|metrics|roi|results|stylemart)\b/.test(q)
    ) {
      score += 12;
    }
    if (
      (chunk.id === "agentic-automation" || chunk.id === "llms_0") &&
      /\b(agentic|go\s*live|timeline|fast|how\s*long)\b/.test(q)
    ) {
      score += 10;
    }
    for (const token of tokens) {
      if (chunk.keywords.some((kw) => kw.includes(token))) score += 2.5;
      if (haystack.includes(token)) score += 1;
    }

    return {
      id: chunk.id,
      pagePath: chunk.pagePath,
      section: chunk.section,
      content: chunk.content,
      score,
    };
  })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score);

  // Diversify across pages for cross-page queries so one page doesn't monopolize all slots
  const scored: typeof ranked = [];
  const seenPages = new Map<string, number>();
  const maxPerPage = normalizedHint ? limit : 1;

  for (const item of ranked) {
    const count = seenPages.get(item.pagePath) || 0;
    if (count < maxPerPage) {
      scored.push(item);
      seenPages.set(item.pagePath, count + 1);
      if (scored.length >= limit) break;
    }
  }
  if (scored.length < limit) {
    for (const item of ranked) {
      if (!scored.some((s) => s.id === item.id)) {
        scored.push(item);
        if (scored.length >= limit) break;
      }
    }
  }

  // Fallback to platform overview if nothing matched strongly
  if (scored.length === 0) {
    const fallback = VOICE_KB_CHUNKS[0];
    scored.push({
      id: fallback.id,
      pagePath: fallback.pagePath,
      section: fallback.section,
      content: fallback.content,
      score: 1,
    });
  }

  return {
    chunks: scored,
    latencyMs: Date.now() - start,
  };
}
