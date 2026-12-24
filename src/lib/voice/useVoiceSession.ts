import { useCallback, useEffect, useRef, useState } from "react";
import { createSingleTabLock, unlockAudioContextSync, type SingleTabLock } from "./audioUnlock";
import { BackendToolRunner } from "./backendTools";
import { BargeInController } from "./bargeInController";
import { executeClientTool } from "./clientTools";
import { voiceFormRegistry } from "./formRegistry";
import { VOICE_CONFIG } from "./config";
import { detectVoiceLocale, getGreetingText } from "./greeting";
import { DualMemoryManager } from "./memoryManager";
import { maskPiiText, redactPiiObject, VoiceObservabilityTracker } from "./observability";
import { VoiceTransportManager } from "./transport";
import type {
  PageContextSnapshot,
  VoiceConnectionStatus,
  VoiceSessionHandshakeResponse,
  VoiceToolCall,
} from "./types";
import { SilenceWatchdog } from "./watchdog";

function encodeInt16ToBase64(pcm16: Int16Array): string {
  const bytes = new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function downsampleInt16Buffer(
  buffer: ArrayBuffer,
  fromRate: number,
  toRate: number,
): { base64: string; rms: number } {
  const input = new Int16Array(buffer);
  let sumSq = 0;
  for (let i = 0; i < input.length; i++) {
    const norm = input[i] / 0x8000;
    sumSq += norm * norm;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, input.length));

  const ratio = fromRate / toRate;
  if (ratio <= 1) {
    return { base64: encodeInt16ToBase64(input), rms };
  }

  const outLength = Math.floor(input.length / ratio);
  const out = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const srcPos = i * ratio;
    const idx0 = Math.min(input.length - 1, Math.floor(srcPos));
    const idx1 = Math.min(input.length - 1, idx0 + 1);
    const frac = srcPos - idx0;
    out[i] = Math.round(input[idx0] + (input[idx1] - input[idx0]) * frac);
  }
  return { base64: encodeInt16ToBase64(out), rms };
}

function downsampleFloat32ToPcm16Base64(
  float32: Float32Array,
  fromRate: number,
  toRate: number,
): { base64: string; rms: number } {
  let sumSq = 0;
  for (let i = 0; i < float32.length; i++) {
    sumSq += float32[i] * float32[i];
  }
  const rms = Math.sqrt(sumSq / Math.max(1, float32.length));

  const ratio = fromRate / toRate;
  const outLength = ratio > 1 ? Math.floor(float32.length / ratio) : float32.length;
  const pcm16 = new Int16Array(outLength);

  for (let i = 0; i < outLength; i++) {
    const sample =
      ratio > 1
        ? (() => {
            const srcPos = i * ratio;
            const idx0 = Math.min(float32.length - 1, Math.floor(srcPos));
            const idx1 = Math.min(float32.length - 1, idx0 + 1);
            const frac = srcPos - idx0;
            return float32[idx0] + (float32[idx1] - float32[idx0]) * frac;
          })()
        : float32[i];
    const s = Math.max(-1, Math.min(1, sample));
    pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return { base64: encodeInt16ToBase64(pcm16), rms };
}

function pcm16Base64ToFloat32(
  base64: string,
  fromRate: number,
  toRate: number,
): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const pcm16 = new Int16Array(bytes.buffer);
  if (fromRate === toRate) {
    const out = new Float32Array(pcm16.length);
    for (let i = 0; i < pcm16.length; i++) {
      out[i] = pcm16[i] / 0x8000;
    }
    return out;
  }

  // Smooth linear resampling to AudioContext hardware sampleRate (prevents crackle)
  const ratio = toRate / fromRate;
  const outLength = Math.floor(pcm16.length * ratio);
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const srcPos = i / ratio;
    const idx0 = Math.floor(srcPos);
    const idx1 = Math.min(pcm16.length - 1, idx0 + 1);
    const frac = srcPos - idx0;
    const s0 = pcm16[idx0] / 0x8000;
    const s1 = pcm16[idx1] / 0x8000;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

const DEVANAGARI_CONSONANTS: Record<string, string> = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "ng",
  च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "ny",
  ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n",
  त: "t", थ: "th", द: "d", ध: "dh", न: "n",
  प: "p", फ: "ph", ब: "b", भ: "bh", म: "m",
  य: "y", र: "r", ल: "l", व: "v", श: "sh",
  ष: "sh", स: "s", ह: "h", ळ: "l",
  क़: "q", ख़: "kh", ग़: "gh", ज़: "z", ड़: "r", ढ़: "rh", फ़: "f",
};

const DEVANAGARI_VOWELS: Record<string, string> = {
  अ: "a", आ: "aa", इ: "i", ई: "ee", उ: "u", ऊ: "oo",
  ऋ: "ri", ए: "e", ऐ: "ai", ओ: "o", ऑ: "o", औ: "au",
  "अं": "an", "अः": "ah",
};

const DEVANAGARI_MATRAS: Record<string, string> = {
  "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo",
  "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au",
  "ं": "n", "ँ": "n", "ः": "h", "्": "", "़": "",
  "ॉ": "o", "ॅ": "e",
};

const DEVANAGARI_WORD_MAP: Record<string, string> = {
  "कन्वर्स": "Converse",
  "कन्वर्से": "Converse",
  "एआई": "AI",
  "ऑफिस": "office",
  "आफिस": "office",
  "लोकेटेड": "located",
  "टाइमिंग": "timing",
  "टाइमिंग्स": "timings",
  "कांटेक्ट": "contact",
  "कॉन्टैक्ट": "contact",
  "क्लाइंट": "client",
  "क्लाइंट्स": "clients",
  "बिल्ड": "build",
  "बिल्ट": "built",
  "फाउंडेड": "founded",
  "फाउंड": "found",
  "व्हेन": "when",
  "वाज़": "was",
  "वाज": "was",
  "एंड": "and",
  "हाउ": "how",
  "डज़": "does",
  "डज": "does",
  "एजेंटिक": "agentic",
  "ऑटोमेशन": "automation",
  "वर्क": "work",
  "फास्ट": "fast",
  "गो": "go",
  "लाइव": "live",
  "शेयर": "share",
  "रियल": "real",
  "केस": "case",
  "स्टडी": "study",
  "मैट्रिक्स": "metrics",
  "मेट्रिक्स": "metrics",
  "विद": "with",
  "एजेंट": "agent",
  "वॉइस": "voice",
  "व्हाट्सएप": "WhatsApp",
  "प्राइसिंग": "pricing",
  "डेमो": "demo",
  "फॉर्म": "form",
  "फिल": "fill",
  "सबमिट": "submit",
  "सर्विस": "service",
  "सर्विसेज": "services",
  "कंपनी": "company",
  "बिजनेस": "business",
  "कैसे": "kaise",
  "कहां": "kahan",
  "कहाँ": "kahan",
  "कौन": "kaun",
  "क्या": "kya",
  "कब": "kab",
  "सकते": "sakte",
  "सकती": "sakti",
  "सकता": "sakta",
};

/**
 * Lightweight client-side Devanagari -> Roman (Hinglish) transliterator
 * so raw server ASR Devanagari text renders in readable Latin script without translating.
 */
function transliterateDevanagariToRoman(input: string): string {
  if (!/[\u0900-\u097F]/.test(input)) return input;
  const wordReplaced = input.replace(/[\u0900-\u097F]+/g, (word) => {
    if (DEVANAGARI_WORD_MAP[word]) return DEVANAGARI_WORD_MAP[word];
    let out = "";
    const chars = Array.from(word);
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const next = chars[i + 1];
      if (DEVANAGARI_VOWELS[ch]) {
        out += DEVANAGARI_VOWELS[ch];
      } else if (DEVANAGARI_CONSONANTS[ch]) {
        out += DEVANAGARI_CONSONANTS[ch];
        if (next && DEVANAGARI_MATRAS[next] !== undefined) {
          out += DEVANAGARI_MATRAS[next];
          i++;
        } else if (next && (DEVANAGARI_CONSONANTS[next] || DEVANAGARI_VOWELS[next])) {
          out += "a";
        }
      } else if (DEVANAGARI_MATRAS[ch] !== undefined) {
        out += DEVANAGARI_MATRAS[ch];
      } else {
        out += ch;
      }
    }
    return out;
  });
  return wordReplaced.replace(/।/g, ".");
}

async function pickPreferredEarphoneMicId(): Promise<string | undefined> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) {
    return undefined;
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const mics = devices.filter((d) => d.kind === "audioinput" && d.deviceId);
    const earphoneMatch = mics.find((d) =>
      /headset|earphone|headphone|airpods|buds|bluetooth|hands-free|external|usb|jack|wired|neckband|tws|bt\b/i.test(
        d.label || "",
      ),
    );
    if (earphoneMatch) return earphoneMatch.deviceId;
    const nonArray = mics.find(
      (d) =>
        d.deviceId !== "default" &&
        d.deviceId !== "communications" &&
        !/array|internal|built-in/i.test(d.label || ""),
    );
    if (nonArray) return nonArray.deviceId;
    const comms = mics.find((d) => d.deviceId === "communications");
    return comms?.deviceId;
  } catch {
    return undefined;
  }
}

export interface MicDeviceOption {
  deviceId: string;
  label: string;
}

export interface VoiceChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
}

export interface PendingToastState {
  summary: string;
  cancel: () => void;
}

export interface UseVoiceSessionOptions {
  getActivePageSnapshot: () => PageContextSnapshot;
  systemInstruction: string;
  navigate: (path: string) => void;
}

const CLIENT_TOOLS = new Set(["fill_form_field", "navigate_to", "highlight_element"]);

export function useVoiceSession(opts: UseVoiceSessionOptions) {
  const [status, setStatus] = useState<VoiceConnectionStatus>("idle");
  const [isAgentSpeaking, setIsAgentSpeaking] = useState(false);
  const [isUserSpeaking, setIsUserSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [messages, setMessages] = useState<VoiceChatMessage[]>([]);
  const messagesRef = useRef<VoiceChatMessage[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingToast, setPendingToast] = useState<PendingToastState | null>(null);
  const [availableMics, setAvailableMics] = useState<MicDeviceOption[]>([]);
  const [activeMicId, setActiveMicId] = useState<string>("");

  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const micStreamRef = useRef<MediaStream | null>(null);
  const captureNodeRef = useRef<AudioNode | null>(null);
  const playerWorkletRef = useRef<AudioWorkletNode | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const deviceChangeListenerRef = useRef<(() => void) | null>(null);
  const transportRef = useRef<VoiceTransportManager | null>(null);
  const bargeInRef = useRef<BargeInController | null>(null);
  const watchdogRef = useRef<SilenceWatchdog | null>(null);
  const memoryRef = useRef<DualMemoryManager>(new DualMemoryManager());
  const obsRef = useRef<VoiceObservabilityTracker | null>(null);
  const backendRunnerRef = useRef<BackendToolRunner | null>(null);
  const tabLockRef = useRef<SingleTabLock | null>(null);
  const sessionMetaRef = useRef<{ sessionId: string; closeToken: string; startedAt: number } | null>(
    null,
  );
  const visibilityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const turnIdRef = useRef<string>("turn-0");
  const pendingContextUpdateRef = useRef<PageContextSnapshot | null>(null);
  const isAgentSpeakingRef = useRef<boolean>(false);
  const isPausedRef = useRef<boolean>(false);
  const isStartingRef = useRef<boolean>(false);
  const lastUiUserSpeakingRef = useRef<boolean>(false);
  const activeBubbleRef = useRef<{ role: "user" | "assistant"; id: string; text: string } | null>(
    null,
  );
  const lastUserSpeechAtRef = useRef<number>(0);
  const wasStreamingAudioRef = useRef<boolean>(false);

  const flushActiveBubbleToMemory = useCallback(() => {
    if (activeBubbleRef.current?.text.trim()) {
      memoryRef.current.addTurn(activeBubbleRef.current.role, activeBubbleRef.current.text);
    }
    activeBubbleRef.current = null;
  }, []);

  const appendTranscript = useCallback(
    (role: "user" | "assistant", delta: string, isFinal: boolean) => {
      const clean = transliterateDevanagariToRoman(
        delta.replace(/<ctrl\d+>/gi, "").replace(/<noise>/gi, ""),
      );
      // Ignore stray punctuation or non-EN/HI script ASR hallucinations (Arabic/Telugu/Tamil/Hangul/CJK)
      if (
        !clean.trim() ||
        /^[.\s,!?]+$/.test(clean.trim()) ||
        /[\u0600-\u06FF\u0980-\u0D7F\uAC00-\uD7AF\u3040-\u30FF\u4E00-\u9FFF]/.test(clean)
      ) {
        if (isFinal) flushActiveBubbleToMemory();
        return;
      }

      setMessages((prev) => {
        const current = activeBubbleRef.current;
        if (current && current.role === role) {
          const nextText = `${current.text}${clean}`;
          current.text = nextText;
          const next = prev.map((m) => (m.id === current.id ? { ...m, text: nextText } : m));
          messagesRef.current = next;
          return next;
        }
        if (current?.text.trim()) {
          memoryRef.current.addTurn(current.role, current.text);
        }
        const newId = `${role}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const initialText = clean.trimStart();
        activeBubbleRef.current = { role, id: newId, text: initialText };
        const next = [...prev, { id: newId, role, text: initialText }];
        messagesRef.current = next;
        return next;
      });

      if (isFinal) {
        flushActiveBubbleToMemory();
      }
    },
    [flushActiveBubbleToMemory],
  );

  const flushPlaybackBuffer = useCallback(() => {
    playerWorkletRef.current?.port.postMessage("FLUSH");
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    activeSourcesRef.current.clear();
    if (audioCtxRef.current) {
      nextPlayTimeRef.current = audioCtxRef.current.currentTime;
    }
    isAgentSpeakingRef.current = false;
    setIsAgentSpeaking(false);
    bargeInRef.current?.setAgentSpeaking(false);
    watchdogRef.current?.setAgentSpeaking(false);
  }, []);

  const stopSession = useCallback(
    async (
      reason:
        | "user_hangup"
        | "watchdog_cap"
        | "visibility_timeout"
        | "pagehide"
        | "quota_cutoff"
        | "error" = "user_hangup",
      useBeacon = false,
    ) => {
      if (visibilityTimerRef.current) {
        clearTimeout(visibilityTimerRef.current);
        visibilityTimerRef.current = null;
      }

      watchdogRef.current?.stop();
      watchdogRef.current = null;

      backendRunnerRef.current?.abortAll();
      backendRunnerRef.current = null;

      flushPlaybackBuffer();
      bargeInRef.current?.dispose();
      bargeInRef.current = null;

      if (deviceChangeListenerRef.current && typeof navigator !== "undefined" && navigator.mediaDevices?.removeEventListener) {
        navigator.mediaDevices.removeEventListener("devicechange", deviceChangeListenerRef.current);
        deviceChangeListenerRef.current = null;
      }

      micSourceRef.current?.disconnect();
      micSourceRef.current = null;

      captureNodeRef.current?.disconnect();
      captureNodeRef.current = null;

      playerWorkletRef.current?.disconnect();
      playerWorkletRef.current = null;

      gainNodeRef.current?.disconnect();
      gainNodeRef.current = null;

      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;

      tabLockRef.current?.release();
      tabLockRef.current = null;
      setPendingToast(null);
      setIsUserSpeaking(false);
      setIsPaused(false);
      isPausedRef.current = false;
      activeBubbleRef.current = null;

      const meta = sessionMetaRef.current;
      sessionMetaRef.current = null;

      if (transportRef.current) {
        await transportRef.current.close();
        transportRef.current = null;
      }

      if (meta) {
        const audioSecondsUsed = Math.round((Date.now() - meta.startedAt) / 1000);
        const metrics = obsRef.current?.getSafeSnapshot(audioSecondsUsed);
        const rollingSummary = maskPiiText(memoryRef.current.getRollingSummary());
        const kvEntities = redactPiiObject(
          memoryRef.current.getEntities() as Record<string, unknown>,
        );
        const transcriptRedacted = messagesRef.current.map((m) => ({
          role: m.role,
          text: maskPiiText(m.text),
        }));
        const payload = JSON.stringify({
          sessionId: meta.sessionId,
          closeToken: meta.closeToken,
          reason,
          audioSecondsUsed,
          rollingSummary,
          kvEntities,
          transcriptRedacted,
          metrics,
        });
        if (useBeacon && typeof navigator !== "undefined" && navigator.sendBeacon) {
          navigator.sendBeacon(
            "/api/voice-close",
            new Blob([payload], { type: "application/json" }),
          );
        } else {
          void fetch("/api/voice-close", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: payload,
            keepalive: true,
          }).catch(() => {});
        }
      }

      memoryRef.current.reset();
      obsRef.current = null;
      setStatus(reason === "error" ? "error" : "idle");
    },
    [flushPlaybackBuffer],
  );

  const playPcmChunk = useCallback((pcmBase64: string, sampleRate: number) => {
    const ctx = audioCtxRef.current;
    if (!ctx || ctx.state === "closed") return;

    obsRef.current?.markFirstAudioReceived();

    if (!gainNodeRef.current) {
      const gain = ctx.createGain();
      gain.gain.value = 1;
      gain.connect(ctx.destination);
      gainNodeRef.current = gain;
    }

    const float32 = pcm16Base64ToFloat32(pcmBase64, sampleRate, ctx.sampleRate);

    if (playerWorkletRef.current) {
      playerWorkletRef.current.port.postMessage(float32, [float32.buffer]);
      return;
    }

    const buffer = ctx.createBuffer(1, float32.length, ctx.sampleRate);
    buffer.copyToChannel(float32, 0);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(gainNodeRef.current);

    // Only add 60ms jitter pre-buffer at start of an utterance or on underrun;
    // otherwise stitch back-to-back with 0ms gap so words never clip mid-sentence.
    const startAt =
      activeSourcesRef.current.size === 0 || nextPlayTimeRef.current < ctx.currentTime
        ? Math.max(ctx.currentTime + 0.06, nextPlayTimeRef.current)
        : nextPlayTimeRef.current;
    nextPlayTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(src);
    isAgentSpeakingRef.current = true;
    setIsAgentSpeaking(true);
    bargeInRef.current?.setAgentSpeaking(true);
    watchdogRef.current?.setAgentSpeaking(true);

    src.onended = () => {
      activeSourcesRef.current.delete(src);
      if (activeSourcesRef.current.size === 0) {
        isAgentSpeakingRef.current = false;
        setIsAgentSpeaking(false);
        bargeInRef.current?.setAgentSpeaking(false);
        watchdogRef.current?.setAgentSpeaking(false);
        if (pendingContextUpdateRef.current && transportRef.current) {
          transportRef.current.sendContextUpdate(pendingContextUpdateRef.current);
          pendingContextUpdateRef.current = null;
        }
      }
    };

    src.start(startAt);
  }, []);

  const handleToolCall = useCallback(
    async (call: VoiceToolCall) => {
      if (CLIENT_TOOLS.has(call.name)) {
        // If navigate_to and fill_form_field arrive in the same turn, wait briefly
        // for React Router to mount the destination page and register its form.
        if (call.name === "fill_form_field" && !voiceFormRegistry.getActiveFormId()) {
          for (let i = 0; i < 10; i++) {
            await new Promise((r) => setTimeout(r, 40));
            if (voiceFormRegistry.getActiveFormId()) break;
          }
        }
        const result = executeClientTool(call, { navigate: opts.navigate });
        if (result.ok && call.name === "fill_form_field") {
          const fn = String(call.args.fieldName || "");
          const val = String((result.data as { value?: string })?.value || "");
          if (fn && val) memoryRef.current.setEntity(fn, val);
        }
        transportRef.current?.sendToolResult(result);
        return;
      }

      if (!backendRunnerRef.current) return;
      watchdogRef.current?.setToolBusy(true);
      try {
        const syncedCall: VoiceToolCall = { ...call, turnId: turnIdRef.current };
        const result = await backendRunnerRef.current.execute(syncedCall);
        if (result.error === "ABORTED_BY_BARGE_IN") {
          obsRef.current?.increment("staleToolDiscards");
          return;
        }
        if (result.ok && call.name === "submit_lead") {
          voiceFormRegistry.markSubmittedByVoice();
        }
        transportRef.current?.sendToolResult(result);
      } finally {
        watchdogRef.current?.setToolBusy(false);
      }
    },
    [opts.navigate],
  );

  const startSession = useCallback(async () => {
    if (typeof window === "undefined") return;
    if (isStartingRef.current || sessionMetaRef.current) return;
    isStartingRef.current = true;
    setErrorMessage(null);
    setMessages([]);
    messagesRef.current = [];
    activeBubbleRef.current = null;
    setStatus("unlocking");

    const ctx = unlockAudioContextSync(audioCtxRef.current);
    audioCtxRef.current = ctx;

    const tabLock = createSingleTabLock(() => {
      void stopSession("user_hangup");
    });
    tabLock.claim();
    tabLockRef.current = tabLock;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("text_fallback");
        return;
      }

      let stream: MediaStream;
      try {
        const prePreferredId = await pickPreferredEarphoneMicId();
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            ...(prePreferredId ? { deviceId: { ideal: prePreferredId } } : {}),
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        // Once permission is granted, labels are populated — switch to earphone/headset mic if needed
        const preferredId = await pickPreferredEarphoneMicId();
        const currentId = stream.getAudioTracks()[0]?.getSettings?.().deviceId;
        if (preferredId && preferredId !== currentId) {
          // Stop initial stream first so Bluetooth Hands-Free drivers don't block the second stream
          stream.getTracks().forEach((t) => t.stop());
          const switched = await navigator.mediaDevices
            .getUserMedia({
              audio: {
                deviceId: { exact: preferredId },
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              },
            })
            .catch(() => null);
          if (switched) {
            stream = switched;
          } else {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              },
            });
          }
        }
        const allDevices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        const micList = allDevices
          .filter((d) => d.kind === "audioinput" && d.deviceId)
          .map((d, idx) => ({
            deviceId: d.deviceId,
            label: d.label || `Microphone ${idx + 1}`,
          }));
        setAvailableMics(micList);
        setActiveMicId(stream.getAudioTracks()[0]?.getSettings?.().deviceId || "");
      } catch {
        setStatus("text_fallback");
        return;
      }
      micStreamRef.current = stream;

      const audioTrack = stream.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.onmute = () => {
          watchdogRef.current?.setOsPaused(true);
          setStatus("paused_os_interrupt");
        };
        audioTrack.onunmute = () => {
          if (sessionMetaRef.current && !isPausedRef.current) {
            watchdogRef.current?.setOsPaused(false);
            setStatus("connected");
          }
        };
      }
      if (ctx) {
        ctx.onstatechange = () => {
          if (ctx.state === "suspended" && sessionMetaRef.current) {
            watchdogRef.current?.setOsPaused(true);
            setStatus("paused_os_interrupt");
          }
        };
      }

      setStatus("connecting");
      const locale = detectVoiceLocale();
      const handshakeResp = await fetch("/api/voice-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locale,
          activePage: opts.getActivePageSnapshot(),
          deviceType: /Mobi|Android|iPhone/i.test(navigator.userAgent) ? "mobile" : "desktop",
        }),
      });

      if (!handshakeResp.ok) {
        const errBody = (await handshakeResp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || `Handshake failed (${handshakeResp.status})`);
      }

      const handshake = (await handshakeResp.json()) as VoiceSessionHandshakeResponse;
      sessionMetaRef.current = {
        sessionId: handshake.sessionId,
        closeToken: handshake.closeToken,
        startedAt: Date.now(),
      };
      obsRef.current = new VoiceObservabilityTracker(handshake.sessionId);

      backendRunnerRef.current = new BackendToolRunner({
        getSessionAuth: () =>
          sessionMetaRef.current
            ? {
                sessionId: sessionMetaRef.current.sessionId,
                closeToken: sessionMetaRef.current.closeToken,
              }
            : null,
        sendStateEvent: (ev) => transportRef.current?.sendStateEvent(ev),
        onPendingSubmissionToast: (toast) => {
          setPendingToast({
            summary: toast.summary,
            cancel: () => {
              toast.cancel();
              setPendingToast(null);
            },
          });
        },
      });

      const watchdog = new SilenceWatchdog({
        onNudge: (nudgeNumber) => {
          obsRef.current?.increment("nudgeCount");
          transportRef.current?.sendStateEvent({
            type: "silence_nudge",
            payload: {
              nudgeNumber,
              activePage: opts.getActivePageSnapshot().path,
            },
          });
        },
        onMaxNudgesReached: () => {
          // Keep session open and listening; do not auto-hangup on user
        },
      });
      watchdogRef.current = watchdog;

      const bargeIn = new BargeInController({
        onDuckStart: (gainVal) => {
          if (gainNodeRef.current) gainNodeRef.current.gain.value = gainVal;
        },
        onDuckEnd: () => {
          if (gainNodeRef.current) gainNodeRef.current.gain.value = 1;
        },
        onBargeInCommit: (audioEndMs) => {
          obsRef.current?.increment("bargeInCount");
          backendRunnerRef.current?.abortTurn(turnIdRef.current);
          flushPlaybackBuffer();
          if (gainNodeRef.current) gainNodeRef.current.gain.value = 1;
          turnIdRef.current = `turn-${Date.now()}`;
          transportRef.current?.sendCancel(audioEndMs);
        },
      });
      bargeInRef.current = bargeIn;

      const manager = new VoiceTransportManager({
        sessionId: handshake.sessionId,
        closeToken: handshake.closeToken,
        ephemeralToken: handshake.ephemeralToken,
        wsUrl: handshake.wsUrl,
        model: handshake.model,
        systemInstruction: opts.systemInstruction,
        rolloverAt: handshake.rolloverAt,
        getRolloverPayload: () => ({
          rollingSummary: memoryRef.current.getRollingSummary(),
          kvEntities: memoryRef.current.getEntities(),
          activePage: opts.getActivePageSnapshot(),
        }),
        isTurnIdle: () => !isAgentSpeakingRef.current,
        callbacks: {
          onStatusChange: (nextStatus) => {
            if (nextStatus === "reconnecting") obsRef.current?.increment("reconnectCount");
            setStatus(nextStatus);
          },
          onAudioOutput: (pcmBase64, sampleRate) => playPcmChunk(pcmBase64, sampleRate),
          onInterrupted: () => flushPlaybackBuffer(),
          onTurnComplete: () => {
            flushActiveBubbleToMemory();
          },
          onTranscriptDelta: (role, text, isFinal) => {
            appendTranscript(role, text, isFinal);
          },
          onToolCall: (call) => {
            void handleToolCall(call);
          },
          onError: (err) => setErrorMessage(err.message),
        },
      });
      // Pre-load pcm-player AudioWorklet BEFORE manager.start() so Turn-0 greeting
      // never splits between AudioBufferSourceNode and AudioWorkletNode.
      if (ctx && ctx.audioWorklet && typeof AudioWorkletNode !== "undefined") {
        try {
          if (!gainNodeRef.current) {
            const gain = ctx.createGain();
            gain.gain.value = 1;
            gain.connect(ctx.destination);
            gainNodeRef.current = gain;
          }
          await ctx.audioWorklet.addModule("/pcm-player.js");
          const playerWorklet = new AudioWorkletNode(ctx, "pcm-player");
          playerWorklet.port.onmessage = (ev: MessageEvent<string>) => {
            const speaking = ev.data === "PLAYING";
            isAgentSpeakingRef.current = speaking;
            setIsAgentSpeaking(speaking);
            bargeInRef.current?.setAgentSpeaking(speaking);
            watchdogRef.current?.setAgentSpeaking(speaking);
            if (!speaking && pendingContextUpdateRef.current && transportRef.current) {
              transportRef.current.sendContextUpdate(pendingContextUpdateRef.current);
              pendingContextUpdateRef.current = null;
            }
          };
          playerWorklet.connect(gainNodeRef.current);
          playerWorkletRef.current = playerWorklet;
        } catch {
          // Fallback to AudioBufferSourceNode playback
        }
      }

      transportRef.current = manager;
      await manager.start();
      watchdog.start();

      const greetingText = getGreetingText(locale);
      manager.injectTurnZeroGreeting(greetingText);
      memoryRef.current.addTurn("assistant", greetingText);

      // Ensure AudioContext is running before attaching mic capture worklet
      if (ctx) {
        if (ctx.state === "suspended") {
          await ctx.resume().catch(() => {});
        }
        let source = ctx.createMediaStreamSource(stream);
        micSourceRef.current = source;
        const muteGain = ctx.createGain();
        muteGain.gain.value = 0;

        // Hot-swap mic stream if earphones/Bluetooth are plugged or unplugged mid-call
        const onDeviceChange = async () => {
          if (!sessionMetaRef.current || !captureNodeRef.current) return;
          const preferredId = await pickPreferredEarphoneMicId();
          const currentId = micStreamRef.current?.getAudioTracks()[0]?.getSettings?.().deviceId;
          if (!preferredId || preferredId === currentId) return;
          const nextStream = await navigator.mediaDevices
            .getUserMedia({
              audio: {
                deviceId: { exact: preferredId },
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              },
            })
            .catch(() => null);
          if (!nextStream) return;
          micSourceRef.current?.disconnect();
          micStreamRef.current?.getTracks().forEach((t) => t.stop());
          micStreamRef.current = nextStream;
          const nextSource = ctx.createMediaStreamSource(nextStream);
          micSourceRef.current = nextSource;
          nextSource.connect(captureNodeRef.current);
          setActiveMicId(nextStream.getAudioTracks()[0]?.getSettings?.().deviceId || preferredId);
        };
        deviceChangeListenerRef.current = () => {
          void onDeviceChange();
        };
        navigator.mediaDevices?.addEventListener?.("devicechange", deviceChangeListenerRef.current);

        const handleAudioFrame = (base64: string, rms: number) => {
          if (isPausedRef.current || bargeIn.shouldGateOutgoingAudio(rms)) {
            if (lastUiUserSpeakingRef.current) {
              lastUiUserSpeakingRef.current = false;
              setIsUserSpeaking(false);
              watchdog.setUserSpeaking(false);
            }
            return;
          }
          const frameActive = bargeIn.processMicEnergy(rms);
          const now = Date.now();
          if (frameActive) {
            lastUserSpeechAtRef.current = now;
            obsRef.current?.markUserTurnEnd();
          }
          if (lastUiUserSpeakingRef.current !== frameActive) {
            lastUiUserSpeakingRef.current = frameActive;
            setIsUserSpeaking(frameActive);
            watchdog.setUserSpeaking(frameActive);
          }
          // Stream mic audio continuously when not echo-gated so Gemini Live's
          // native VAD detects end-of-speech immediately without hangover lag.
          manager.sendAudio(base64, turnIdRef.current);
        };

        if (ctx.audioWorklet && typeof AudioWorkletNode !== "undefined") {
          try {
            await ctx.audioWorklet.addModule("/pcm-processor.js");
            const worklet = new AudioWorkletNode(ctx, "pcm-processor");
            worklet.port.onmessage = (ev: MessageEvent<ArrayBuffer>) => {
              const { base64, rms } = downsampleInt16Buffer(
                ev.data,
                ctx.sampleRate,
                VOICE_CONFIG.INPUT_SAMPLE_RATE,
              );
              handleAudioFrame(base64, rms);
            };
            source.connect(worklet);
            worklet.connect(muteGain);
            muteGain.connect(ctx.destination);
            captureNodeRef.current = worklet;
            return;
          } catch {
            // Fall back to ScriptProcessorNode if AudioWorklet fails to load
          }
        }

        const processor = ctx.createScriptProcessor(2048, 1, 1);
        processor.onaudioprocess = (ev) => {
          const inputData = ev.inputBuffer.getChannelData(0);
          const { base64, rms } = downsampleFloat32ToPcm16Base64(
            inputData,
            ctx.sampleRate,
            VOICE_CONFIG.INPUT_SAMPLE_RATE,
          );
          handleAudioFrame(base64, rms);
        };
        source.connect(processor);
        processor.connect(muteGain);
        muteGain.connect(ctx.destination);
        captureNodeRef.current = processor;
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to start voice session");
      setStatus("error");
      await stopSession("error");
    } finally {
      isStartingRef.current = false;
    }
  }, [appendTranscript, flushPlaybackBuffer, handleToolCall, opts, playPcmChunk, stopSession]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const onVisibilityChange = () => {
      if (!sessionMetaRef.current) return;
      if (document.visibilityState === "hidden") {
        visibilityTimerRef.current = setTimeout(() => {
          void stopSession("visibility_timeout", true);
        }, VOICE_CONFIG.VISIBILITY_GRACE_MS);
      } else if (visibilityTimerRef.current) {
        clearTimeout(visibilityTimerRef.current);
        visibilityTimerRef.current = null;
      }
    };

    const onPageHide = () => {
      if (sessionMetaRef.current) {
        void stopSession("pagehide", true);
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onPageHide);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onPageHide);
    };
  }, [stopSession]);

  const notifyRouteChange = useCallback((snapshot: PageContextSnapshot) => {
    if (!transportRef.current) return;
    if (!isAgentSpeakingRef.current) {
      transportRef.current.sendContextUpdate(snapshot);
    } else {
      pendingContextUpdateRef.current = snapshot;
    }
  }, []);

  const togglePause = useCallback(() => {
    const next = !isPausedRef.current;
    isPausedRef.current = next;
    setIsPaused(next);
    watchdogRef.current?.setOsPaused(next);
    if (next) {
      flushPlaybackBuffer();
      setIsUserSpeaking(false);
    }
  }, [flushPlaybackBuffer]);

  const sendTextMessage = useCallback(
    (text: string): boolean => {
      const clean = text.trim();
      if (!clean || !transportRef.current || status !== "connected") return false;
      appendTranscript("user", clean, true);
      memoryRef.current.addTurn("user", clean);
      watchdogRef.current?.recordUserActivity();
      obsRef.current?.markUserTurnEnd();
      transportRef.current.sendText(clean);
      return true;
    },
    [appendTranscript, status],
  );

  const switchMic = useCallback(async (deviceId: string) => {
    const ctx = audioCtxRef.current;
    if (!ctx || !captureNodeRef.current || !deviceId) return;
    try {
      micSourceRef.current?.disconnect();
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      const nextStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: { exact: deviceId },
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micStreamRef.current = nextStream;
      const nextSource = ctx.createMediaStreamSource(nextStream);
      micSourceRef.current = nextSource;
      nextSource.connect(captureNodeRef.current);
      setActiveMicId(nextStream.getAudioTracks()[0]?.getSettings?.().deviceId || deviceId);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to switch microphone");
    }
  }, []);

  return {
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
    resumeFromOsInterrupt: () => {
      void audioCtxRef.current?.resume();
      isPausedRef.current = false;
      setIsPaused(false);
      watchdogRef.current?.setOsPaused(false);
      setStatus("connected");
    },
  };
}
