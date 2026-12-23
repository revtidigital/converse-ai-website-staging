import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Mic, MicOff, PhoneOff, Play, Send, X } from "lucide-react";
import { voiceFormRegistry } from "@/lib/voice/formRegistry";
import { buildCompactSiteIndex, getPageContextSnapshot } from "@/lib/voice/siteIndex";
import { useVoiceSession } from "@/lib/voice/useVoiceSession";

const VoiceAssistant: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [panelOpen, setPanelOpen] = useState(false);
  const [textInput, setTextInput] = useState("");
  const [fallbackReply, setFallbackReply] = useState<string | null>(null);

  const systemInstruction = useMemo(() => {
    const siteIndex = buildCompactSiteIndex();
    return [
      "You are Converse AI's live Speech-to-Speech Voice Assistant.",
      "Match the user's language and accent naturally (Hindi, Hinglish, Indian English, or global English).",
      "Keep spoken answers concise, helpful, and conversational. Ask short follow-up questions if the user gets stuck.",
      "Use fill_form_field to fill active forms, and always do a full chunked read-back + ask verbal confirmation before submit_lead.",
      `Website Map:\n${siteIndex}`,
    ].join("\n\n");
  }, []);

  const getActivePageSnapshot = () =>
    getPageContextSnapshot(location.pathname, voiceFormRegistry.getFieldsSnapshot());

  const {
    status,
    isAgentSpeaking,
    transcriptPreview,
    errorMessage,
    pendingToast,
    startSession,
    stopSession,
    notifyRouteChange,
    resumeFromOsInterrupt,
  } = useVoiceSession({
    getActivePageSnapshot,
    systemInstruction,
    navigate: (path) => navigate(path),
  });

  // Sync route changes at next turn boundary
  useEffect(() => {
    notifyRouteChange(
      getPageContextSnapshot(location.pathname, voiceFormRegistry.getFieldsSnapshot()),
    );
  }, [location.pathname, notifyRouteChange]);

  const isActive = status !== "idle" && status !== "closed";

  const handleToggleVoice = () => {
    if (isActive) {
      void stopSession("user_hangup");
      return;
    }
    setPanelOpen(true);
    void startSession();
  };

  const handleTextFallbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = textInput.trim();
    if (!q) return;
    setTextInput("");
    setFallbackReply("Thinking...");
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
      setFallbackReply(json.data?.answer || json.error || "Please try again or book a demo.");
    } catch {
      setFallbackReply("Connection issue. Please try again.");
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-2">
      {/* 2.5s Cancelable Submission Pending Toast */}
      {pendingToast && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-background/95 px-4 py-2.5 text-sm shadow-lg backdrop-blur">
          <span>{pendingToast.summary}</span>
          <button
            type="button"
            onClick={pendingToast.cancel}
            className="rounded-md bg-destructive px-2.5 py-1 text-xs font-medium text-destructive-foreground hover:opacity-90"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Live Voice Status & Transcript Card */}
      {panelOpen && (
        <div className="w-80 rounded-2xl border border-border bg-background/95 p-4 shadow-2xl backdrop-blur">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-medium">
              <span
                className={`h-2 w-2 rounded-full ${
                  status === "connected"
                    ? "animate-pulse bg-emerald-500"
                    : status === "paused_os_interrupt"
                      ? "bg-amber-500"
                      : "bg-muted-foreground"
                }`}
              />
              <span>
                {status === "connected"
                  ? isAgentSpeaking
                    ? "Speaking · Transcript active"
                    : "Listening · Transcript active"
                  : status === "paused_os_interrupt"
                    ? "Paused (OS Audio Interrupt)"
                    : status === "text_fallback"
                      ? "Text Fallback Mode"
                      : status}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setPanelOpen(false);
                if (isActive) void stopSession("user_hangup");
              }}
              aria-label="Close voice assistant"
              className="rounded-md p-1 text-muted-foreground hover:bg-muted"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {status === "paused_os_interrupt" && (
            <button
              type="button"
              onClick={resumeFromOsInterrupt}
              className="mb-2 flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground"
            >
              <Play className="h-3.5 w-3.5" />
              Tap to Resume Voice
            </button>
          )}

          {transcriptPreview && (
            <p className="mb-2 line-clamp-3 rounded-lg bg-muted/60 p-2.5 text-xs text-foreground">
              {transcriptPreview}
            </p>
          )}

          {errorMessage && (
            <p className="mb-2 rounded-lg bg-destructive/10 p-2 text-xs text-destructive">
              {errorMessage}
            </p>
          )}

          {status === "text_fallback" && (
            <form onSubmit={handleTextFallbackSubmit} className="mt-2 space-y-2">
              {fallbackReply && (
                <p className="rounded-lg bg-muted p-2 text-xs text-foreground">{fallbackReply}</p>
              )}
              <div className="flex gap-1.5">
                <input
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder="Type your question..."
                  className="flex-1 rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-primary px-2.5 py-1.5 text-primary-foreground"
                  aria-label="Send message"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Floating Mic Trigger */}
      <button
        type="button"
        onClick={handleToggleVoice}
        aria-label={isActive ? "End live voice session" : "Start live voice assistant"}
        className={`flex h-14 w-14 items-center justify-center rounded-full shadow-xl transition-transform hover:scale-105 ${
          isActive
            ? "bg-destructive text-destructive-foreground"
            : "bg-primary text-primary-foreground"
        }`}
      >
        {isActive ? (
          <PhoneOff className="h-6 w-6" />
        ) : status === "text_fallback" ? (
          <MicOff className="h-6 w-6" />
        ) : (
          <Mic className="h-6 w-6" />
        )}
      </button>
    </div>
  );
};

export default VoiceAssistant;
