import React, { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { MessageSquare, Send, Sparkles, X } from "lucide-react";

const QUICK_SUGGESTIONS = [
  "What services does Converse AI offer?",
  "Where is Converse AI located?",
  "Show me Case Studies & ROI",
  "How can I book a free demo?",
];

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
}

const ConverseChatbot: React.FC = () => {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome-chat",
      role: "assistant",
      text: "Hi! I'm Converse AI's Chatbot. Ask me anything about our services, pricing, case studies, or booking a demo.",
    },
  ]);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, loading]);

  const sendQuery = async (queryText: string) => {
    const q = queryText.trim();
    if (!q || loading) return;

    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", text: q }]);
    setLoading(true);
    try {
      const resp = await fetch("/api/voice-tool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: "text-fallback",
          closeToken: "text-fallback",
          turnId: `chat-${Date.now()}`,
          toolName: "reason_and_calculate",
          args: { query: q, page_hint: location.pathname },
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        data?: { answer?: string };
        error?: string;
      };
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: json.data?.answer || json.error || "Please try again or book a demo at /book-demo.",
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: "assistant", text: "Connection issue. Please try again." },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q) return;
    setInput("");
    void sendQuery(q);
  };

  return (
    <div className="fixed bottom-20 right-6 z-50 flex flex-col items-end gap-3">
      {open && (
        <div className="flex w-[340px] max-w-[calc(100vw-2.5rem)] flex-col overflow-hidden rounded-2xl border border-violet-500/20 bg-white/95 shadow-2xl backdrop-blur-xl dark:bg-zinc-950/95">
          <div className="flex items-center justify-between bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4" />
              <div>
                <p className="text-sm font-semibold leading-tight">Converse AI Chat</p>
                <p className="text-[11px] text-white/80">Enterprise Assistant</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close chatbot"
              className="rounded-lg p-1 text-white/80 transition hover:bg-white/15 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="max-h-72 min-h-[160px] space-y-2.5 overflow-y-auto px-3.5 py-3">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                    msg.role === "user"
                      ? "rounded-br-sm bg-gradient-to-r from-violet-600 to-purple-600 text-white"
                      : "rounded-bl-sm border border-violet-500/15 bg-violet-50/70 text-foreground dark:bg-zinc-900"
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-bl-sm border border-violet-500/15 bg-violet-50/70 px-3 py-2 text-xs text-muted-foreground dark:bg-zinc-900">
                  Thinking...
                </div>
              </div>
            )}

            {messages.length <= 1 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {QUICK_SUGGESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendQuery(q)}
                    className="rounded-full border border-violet-500/25 bg-violet-500/5 px-2.5 py-1 text-[11px] font-medium text-violet-700 transition hover:bg-violet-500/15 dark:text-violet-300"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>

          <form onSubmit={handleSubmit} className="flex gap-1.5 border-t border-border p-3">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Converse AI anything..."
              className="flex-1 rounded-xl border border-input bg-background px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
            <button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-1.5 text-white disabled:opacity-50"
              aria-label="Send message"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Open Converse AI Chatbot"
        title="Chat with Converse AI"
        className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 to-purple-700 text-white shadow-lg shadow-violet-500/30 transition-transform hover:scale-105"
      >
        <MessageSquare className="h-5 w-5" />
      </button>
    </div>
  );
};

export default ConverseChatbot;
