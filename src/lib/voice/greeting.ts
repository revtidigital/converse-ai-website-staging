import type { VoiceLocale } from "./types";

export const GREETINGS: Record<VoiceLocale, string> = {
  en: "Hi! I'm Converse AI's live voice assistant. How can I help you today?",
  hinglish: "Hi! I'm Converse AI's live voice assistant. How can I help you today?",
};

/**
 * Always start in English per product requirement; the model switches to
 * Hindi/Hinglish only after the user speaks in Hindi or Hinglish.
 */
export function detectVoiceLocale(): VoiceLocale {
  return "en";
}

export function getGreetingText(locale: VoiceLocale): string {
  return GREETINGS[locale] || GREETINGS.en;
}
