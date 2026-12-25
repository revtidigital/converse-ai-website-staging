import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Mic, MicOff, Pause, PhoneOff, Play, Send, Sparkles, X } from "lucide-react";
import { voiceFormRegistry } from "@/lib/voice/formRegistry";
import { buildCompactSiteIndex, getPageContextSnapshot } from "@/lib/voice/siteIndex";
import { useVoiceSession } from "@/lib/voice/useVoiceSession";

/**
 * Standalone Pure Speech-to-Speech (S2S) Voice Agent Widget.
 * Separate from ConverseChatbot so Voice and Chat operate independently.
 */
const VoiceAssistant: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [panelOpen, setPanelOpen] = useState(false);
  const [textInput, setTextInput] = useState("");
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const systemInstruction = useMemo(() => {
    const siteIndex = buildCompactSiteIndex();
    return [
      "You are Converse AI's live Speech-to-Speech Voice Assistant.",
      "You ONLY support English, Hindi, and Hinglish. Ignore any unclear background noise or non-English/non-Hindi syllables (such as Korean, Chinese, or random noise)—never respond to them as if the user spoke another language.",
      "Always start and greet in English. If the user speaks in English (even with an Indian accent), ALWAYS reply in English—only switch to Hindi or Hinglish when the user actually uses Hindi words or Hindi grammar (e.g., 'kya', 'kaise', 'batao', 'mera').",
      "You have a female voice (Aoede). Whenever you speak in Hindi or Hinglish, ALWAYS use feminine Hindi grammar and verb endings (e.g., 'kar sakti hoon', 'bata sakti hoon', 'dekh rahi hoon'—NEVER masculine 'kar sakta' or 'raha hoon').",
      "When responding or transcribing in Hinglish/Hindi, always use English/Roman script (transliterated Hinglish, NOT Devanagari), and do not translate unless asked.",
      "Give clear, natural, well-explained spoken answers (around 3-5 sentences with helpful context and key details—not overly brief one-liners). Ask a helpful follow-up question when appropriate.",
      "Invoke search_knowledge_base or reason_and_calculate SILENTLY first—do NOT speak filler like 'let me check' or 'I will search' before calling the tool.",
      "Always call search_knowledge_base for specific website details (pricing, case studies, metrics, compliance, office address, phone numbers, go-live timelines, or product features). For very long, multi-part, or complex comparison/ROI queries, call reason_and_calculate.",
      "NEVER guess or make up information, and NEVER answer general out-of-context topics like coding algorithms, recipes, weather, or stock prices. Politely decline and redirect to Converse AI or offer to connect them with the team (+91-9982323333 / contact@theconverseai.com).",
      "When the user asks to open, go to, or view any service, page, or section, immediately call navigate_to with the matching path (and #section if applicable) from Website Map: e.g., 'voice demos' / 'interactive voice demos' -> '/#voice-demos' (Home page Voice Demos section), 'voice samples' / 'sample calls' -> '/services/ai-voice-agents#sample-calls', 'WhatsApp automation' -> '/whatsapp-ai-chatbot', 'AI voice agents' -> '/services/ai-voice-agents', 'agentic automation' -> '/services/agentic-automation', 'pricing' -> '/pricing', 'case studies' -> '/case-studies', 'contact' -> '/contact-us'.",
      "When the user says 'fill', 'set', or gives form details (name, email, phone, service/product, or message), you MUST invoke the fill_form_field function call for each field in that same turn instead of only repeating them verbally. If there is no active form on the current page, call navigate_to('/book-demo') first and then call fill_form_field. If a field has manualLocked: true, NEVER say it cannot be updated—politely ask the user to confirm overwriting their manual edit, and once confirmed, call fill_form_field with confirmedOverwrite: true. Before calling submit_lead: (1) ensure every required field (including Select Product / Service of Interest) is filled via fill_form_field, (2) politely ask if they want to add an optional message/project notes, and (3) do a full chunked read-back + ask explicit verbal confirmation (including Terms & Conditions). After submit_lead, offer to check/book a Google Calendar demo slot using check_calendar_availability and book_calendar_slot (if server calendar is unconfigured, tell them the on-screen Google Calendar scheduler is open to pick a slot).",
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
    messages,
    errorMessage,
    pendingToast,
    availableMics,
    activeMicId,
    startSession,
    stopSession,
    togglePause,
    switchMic,
    sendTextMessage,
    notifyRouteChange,
    resumeFromOsInterrupt,
  } = useVoiceSession({
    getActivePageSnapshot,
    systemInstruction,
    navigate: (path) => navigate(path),
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      notifyRouteChange(
        getPageContextSnapshot(location.pathname, voiceFormRegistry.getFieldsSnapshot()),
      );
    }, 50);
    return () => clearTimeout(timer);
  }, [location.pathname, notifyRouteChange]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const isActive = status !== "idle" && status !== "closed" && status !== "error";

  const handleToggleVoice = () => {
    if (isActive) {
      void stopSession("user_hangup");
      return;
    }
    setPanelOpen(true);
    void startSession();
  };

  const statusLabel =
    status === "connected"
      ? isPaused
        ? "Paused"
        : isAgentSpeaking
          ? "Speaking"
          : "Listening"
      : status === "paused_os_interrupt"
        ? "Paused (OS Audio Interrupt)"
        : status === "text_fallback"
          ? "Mic Unavailable"
          : status === "connecting" || status === "unlocking"
            ? "Connecting..."
            : status === "reconnecting"
              ? "Reconnecting..."
              : status === "error"
                ? "Connection Failed"
                : "Ready";

  return (
    <div className="fixed bottom-36 right-6 z-[60] flex max-h-[calc(100dvh-14.5rem)] flex-col items-end gap-3">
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

      {/* Converse AI Live Voice Panel */}
      {panelOpen && (
        <div className="flex min-h-0 w-[340px] max-w-[calc(100vw-2.5rem)] flex-1 flex-col overflow-hidden rounded-2xl border border-violet-500/20 bg-white/95 shadow-2xl backdrop-blur-xl dark:bg-zinc-950/95">
          <div className="flex items-center justify-between bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4" />
              <div>
                <p className="text-sm font-semibold leading-tight">Converse AI Voice</p>
                <p className="text-[11px] text-white/80">{statusLabel}</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {status === "connected" && (
                <button
                  type="button"
                  onClick={togglePause}
                  aria-label={isPaused ? "Resume voice" : "Pause voice"}
                  className="flex items-center gap-1 rounded-lg bg-white/15 px-2 py-1 text-[11px] font-medium text-white transition hover:bg-white/25"
                >
                  {isPaused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                  <span>{isPaused ? "Resume" : "Pause"}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPanelOpen(false);
                  if (isActive) void stopSession("user_hangup");
                }}
                aria-label="Close voice assistant"
                className="rounded-lg p-1 text-white/80 transition hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Reactive Voice Orb */}
          <div className="flex shrink-0 flex-col items-center justify-center border-b border-violet-500/10 bg-gradient-to-b from-violet-500/5 to-transparent py-2.5">
            <div className="relative flex h-14 w-14 items-center justify-center">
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
                className={`relative flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 via-purple-600 to-fuchsia-500 text-white shadow-lg shadow-violet-500/30 transition-transform duration-200 ${
                  isAgentSpeaking ? "scale-110" : isUserSpeaking ? "scale-105" : "scale-100"
                }`}
              >
                <Mic className="h-5 w-5" />
              </div>
            </div>
            <span className="mt-1.5 text-xs font-medium text-muted-foreground">{statusLabel}</span>
            {status === "connected" && availableMics.length > 1 && (
              <select
                aria-label="Select microphone"
                value={activeMicId}
                onChange={(e) => void switchMic(e.target.value)}
                className="mt-2 max-w-[260px] truncate rounded-lg border border-violet-500/20 bg-white/80 px-2 py-1 text-[11px] text-foreground outline-none dark:bg-zinc-900"
              >
                {availableMics.map((m) => (
                  <option key={m.deviceId} value={m.deviceId}>
                    {m.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Live Voice Transcript */}
          <div className="min-h-[120px] flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3">
            {status === "paused_os_interrupt" && (
              <button
                type="button"
                onClick={resumeFromOsInterrupt}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-2 text-xs font-medium text-white shadow"
              >
                <Play className="h-3.5 w-3.5" />
                Tap to Resume Voice
              </button>
            )}

            {messages.length === 0 && !errorMessage && (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Your live voice conversation with Converse AI will appear here...
              </p>
            )}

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

            {errorMessage && (
              <p className="rounded-xl bg-destructive/10 p-2.5 text-xs text-destructive">
                {errorMessage}
              </p>
            )}
            <div ref={scrollEndRef} />
          </div>

          {status === "connected" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (sendTextMessage(textInput)) {
                  setTextInput("");
                }
              }}
              className="flex items-center gap-2 border-t border-violet-500/15 bg-background/80 px-3 py-2.5"
            >
              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="Type or speak anytime..."
                className="flex-1 rounded-xl border border-violet-500/20 bg-white/80 px-3 py-1.5 text-xs text-foreground outline-none focus:border-violet-500 dark:bg-zinc-900"
              />
              <button
                type="submit"
                disabled={!textInput.trim()}
                aria-label="Send message"
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white transition hover:opacity-90 disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          )}
        </div>
      )}

      {/* Floating Voice Agent Orb Trigger */}
      <button
        type="button"
        onClick={handleToggleVoice}
        aria-label={isActive ? "End live voice session" : "Start live voice assistant"}
        title={isActive ? "End Voice Call" : "Talk to Converse AI Voice"}
        className={`relative flex h-12 w-12 items-center justify-center rounded-full text-white shadow-xl transition-transform hover:scale-105 ${
          isActive
            ? "bg-gradient-to-br from-rose-500 to-red-600 shadow-rose-500/30"
            : "bg-gradient-to-br from-fuchsia-600 via-purple-600 to-violet-600 shadow-fuchsia-500/35"
        }`}
      >
        {isActive ? (
          <PhoneOff className="h-5 w-5" />
        ) : status === "text_fallback" ? (
          <MicOff className="h-5 w-5" />
        ) : (
          <Mic className="h-5 w-5" />
        )}
      </button>
    </div>
  );
};

export default VoiceAssistant;
