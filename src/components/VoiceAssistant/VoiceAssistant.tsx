import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  MessageSquare,
  Mic,
  MicOff,
  Pause,
  PhoneOff,
  Play,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { voiceFormRegistry } from "@/lib/voice/formRegistry";
import { buildCompactSiteIndex, getPageContextSnapshot } from "@/lib/voice/siteIndex";
import { useVoiceSession } from "@/lib/voice/useVoiceSession";

const QUICK_SUGGESTIONS = [
  "What services do you offer?",
  "Where is Converse AI located?",
  "Show me Case Studies & ROI",
  "How can I book a free demo?",
];

const VoiceAssistant: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [panelOpen, setPanelOpen] = useState(false);
  const [mode, setMode] = useState<"voice" | "chat">("chat");
  const [textInput, setTextInput] = useState("");
  const [chatMessages, setChatMessages] = useState<
    Array<{ id: string; role: "user" | "assistant"; text: string }>
  >([
    {
      id: "welcome-chat",
      role: "assistant",
      text: "Hi! I'm Converse AI's assistant. Ask me anything by typing below, or switch to Voice for live speech-to-speech!",
    },
  ]);
  const [chatLoading, setChatLoading] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const systemInstruction = useMemo(() => {
    const siteIndex = buildCompactSiteIndex();
    return [
      "You are Converse AI's live Speech-to-Speech Voice Assistant.",
      "You ONLY support English, Hindi, and Hinglish. Ignore any unclear background noise or non-English/non-Hindi syllables (such as Korean, Chinese, or random noise)—never respond to them as if the user spoke another language.",
      "Always start and greet in English. Only switch to Hindi or Hinglish if the user speaks in Hindi or Hinglish, matching their accent and language.",
      "When responding or transcribing in Hinglish/Hindi, always use English/Roman script (transliterated Hinglish, NOT Devanagari), and do not translate unless asked.",
      "Give clear, natural, well-explained spoken answers (around 3-5 sentences with helpful context and key details—not overly brief one-liners). Ask a helpful follow-up question when appropriate.",
      "NEVER say 'let me search' or 'I will check' without actually invoking search_knowledge_base or reason_and_calculate in that exact same turn—invoke the tool silently and immediately.",
      "Always call search_knowledge_base for specific website details (pricing, case studies, compliance, office address, phone numbers, timelines, or product features). For very long, multi-part, or complex comparison/ROI queries, call reason_and_calculate.",
      "NEVER guess or make up information. If an answer is not in the knowledge base or the query requires human expertise, honestly say so and offer to connect them with the Converse AI team—either by filling out the callback/demo form for them or sharing direct contact (+91-9982323333 / contact@theconverseai.com).",
      "When the user provides form details (name, email, phone, product, or message), ALWAYS immediately call fill_form_field for each field instead of only repeating them verbally. If there is no active form on the current page, call navigate_to('/book-demo') first and then call fill_form_field. Always do a full chunked read-back + ask verbal confirmation before submit_lead.",
      `Website Map:\n${siteIndex}`,
    ].join("\n\n");
  }, []);

  const getActivePageSnapshot = () =>
    getPageContextSnapshot(location.pathname, voiceFormRegistry.getFieldsSnapshot());

  const {
    status,
    isAgentSpeaking,
    isUserSpeaking,
    isPaused,
    messages: voiceMessages,
    errorMessage,
    pendingToast,
    startSession,
    stopSession,
    togglePause,
    sendTextMessage,
    notifyRouteChange,
    resumeFromOsInterrupt,
  } = useVoiceSession({
    getActivePageSnapshot,
    systemInstruction,
    navigate: (path) => navigate(path),
  });

  useEffect(() => {
    notifyRouteChange(
      getPageContextSnapshot(location.pathname, voiceFormRegistry.getFieldsSnapshot()),
    );
  }, [location.pathname, notifyRouteChange]);

  const isVoiceActive = status !== "idle" && status !== "closed" && status !== "text_fallback";
  const displayedMessages = mode === "voice" && (isVoiceActive || voiceMessages.length > 0)
    ? voiceMessages
    : chatMessages;

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [displayedMessages.length, chatLoading]);

  const sendChatQuery = async (queryText: string) => {
    const q = queryText.trim();
    if (!q) return;

    if (mode === "voice" && sendTextMessage(q)) {
      return;
    }

    setChatMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: "user", text: q },
    ]);
    setChatLoading(true);
    try {
      const resp = await fetch("/api/voice-tool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: "text-fallback",
          closeToken: "text-fallback",
          turnId: `text-${Date.now()}`,
          toolName: "reason_and_calculate",
          args: { query: q, page_hint: location.pathname },
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        data?: { answer?: string };
        error?: string;
      };
      setChatMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: json.data?.answer || json.error || "Please try again or book a demo at /book-demo.",
        },
      ]);
    } catch {
      setChatMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: "assistant", text: "Connection issue. Please try again." },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = textInput.trim();
    if (!q) return;
    setTextInput("");
    void sendChatQuery(q);
  };

  const handleSwitchToVoice = () => {
    setMode("voice");
    if (!isVoiceActive) {
      void startSession();
    }
  };

  const handleSwitchToChat = () => {
    setMode("chat");
    if (isVoiceActive) {
      void stopSession("user_hangup");
    }
  };

  const handleToggleFloating = () => {
    if (panelOpen && isVoiceActive) {
      void stopSession("user_hangup");
      setPanelOpen(false);
      return;
    }
    setPanelOpen((prev) => !prev);
  };

  const statusLabel =
    mode === "chat"
      ? "Chat Mode"
      : status === "connected"
        ? isPaused
          ? "Paused"
          : isAgentSpeaking
            ? "Speaking"
            : "Listening"
        : status === "paused_os_interrupt"
          ? "Paused (OS Audio Interrupt)"
          : status === "text_fallback"
            ? "Text Mode"
            : status === "connecting" || status === "unlocking"
              ? "Connecting..."
              : status === "reconnecting"
                ? "Reconnecting..."
                : "Ready";

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      {/* 2.5s Cancelable Submission Pending Toast */}
      {pendingToast && (
        <div className="flex items-center gap-3 rounded-xl border border-violet-500/30 bg-white/95 px-4 py-2.5 text-sm shadow-xl backdrop-blur dark:bg-zinc-900/95">
          <span className="text-foreground">{pendingToast.summary}</span>
          <button
            type="button"
            onClick={pendingToast.cancel}
            className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-700"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Converse AI Dual Chat + Voice Panel */}
      {panelOpen && (
        <div className="flex w-[355px] max-w-[calc(100vw-2.5rem)] flex-col overflow-hidden rounded-2xl border border-violet-500/20 bg-white/95 shadow-2xl backdrop-blur-xl dark:bg-zinc-950/95">
          {/* Branded Gradient Header + Mode Switcher */}
          <div className="flex items-center justify-between bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4" />
              <div>
                <p className="text-sm font-semibold leading-tight">Converse AI</p>
                <p className="text-[11px] text-white/80">{statusLabel}</p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <div className="mr-1 flex rounded-lg bg-white/15 p-0.5 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={handleSwitchToChat}
                  className={`flex items-center gap-1 rounded-md px-2 py-0.5 transition ${
                    mode === "chat" ? "bg-white text-violet-700 shadow-sm" : "text-white/90"
                  }`}
                >
                  <MessageSquare className="h-3 w-3" />
                  Chat
                </button>
                <button
                  type="button"
                  onClick={handleSwitchToVoice}
                  className={`flex items-center gap-1 rounded-md px-2 py-0.5 transition ${
                    mode === "voice" ? "bg-white text-violet-700 shadow-sm" : "text-white/90"
                  }`}
                >
                  <Mic className="h-3 w-3" />
                  Voice
                </button>
              </div>

              {mode === "voice" && status === "connected" && (
                <button
                  type="button"
                  onClick={togglePause}
                  aria-label={isPaused ? "Resume voice" : "Pause voice"}
                  className="rounded-lg bg-white/15 p-1.5 text-white transition hover:bg-white/25"
                >
                  {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setPanelOpen(false);
                  if (isVoiceActive) void stopSession("user_hangup");
                }}
                aria-label="Close assistant"
                className="rounded-lg p-1 text-white/80 transition hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Reactive Voice Orb (Voice Mode) */}
          {mode === "voice" && (
            <div className="flex flex-col items-center justify-center border-b border-violet-500/10 bg-gradient-to-b from-violet-500/5 to-transparent py-4">
              <button
                type="button"
                onClick={() => {
                  if (isVoiceActive) {
                    void stopSession("user_hangup");
                  } else {
                    void startSession();
                  }
                }}
                className="relative flex h-20 w-20 items-center justify-center focus:outline-none"
                aria-label={isVoiceActive ? "Stop voice" : "Start voice"}
              >
                {(isAgentSpeaking || isUserSpeaking || status === "connected") && !isPaused && (
                  <span
                    className={`absolute inset-0 rounded-full bg-gradient-to-tr from-violet-500/40 to-fuchsia-500/40 blur-md transition-transform duration-300 ${
                      isAgentSpeaking
                        ? "animate-ping scale-110"
                        : isUserSpeaking
                          ? "animate-pulse scale-105"
                          : "scale-95 opacity-60"
                    }`}
                  />
                )}
                <div
                  className={`relative flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br text-white shadow-lg transition-transform duration-200 ${
                    isVoiceActive
                      ? "from-violet-600 via-purple-600 to-fuchsia-500 shadow-violet-500/30"
                      : "from-zinc-600 to-zinc-700"
                  } ${isAgentSpeaking ? "scale-110" : isUserSpeaking ? "scale-105" : "scale-100"}`}
                >
                  {isVoiceActive ? <Mic className="h-6 w-6" /> : <MicOff className="h-6 w-6" />}
                </div>
              </button>
              <span className="mt-2 text-xs font-medium text-muted-foreground">{statusLabel}</span>
            </div>
          )}

          {/* Conversation Thread */}
          <div className="max-h-64 min-h-[140px] space-y-2.5 overflow-y-auto px-3.5 py-3">
            {status === "paused_os_interrupt" && mode === "voice" && (
              <button
                type="button"
                onClick={resumeFromOsInterrupt}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-2 text-xs font-medium text-white shadow"
              >
                <Play className="h-3.5 w-3.5" />
                Tap to Resume Voice
              </button>
            )}

            {displayedMessages.map((msg) => (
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

            {chatLoading && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-bl-sm border border-violet-500/15 bg-violet-50/70 px-3 py-2 text-xs text-muted-foreground dark:bg-zinc-900">
                  Thinking...
                </div>
              </div>
            )}

            {errorMessage && (
              <p className="rounded-xl bg-destructive/10 p-2.5 text-xs text-destructive">
                {errorMessage}
              </p>
            )}

            {/* Quick Suggestions in Chat Mode */}
            {mode === "chat" && chatMessages.length <= 1 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {QUICK_SUGGESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendChatQuery(q)}
                    className="rounded-full border border-violet-500/25 bg-violet-500/5 px-2.5 py-1 text-[11px] font-medium text-violet-700 transition hover:bg-violet-500/15 dark:text-violet-300"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>

          {/* Always-Available Text Input Bar */}
          <form onSubmit={handleTextSubmit} className="flex gap-1.5 border-t border-border p-3">
            <input
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={
                mode === "voice" ? "Type or speak anytime..." : "Ask Converse AI anything..."
              }
              className="flex-1 rounded-xl border border-input bg-background px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-1.5 text-white"
              aria-label="Send message"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Converse AI Trigger */}
      <button
        type="button"
        onClick={handleToggleFloating}
        aria-label={isVoiceActive ? "End live voice session" : "Open Converse AI assistant"}
        className={`relative flex h-14 w-14 items-center justify-center rounded-full text-white shadow-xl transition-transform hover:scale-105 ${
          isVoiceActive
            ? "bg-gradient-to-br from-rose-500 to-red-600 shadow-rose-500/30"
            : "bg-gradient-to-br from-violet-600 via-purple-600 to-fuchsia-600 shadow-violet-500/35"
        }`}
      >
        {isVoiceActive ? (
          <PhoneOff className="h-6 w-6" />
        ) : (
          <MessageSquare className="h-6 w-6" />
        )}
      </button>
    </div>
  );
};

export default VoiceAssistant;
