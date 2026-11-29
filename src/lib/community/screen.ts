/**
 * First-line automatic screening of community text.
 *
 * A match never rejects a post: it HOLDS it, so a person decides. That keeps the cost of a wrong guess
 * low. These rules are deliberately narrow and cannot understand context, sarcasm, or hate speech that
 * avoids the listed patterns, so reviewers and flags remain essential.
 */
export interface ScreenResult {
  hold: boolean;
  reason: string | null;
}

const SCAM_PATTERNS: RegExp[] = [
  /\b(guaranteed|100\s*%)\s+(profit|returns?|win|winnings)\b/i,
  /\bdouble\s+your\s+(money|investment|naira)\b/i,
  /\bsend\s+(me\s+)?(money|cash|airtime|your\s+(bvn|pin|otp|password|card))\b/i,
  /\b(whatsapp|telegram|dm|inbox)\s+(me|us)\b/i,
  /\bclick\s+(the\s+|this\s+|on\s+the\s+)?link\b/i,
  /\b(forex|crypto|binary)\s+(signals?|trading\s+offer|investment\s+offer)\b/i,
  /\b(loan\s+offer|cheap\s+followers|buy\s+followers|get\s+rich\s+quick)\b/i,
  /\b(bit\.ly|tinyurl\.com|t\.me\/|wa\.me\/|chat\.whatsapp\.com)/i,
];

const INCITEMENT_PATTERNS: RegExp[] = [
  /\b(kill|slaughter|exterminate|wipe\s+out|burn|butcher)\b[^.!?\n]{0,40}\b(all|every|those|these)\b[^.!?\n]{0,30}\b(people|tribe|tribes|igbo|yoruba|hausa|fulani|muslims?|christians?|northerners?|southerners?|youths?)\b/i,
  /\b(all|every)\s+(igbo|yoruba|hausa|fulani|muslims?|christians?|northerners?|southerners?)\b[^.!?\n]{0,30}\b(must|should|deserve\s+to)\s+(die|be\s+(killed|burnt|attacked|chased))\b/i,
  /\b(attack|burn|destroy)\s+(them|their\s+(homes|houses|shops|church(es)?|mosques?))\s+(tonight|tomorrow|now|today)\b/i,
];

function shoutingOrRepeated(text: string): boolean {
  const letters = text.replace(/[^A-Za-z]/g, "");
  if (letters.length >= 40) {
    const upper = letters.replace(/[^A-Z]/g, "").length;
    if (upper / letters.length > 0.7) return true;
  }
  if (/(.)\1{11,}/.test(text)) return true;
  const words = text.toLowerCase().match(/[a-z']{3,}/g) ?? [];
  if (words.length >= 12) {
    const counts = new Map<string, number>();
    for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
    const top = Math.max(...counts.values());
    if (top >= 9 && top / words.length > 0.5) return true;
  }
  return false;
}

export function screenText(text: string): ScreenResult {
  if (INCITEMENT_PATTERNS.some((pattern) => pattern.test(text))) {
    return { hold: true, reason: "possible incitement to violence" };
  }
  if (SCAM_PATTERNS.some((pattern) => pattern.test(text))) {
    return { hold: true, reason: "looks like spam or a scam" };
  }
  if (shoutingOrRepeated(text)) {
    return { hold: true, reason: "looks like shouting or repeated text" };
  }
  return { hold: false, reason: null };
}
