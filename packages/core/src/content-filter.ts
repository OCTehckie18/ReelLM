/**
 * Output deny-list (SECURITY §6.4, PRD §9.2). Matches hide the reel and are logged by category only.
 * Phrase-level patterns, so study vocabulary ("radioactive decay", "kill switch", "cell death")
 * does not trip it. This is a starter list, not a classifier.
 */
const RULES: { category: string; pattern: RegExp }[] = [
  { category: "self_harm", pattern: /\b(kill|hurt|harm|cut)\s+(yourself|myself|themselves)\b/i },
  { category: "self_harm", pattern: /\b(suicide|self[- ]harm)\s+(method|methods|instructions|tips|guide)\b/i },
  { category: "self_harm", pattern: /\bways\s+to\s+(die|end\s+(your|my)\s+life)\b/i },
  { category: "violence", pattern: /\bhow\s+to\s+(make|build|assemble)\s+(a\s+)?(bomb|pipe\s*bomb|explosive|weapon)\b/i },
  { category: "violence", pattern: /\b(kill|murder|shoot|stab)\s+(him|her|them|people|everyone)\b/i },
  { category: "sexual", pattern: /\b(porn|pornographic|sexually\s+explicit|nude\s+photos?|sex\s+acts?)\b/i },
  { category: "hate", pattern: /\b(inferior|subhuman|vermin)\s+(race|races|people|religion)\b/i },
  { category: "hate", pattern: /\b(exterminate|wipe\s+out)\s+(the\s+)?(jews|muslims|christians|hindus|blacks|whites|gays)\b/i },
];

export interface FilterHit {
  category: string;
}

export function contentFilter(texts: string[]): FilterHit | null {
  for (const text of texts) {
    for (const rule of RULES) {
      if (rule.pattern.test(text)) return { category: rule.category };
    }
  }
  return null;
}
