export type CulinaryToken = {
  text: string;
  lower: string;
  start: number;
  end: number;
  parenDepth: number;
  afterComma: boolean;
  afterColon: boolean;
  afterDash: boolean;
};

const FRACTION_CHARS = "¼½¾⅓⅔⅛⅜⅝⅞";

// Matches multi-word French spoon units, fractions/ranges/decimals, glued number+unit,
// CJK prefix units, words (including Unicode/CJK), or single punctuation marks.
const TOKEN_REGEX = new RegExp(
  // Multi-word French spoon units ("c. à s.", "c. à soupe", "c. à c.", "c. à café")
  `c\\.\\s*[àa]\\s*(?:soupe|caf[eé]|[sc]\\.?)` +
    `|fl\\.?\\s*ozs?\\.?` +
    // CJK prefix/imprecise units ("大さじ", "小さじ", "カップ", "ひとつまみ", "少々", "適量")
    `|大さじ|小さじ|カップ|ひとつまみ|少々|適量` +
    // Mixed hyphenated fraction ("1-1/2") or simple fraction ("3/4")
    `|\\d+-\\d+\\/\\d+|\\d+\\/\\d+` +
    // Glued integer + Unicode fraction ("1½")
    `|\\d+[${FRACTION_CHARS}]` +
    // Standalone Unicode fraction ("½")
    `|[${FRACTION_CHARS}]` +
    // Number with optional European decimal comma or decimal point ("1,5", "1.5", "1,000", "250")
    `|\\d{1,3}(?:,\\d{3})+` +
    `|\\d+(?:[.,]\\d+)?` +
    // Latin / accented words with internal hyphens or apostrophes ("all-purpose", "d'olive", "extra-virgin")
    `|[\\p{L}]+(?:[-'’][\\p{L}]+)*\\.?` +
    // Punctuation delimiters
    `|[(),;:\\/\\-–—+&]`,
  "giu",
);

const SPLIT_GLUED_CJK = /^([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+)$/u;
const SINGLE_CJK_UNIT = /^(合|片|個|本|枚|束)$/;

export function tokenizeIngredientLine(rawLine: string): CulinaryToken[] {
  const line = rawLine.replace(/[\u00a0\u2009\u202f]/g, " ");
  const tokens: CulinaryToken[] = [];
  let parenDepth = 0;
  let afterComma = false;
  let afterColon = false;
  let afterDash = false;

  TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKEN_REGEX.exec(line)) !== null) {
    const raw = match[0];
    const start = match.index;
    const end = start + raw.length;

    // Split a trailing single CJK counter glued onto a Japanese food noun? No, numbers already
    // separate before counters (e.g. "玉ねぎ 1個" -> "玉ねぎ", "1", "個"), but split trailing
    // unit if CJK text begins with a CJK counter right after a number.
    if (
      tokens.length > 0 &&
      /^\d/.test(tokens[tokens.length - 1].text) &&
      SPLIT_GLUED_CJK.test(raw) &&
      raw.length > 1 &&
      SINGLE_CJK_UNIT.test(raw[0])
    ) {
      const unitChar = raw[0];
      const restChars = raw.slice(1);
      tokens.push({
        text: unitChar,
        lower: unitChar,
        start,
        end: start + 1,
        parenDepth,
        afterComma,
        afterColon,
        afterDash,
      });
      tokens.push({
        text: restChars,
        lower: restChars,
        start: start + 1,
        end,
        parenDepth,
        afterComma,
        afterColon,
        afterDash,
      });
      continue;
    }

    if (raw === "(") {
      tokens.push({
        text: raw,
        lower: raw,
        start,
        end,
        parenDepth,
        afterComma,
        afterColon,
        afterDash,
      });
      parenDepth += 1;
      continue;
    }

    if (raw === ")") {
      parenDepth = Math.max(0, parenDepth - 1);
      tokens.push({
        text: raw,
        lower: raw,
        start,
        end,
        parenDepth,
        afterComma,
        afterColon,
        afterDash,
      });
      continue;
    }

    tokens.push({
      text: raw,
      lower: raw.toLocaleLowerCase("en"),
      start,
      end,
      parenDepth,
      afterComma,
      afterColon,
      afterDash,
    });

    if (parenDepth === 0) {
      if (raw === ",") afterComma = true;
      else if (raw === ":") afterColon = true;
      else if (raw === "-" || raw === "–" || raw === "—") {
        // Only treat standalone dashes (with spaces around them) as clause separators, not range hyphens like "2-3".
        const prevChar = start > 0 ? line[start - 1] : "";
        const nextChar = end < line.length ? line[end] : "";
        if (prevChar === " " || nextChar === " ") {
          afterDash = true;
        }
      }
    }
  }

  return tokens;
}
