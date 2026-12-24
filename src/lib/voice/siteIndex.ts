import type { FormFieldSchema, PageContextSnapshot } from "./types";

interface RouteMeta {
  title: string;
  summary: string;
  formId?: string;
  formFields?: FormFieldSchema[];
}

export const PRODUCT_DROPDOWN_OPTIONS = [
  "ai-voice-agents",
  "ai-agent",
  "services",
  "conversational-ai-chatbot",
  "whatsapp-ai-chatbot",
  "live-chat",
  "omni-channel",
  "pre-chat-forms",
  "whatsapp-marketing",
  "other",
];

const BOOK_DEMO_FIELDS: FormFieldSchema[] = [
  { name: "name", label: "Full Name", type: "text", required: true },
  { name: "email", label: "Work Email", type: "email", required: true },
  { name: "phone", label: "Phone Number", type: "tel", required: true },
  {
    name: "product",
    label: "Service of Interest",
    type: "select",
    required: false,
    options: PRODUCT_DROPDOWN_OPTIONS,
  },
  { name: "message", label: "Project Notes", type: "textarea", required: false },
];

const CONTACT_FIELDS: FormFieldSchema[] = [
  { name: "name", label: "Full Name", type: "text", required: true },
  { name: "email", label: "Email Address", type: "email", required: true },
  { name: "phone", label: "Phone Number", type: "tel", required: false },
  {
    name: "product",
    label: "Select Product",
    type: "select",
    required: true,
    options: PRODUCT_DROPDOWN_OPTIONS,
  },
  { name: "subject", label: "Subject", type: "text", required: false },
  { name: "message", label: "Message", type: "textarea", required: true },
];

const ROUTE_META_MAP: Record<string, RouteMeta> = {
  "/": {
    title: "Converse AI — Home",
    summary:
      "Founded 2021 by Revti Digital (HQ: Jaipur, India; serving India & US). Managed AI Voice Agents, WhatsApp AI Chatbots, OmniChannel Support, and Agentic Automation. 100+ AI systems built, 50+ businesses, 500+ integrations, Meta Tech Provider Partner, GDPR/CCPA/DPDP compliant.",
    formId: "hero-callback-form",
    formFields: [
      { name: "name", label: "Name", type: "text", required: true },
      { name: "phone", label: "Phone Number", type: "tel", required: true },
      { name: "email", label: "Work Email", type: "email", required: true },
      { name: "message", label: "Comment", type: "textarea", required: false },
    ],
  },
  "/pre-chat-forms": {
    title: "Pre-Chat Forms",
    summary: "Collect visitor details and intent before live chat or bot handoff.",
  },
  "/agent-capacity": {
    title: "Agent Capacity",
    summary: "Manage concurrent chat limits and workload balancing across support agents.",
  },
  "/private-notes": {
    title: "Private Notes",
    summary: "Internal team-only notes and @mentions inside customer conversations.",
  },
  "/live-view": {
    title: "Live View",
    summary: "Real-time dashboard of active website visitors and live conversations.",
  },
  "/teams": {
    title: "Teams",
    summary: "Organize support and sales agents into routed department teams.",
  },
  "/agent-reports": {
    title: "Agent Reports",
    summary: "Per-agent response time, resolution rate, and productivity metrics.",
  },
  "/csat-report": {
    title: "CSAT Report",
    summary: "Customer satisfaction ratings and post-chat feedback analytics.",
  },
  "/team-reports": {
    title: "Team Reports",
    summary: "Department-level SLA, queue, and resolution performance reports.",
  },
  "/inbox-reports": {
    title: "Inbox Reports",
    summary: "Channel-wise volume, peak hours, and conversation trend analytics.",
  },
  "/terms-and-conditions": {
    title: "Terms & Conditions",
    summary: "Converse AI service terms, usage policies, and legal agreements.",
  },
  "/privacy-policy": {
    title: "Privacy Policy",
    summary: "GDPR, CCPA, and India DPDP data handling and privacy commitments.",
  },
  "/about-us": {
    title: "About Converse AI",
    summary: "Company mission, leadership, and AI engineering capabilities.",
  },
  "/services": {
    title: "AI Services Overview",
    summary:
      "Full suite: AI Voice Agents, Agentic Automation, AI Integration, Custom AI Agents, Knowledge Intelligence, Sales AI, and AI Strategy Audit.",
  },
  "/services/ai-voice-agents": {
    title: "AI Voice Agents",
    summary:
      "24/7 multilingual inbound/outbound voice agents (Hindi, Hinglish, English) for support, qualification, and appointment booking.",
  },
  "/services/agentic-automation": {
    title: "Agentic Automation",
    summary: "End-to-end workflow automation across CRM, ERP, email, and ticketing systems.",
  },
  "/services/ai-integration": {
    title: "AI Integration",
    summary: "Integrating LLMs, RAG, and voice/chat agents into existing enterprise stacks.",
  },
  "/services/custom-ai-agents": {
    title: "Custom AI Agents",
    summary:
      "Bespoke domain-trained autonomous agents built for specific business processes (production in 4-8 weeks; clients own 100% of the IP, code, prompts, and data).",
  },
  "/services/knowledge-intelligence": {
    title: "Knowledge Intelligence",
    summary: "Enterprise RAG, semantic search, and internal knowledge copilots.",
  },
  "/services/sales-ai": {
    title: "Sales AI",
    summary: "AI SDRs, lead qualification, follow-ups, and pipeline acceleration.",
  },
  "/services/ai-strategy-audit": {
    title: "AI Strategy Audit",
    summary: "ROI-focused AI readiness assessment and automation roadmap.",
  },
  "/chatbot": {
    title: "AI Chatbot",
    summary: "Website AI chatbot with lead capture, RAG answers, and human handoff.",
  },
  "/live-chat": {
    title: "Live Chat",
    summary: "Real-time agent inbox, live visitor monitoring, and team collaboration.",
  },
  "/omni-channel": {
    title: "OmniChannel Inbox",
    summary: "Unified inbox across WhatsApp, Web Chat, Email, and Voice.",
  },
  "/whatsapp-ai-chatbot": {
    title: "WhatsApp AI Chatbot",
    summary: "Official WhatsApp Business API AI bot for support, catalogs, and bookings.",
  },
  "/whatsapp-shop": {
    title: "WhatsApp Shop",
    summary: "Conversational commerce and in-chat product checkout on WhatsApp.",
  },
  "/whatsapp-marketing": {
    title: "WhatsApp Marketing",
    summary: "Segmented broadcasts, drip campaigns, and click-to-WhatsApp automation.",
  },
  "/pricing": {
    title: "Pricing",
    summary: "Transparent plans for SMBs and custom enterprise deployments.",
  },
  "/case-studies": {
    title: "Case Studies",
    summary:
      "Verified client ROI stories across healthcare, real estate, e-commerce, and SaaS (e.g., StyleMart India retail WhatsApp AI: first-response time dropped from 6 hours to under 30 seconds, 80% queries automated, 61% open rate).",
  },
  "/blog": {
    title: "Converse AI Blog",
    summary:
      "Official blog at https://blog.theconverseai.com featuring articles on agentic AI, WhatsApp automation, AI voice agents, and enterprise AI workflows.",
  },
  "/book-demo": {
    title: "Book a Free Demo",
    summary: "Schedule a live personalized demo of Converse AI.",
    formId: "book-demo-form",
    formFields: BOOK_DEMO_FIELDS,
  },
  "/contact-us": {
    title: "Contact Us",
    summary:
      "Office: F-21, Madhuban Colony, Barkat Nagar, Tonk Phatak, Jaipur, Rajasthan 302015. Phone: +91-9982323333, +91-7023084065. Email: contact@theconverseai.com, himanshu@theconverseai.com. Hours: Mon-Sat 10:00 AM - 7:00 PM IST.",
    formId: "contact-us-form",
    formFields: CONTACT_FIELDS,
  },
  "/solutions/ai-for-smb": {
    title: "AI for SMBs",
    summary: "Turnkey AI voice and chat automation tailored for growing businesses.",
    formId: "smb-pdf-form",
    formFields: [{ name: "email", label: "Work Email", type: "email", required: true }],
  },
  "/ai-audit-intake": {
    title: "AI Readiness Audit Intake",
    summary: "3-Week AI Strategy & Readiness Audit intake questionnaire.",
    formId: "ai-audit-intake-form",
    formFields: [
      { name: "name", label: "Full Name", type: "text", required: true },
      { name: "email", label: "Work Email", type: "email", required: true },
      { name: "phone", label: "Phone Number", type: "tel", required: false },
      { name: "company", label: "Company Name", type: "text", required: true },
      { name: "role", label: "Your Role", type: "text", required: false },
      { name: "industry", label: "Industry", type: "select", required: false },
      { name: "teamSize", label: "Team Size", type: "select", required: false },
      { name: "budget", label: "Budget Band", type: "select", required: false },
      { name: "timeline", label: "Timeline", type: "select", required: false },
      { name: "notes", label: "Notes", type: "textarea", required: false },
    ],
  },
};

/**
 * Compact Header-to-Footer index injected once at session start (low token cost).
 */
export function buildCompactSiteIndex(): string {
  return Object.entries(ROUTE_META_MAP)
    .map(([path, meta]) => `${path}: ${meta.title} — ${meta.summary}`)
    .join("\n");
}

/**
 * Returns a lightweight snapshot for the currently active route (0ms local context).
 * SSR-safe: takes explicit path instead of reading window directly.
 */
export function getPageContextSnapshot(
  pathname: string,
  liveFormFields?: FormFieldSchema[],
): PageContextSnapshot {
  const normalized = pathname === "/" ? "/" : pathname.replace(/\/+$/, "");
  const meta = ROUTE_META_MAP[normalized];

  if (!meta) {
    return {
      path: normalized,
      title: "Converse AI",
      summary: "Converse AI website page.",
      formFields: liveFormFields,
    };
  }

  return {
    path: normalized,
    title: meta.title,
    summary: meta.summary,
    formId: meta.formId,
    formFields: liveFormFields ?? meta.formFields,
  };
}
