import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const PAGE_TO_ROUTE = {
  "Index.tsx": "/",
  "AboutUs.tsx": "/about-us",
  "ContactUs.tsx": "/contact-us",
  "BookDemo.tsx": "/book-demo",
  "Blog.tsx": "/blog",
  "CaseStudies.tsx": "/case-studies",
  "AIForSMB.tsx": "/solutions/ai-for-smb",
  "Services.tsx": "/services",
  "AIStrategyAudit.tsx": "/services/ai-strategy-audit",
  "AgenticAutomation.tsx": "/services/agentic-automation",
  "AIIntegration.tsx": "/services/ai-integration",
  "AIVoiceAgents.tsx": "/services/ai-voice-agents",
  "CustomAIAgents.tsx": "/services/custom-ai-agents",
  "KnowledgeIntelligence.tsx": "/services/knowledge-intelligence",
  "SalesAI.tsx": "/services/sales-ai",
  "Chatbot.tsx": "/chatbot",
  "LiveChat.tsx": "/live-chat",
  "PreChatForms.tsx": "/pre-chat-forms",
  "OmniChannel.tsx": "/omni-channel",
  "WhatsAppAIChatbot.tsx": "/whatsapp-ai-chatbot",
  "WhatsAppShop.tsx": "/whatsapp-shop",
  "WhatsAppMarketing.tsx": "/whatsapp-marketing",
  "AgentCapacity.tsx": "/agent-capacity",
  "PrivateNotes.tsx": "/private-notes",
  "LiveView.tsx": "/live-view",
  "Teams.tsx": "/teams",
  "AgentReports.tsx": "/agent-reports",
  "CSATReport.tsx": "/csat-report",
  "TeamReports.tsx": "/team-reports",
  "InboxReports.tsx": "/inbox-reports",
  "TermsAndConditions.tsx": "/terms-and-conditions",
  "PrivacyPolicy.tsx": "/privacy-policy",
  "Pricing.tsx": "/pricing",
  "ThankYou.tsx": "/thank-you",
  "AIAuditIntake.tsx": "/ai-audit-intake",
};

function extractReadableTextFromTsx(source) {
  const withoutImports = source
    .replace(/^import[\s\S]*?;$/gm, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/.*$/gm, " ");

  const fragments = [];

  // 1. Capture JSX text nodes: >some text<
  for (const m of withoutImports.matchAll(/>([^<>{}]+)</g)) {
    const t = m[1].replace(/\s+/g, " ").trim();
    if (t.length >= 3 && !/^[\d\W]+$/.test(t)) {
      fragments.push(t);
    }
  }

  // 2. Capture meaningful string literals in data objects/arrays (title, description, question, answer, etc.)
  for (const m of withoutImports.matchAll(
    /(?:title|subtitle|description|summary|question|answer|label|text|content|heading|quote|name|metric|result|challenge|solution|impact)\s*:\s*["'`]([^"'`\n]{8,500})["'`]/gi,
  )) {
    const t = m[1].replace(/\\n/g, " ").replace(/\s+/g, " ").trim();
    if (t && !t.startsWith("http") && !t.startsWith("/") && !t.includes("className")) {
      fragments.push(t);
    }
  }

  // Deduplicate while preserving order
  return [...new Set(fragments)].join(" ");
}

function chunkText(text, maxChars = 950) {
  const words = text.split(/\s+/).filter(Boolean);
  const chunks = [];
  let buf = "";
  for (const w of words) {
    if (buf.length + w.length + 1 > maxChars && buf.length > 0) {
      chunks.push(buf.trim());
      buf = w;
    } else {
      buf = buf ? `${buf} ${w}` : w;
    }
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks;
}

function extractKeywords(route, label, text) {
  const base = `${route} ${label}`
    .toLowerCase()
    .replace(/[^\w\s-]/g, " ")
    .split(/[\s/-]+/)
    .filter((w) => w.length > 2);

  const freq = new Map();
  for (const w of text.toLowerCase().replace(/[^\w\s]/g, " ").split(/\s+/)) {
    if (w.length > 3) freq.set(w, (freq.get(w) || 0) + 1);
  }
  const topWords = [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([w]) => w);

  return [...new Set([...base, ...topWords])].slice(0, 18);
}

async function run() {
  const generatedChunks = [];

  // 1. llms.txt company positioning & overview
  try {
    const llms = await readFile(path.join(root, "public", "llms.txt"), "utf8");
    chunkText(llms.replace(/\r?\n/g, " "), 950).forEach((content, idx) => {
      generatedChunks.push({
        id: `llms_${idx}`,
        pagePath: "/",
        section: `ConverseAI Overview (${idx + 1})`,
        keywords: extractKeywords("/", "ConverseAI Overview", content),
        content,
      });
    });
  } catch {
    // Optional
  }

  // 2. All pages in src/pages/*.tsx
  const pagesDir = path.join(root, "src", "pages");
  const files = await readdir(pagesDir);
  for (const file of files) {
    const route = PAGE_TO_ROUTE[file];
    if (!route) continue;
    const src = await readFile(path.join(pagesDir, file), "utf8");
    const text = extractReadableTextFromTsx(src);
    if (text.length < 30) continue;

    const label = file.replace(/\.tsx$/, "");
    chunkText(text, 950).forEach((content, idx) => {
      generatedChunks.push({
        id: `${label.toLowerCase()}_${idx}`,
        pagePath: route,
        section: `${label} (Part ${idx + 1})`,
        keywords: extractKeywords(route, label, content),
        content,
      });
    });
  }

  // 3. Header, Footer, CaseStudies, PricingPlans data
  const extraFiles = [
    { file: "src/components/Header.tsx", route: "/", label: "Header Navigation" },
    { file: "src/components/Footer.tsx", route: "/", label: "Footer Contact & Links" },
    { file: "src/data/caseStudies.ts", route: "/case-studies", label: "Case Studies Data" },
    { file: "src/data/pricingPlans.ts", route: "/pricing", label: "Pricing Plans Data" },
  ];

  for (const item of extraFiles) {
    try {
      const src = await readFile(path.join(root, item.file), "utf8");
      const text = extractReadableTextFromTsx(src);
      if (text.length < 20) continue;
      chunkText(text, 950).forEach((content, idx) => {
        generatedChunks.push({
          id: `${item.label.toLowerCase().replace(/\s+/g, "_")}_${idx}`,
          pagePath: item.route,
          section: `${item.label} (Part ${idx + 1})`,
          keywords: extractKeywords(item.route, item.label, content),
          content,
        });
      });
    } catch {
      // Skip if file absent
    }
  }

  const outContent = `/* eslint-disable */\n// Auto-generated by scripts/generate-voice-kb.mjs from full website source.\nexport interface GeneratedKnowledgeChunk {\n  id: string;\n  pagePath: string;\n  section: string;\n  keywords: string[];\n  content: string;\n}\n\nexport const GENERATED_WEBSITE_CHUNKS: GeneratedKnowledgeChunk[] = ${JSON.stringify(
    generatedChunks,
    null,
    2,
  )};\n`;

  await writeFile(
    path.join(root, "server", "voiceKnowledgeData.generated.ts"),
    outContent,
    "utf8",
  );
  console.log(`Generated ${generatedChunks.length} full-website knowledge chunks.`);
}

run();
