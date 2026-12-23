const WORD_DIGITS: Record<string, string> = {
  zero: "0",
  oh: "0",
  shunya: "0",
  one: "1",
  ek: "1",
  two: "2",
  do: "2",
  three: "3",
  teen: "3",
  four: "4",
  char: "4",
  chaar: "4",
  five: "5",
  paanch: "5",
  panch: "5",
  six: "6",
  chhe: "6",
  che: "6",
  seven: "7",
  saat: "7",
  sat: "7",
  eight: "8",
  aath: "8",
  ath: "8",
  nine: "9",
  nau: "9",
  no: "9",
};

const HINGLISH_NUMBERS: Record<string, number> = {
  ek: 1,
  one: 1,
  do: 2,
  two: 2,
  teen: 3,
  three: 3,
  char: 4,
  chaar: 4,
  four: 4,
  paanch: 5,
  panch: 5,
  five: 5,
  chhe: 6,
  six: 6,
  saat: 7,
  seven: 7,
  aath: 8,
  eight: 8,
  nau: 9,
  nine: 9,
  das: 10,
  ten: 10,
  bees: 20,
  twenty: 20,
  tees: 30,
  thirty: 30,
  chalis: 40,
  forty: 40,
  pachas: 50,
  fifty: 50,
  saath: 60,
  sixty: 60,
  sattar: 70,
  seventy: 70,
  assi: 80,
  eighty: 80,
  nabbe: 90,
  ninety: 90,
  sau: 100,
  hundred: 100,
};

const INDIAN_MULTIPLIERS: Record<string, number> = {
  hazaar: 1_000,
  hazar: 1_000,
  thousand: 1_000,
  k: 1_000,
  lakh: 100_000,
  lac: 100_000,
  lakhs: 100_000,
  crore: 10_000_000,
  crores: 10_000_000,
  cr: 10_000_000,
};

/**
 * Normalizes voice-transcribed email addresses:
 * e.g. "john dot doe at the rate gmail dot com" -> "john.doe@gmail.com"
 */
export function normalizeSpokenEmail(raw: string): string {
  const base = raw
    .trim()
    .toLowerCase()
    .replace(/\b(at the rate of|at the rate|attherate)\b/g, "@");
  const withAt = base.includes("@") ? base : base.replace(/\bat\b/, "@");
  return withAt
    .replace(/\b(dot)\b/g, ".")
    .replace(/\b(underscore)\b/g, "_")
    .replace(/\b(dash|hyphen)\b/g, "-")
    .replace(/\s+/g, "")
    .replace(/\.{2,}/g, ".");
}

/**
 * Normalizes spoken English/Hinglish phone numbers including "double" / "triple":
 * e.g. "plus nine one nine eight double two 123456" -> "+919822123456"
 */
export function normalizeSpokenPhone(raw: string): string {
  const cleaned = raw.trim().toLowerCase();
  const hasPlus = cleaned.startsWith("+") || /\bplus\b/.test(cleaned);
  const tokens = cleaned
    .replace(/^\+/, "")
    .replace(/\bplus\b/g, "")
    .replace(/[-()]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  let digits = "";
  let repeat = 1;

  for (const token of tokens) {
    if (token === "double") {
      repeat = 2;
      continue;
    }
    if (token === "triple") {
      repeat = 3;
      continue;
    }

    if (/^\d+$/.test(token)) {
      digits += repeat > 1 && token.length === 1 ? token.repeat(repeat) : token;
      repeat = 1;
      continue;
    }

    const mapped = WORD_DIGITS[token];
    if (mapped !== undefined) {
      digits += mapped.repeat(repeat);
      repeat = 1;
    } else {
      repeat = 1;
    }
  }

  return hasPlus ? `+${digits}` : digits;
}

/**
 * Formats a phone number into chunked digits for clear verbal read-back:
 * e.g. "9822123456" -> "9822-123-456"
 */
export function formatPhoneChunkedReadback(phone: string): string {
  const digits = phone.replace(/[^\d]/g, "");
  if (digits.length === 10) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  if (digits.length > 10) {
    const cc = digits.slice(0, digits.length - 10);
    const local = digits.slice(-10);
    return `+${cc} ${local.slice(0, 4)}-${local.slice(4, 7)}-${local.slice(7)}`;
  }
  return phone;
}

/**
 * Parses Hinglish budget/currency phrases like "pachas hazaar", "do lakh", "1.5 crore".
 * Returns formatted INR number string or original trimmed input if not a spoken amount.
 */
export function normalizeIndianBudget(raw: string): string {
  const tokens = raw.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return raw.trim();

  let baseNumber: number | null = null;
  let multiplier = 1;

  for (const token of tokens) {
    const num = Number(token.replace(/,/g, ""));
    if (!Number.isNaN(num) && token !== "") {
      baseNumber = (baseNumber ?? 0) + num;
      continue;
    }
    if (HINGLISH_NUMBERS[token] !== undefined) {
      baseNumber = (baseNumber ?? 0) + HINGLISH_NUMBERS[token];
      continue;
    }
    if (INDIAN_MULTIPLIERS[token] !== undefined) {
      multiplier = INDIAN_MULTIPLIERS[token];
    }
  }

  if (baseNumber === null) return raw.trim();
  const total = Math.round(baseNumber * multiplier);
  return total.toLocaleString("en-IN");
}
