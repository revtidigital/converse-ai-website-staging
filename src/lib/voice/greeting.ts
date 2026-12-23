import type { VoiceLocale } from "./types";

export const GREETINGS: Record<VoiceLocale, string> = {
  en: "Hi! I'm Converse AI's live voice assistant. Ask me anything about our services, or tell me what you'd like to automate.",
  hinglish:
    "Namaste! Main Converse AI ki live voice assistant hoon. Aap hamari services ke baare me kuch bhi pooch sakte hain, ya bataiye kya automate karna hai.",
};

export function detectVoiceLocale(): VoiceLocale {
  if (typeof navigator === "undefined") return "en";
  const langs = [navigator.language, ...(navigator.languages || [])]
    .filter(Boolean)
    .map((l) => l.toLowerCase());

  if (langs.some((l) => l.startsWith("hi") || l.includes("-in"))) {
    return "hinglish";
  }
  return "en";
}

export function getGreetingText(locale: VoiceLocale): string {
  return GREETINGS[locale] || GREETINGS.en;
}
