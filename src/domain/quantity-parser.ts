export type ParsedQuantity = {
  value: number;
  isApproximate: boolean;
  note?: string;
};

const UNICODE_FRACTIONS: Readonly<Record<string, number>> = {
  "¼": 1 / 4,
  "½": 1 / 2,
  "¾": 3 / 4,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "⅛": 1 / 8,
  "⅜": 3 / 8,
  "⅝": 5 / 8,
  "⅞": 7 / 8,
};

const FRACTION_CHARS = Object.keys(UNICODE_FRACTIONS).join("");
const APPROX_PREFIX = /^(?:about|approximately|approx\.?)\s+/i;
const RANGE_SEPARATOR = /\s+(?:to|–|—)\s+|\s*–\s*|\s*—\s*/i;

function parseSingleNumber(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;

  // Mixed ASCII fraction: "2 1/4", "2 and 1/4", "2-1/4"
  const mixedAscii = cleaned.match(/^(\d+)(?:\s+(?:and\s+)?|-)(\d+)\/(\d+)$/i);
  if (mixedAscii) {
    const whole = Number(mixedAscii[1]);
    const num = Number(mixedAscii[2]);
    const den = Number(mixedAscii[3]);
    if (!Number.isFinite(whole) || !Number.isFinite(num) || !den) return null;
    const total = whole + num / den;
    return total > 0 ? total : null;
  }

  // Mixed Unicode fraction: "1½", "1 ½", "1 and ½"
  const mixedUnicode = cleaned.match(
    new RegExp(`^(\\d+)(?:\\s+(?:and\\s+)?|\\s*)([${FRACTION_CHARS}])$`, "i"),
  );
  if (mixedUnicode) {
    const whole = Number(mixedUnicode[1]);
    const frac = UNICODE_FRACTIONS[mixedUnicode[2]];
    if (!Number.isFinite(whole) || frac === undefined) return null;
    const total = whole + frac;
    return total > 0 ? total : null;
  }

  // Standalone Unicode fraction: "½"
  if (cleaned.length === 1 && cleaned in UNICODE_FRACTIONS) {
    return UNICODE_FRACTIONS[cleaned];
  }

  // Simple ASCII fraction: "3/4"
  const simpleFraction = cleaned.match(/^(\d+)\/(\d+)$/);
  if (simpleFraction) {
    const num = Number(simpleFraction[1]);
    const den = Number(simpleFraction[2]);
    if (!Number.isFinite(num) || !den) return null;
    const total = num / den;
    return total > 0 ? total : null;
  }

  // Decimal or integer: "225", "1.5", "0,5" (European decimal comma), "1,000" (thousands)
  if (/^\d{1,3}(?:,\d{3})+$/.test(cleaned)) {
    const value = Number(cleaned.replace(/,/g, ""));
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (/^\d+(?:[.,]\d+)?$/.test(cleaned)) {
    const value = Number(cleaned.replace(",", "."));
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  return null;
}

export function parseNumericQuantity(rawQuantity: string): ParsedQuantity | null {
  let text = rawQuantity.trim();
  if (!text) return null;
  // Package-size expressions like "1 (14 ounce)" remain unconvertible until audited.
  if (text.includes("(") || text.includes(")")) return null;

  let isApproximate = false;
  if (APPROX_PREFIX.test(text)) {
    text = text.replace(APPROX_PREFIX, "").trim();
    isApproximate = true;
  }

  // Try direct single number first so "1-1/2" is parsed as 1.5, not a range.
  const direct = parseSingleNumber(text);
  if (direct !== null) {
    return {
      value: direct,
      isApproximate,
      note: isApproximate ? `Approximate quantity (${rawQuantity.trim()})` : undefined,
    };
  }

  // Range with "to" / en-dash / em-dash, or hyphen between two standalone numbers ("1-2", "1/2-3/4")
  let rangeParts = text.split(RANGE_SEPARATOR);
  if (rangeParts.length !== 2) {
    const hyphenRange = text.match(/^(.+?)\s*-\s*(.+)$/);
    if (hyphenRange) {
      rangeParts = [hyphenRange[1], hyphenRange[2]];
    }
  }

  if (rangeParts.length === 2) {
    const low = parseSingleNumber(rangeParts[0]);
    const high = parseSingleNumber(rangeParts[1]);
    if (low !== null && high !== null && high >= low) {
      return {
        value: (low + high) / 2,
        isApproximate: true,
        note: `Midpoint of range ${rangeParts[0].trim()}–${rangeParts[1].trim()}`,
      };
    }
  }

  return null;
}
