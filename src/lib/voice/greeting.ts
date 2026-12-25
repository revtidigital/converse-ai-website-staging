import type { VoiceLocale } from "./types";

export const GREETINGS: Record<VoiceLocale, string> = {
  en: "Hi! Welcome to Converse AI. I'm your live voice assistant—I can walk you through our AI Voice Agents, WhatsApp automation, case studies, or even help you book a demo right here. What brings you here today?",
  hinglish: "Hi! Welcome to Converse AI. I'm your live voice assistant—I can walk you through our AI Voice Agents, WhatsApp automation, case studies, or even help you book a demo right here. What brings you here today?",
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
