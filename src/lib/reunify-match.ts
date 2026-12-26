import type { IdTrait, PersonProfile } from "./sanjay-types";

export type MatchTier = "STRONG_DURABLE" | "PARTIAL" | "WEAK_CLOTHING_ONLY";

export const TIER_LABELS: Record<MatchTier, string> = {
  STRONG_DURABLE: "Strong durable-mark lead",
  PARTIAL: "Partial lead — verify carefully",
  WEAK_CLOTHING_ONLY: "Clothing clue only — never standalone ID",
};

/**
 * Shared Hindi + English synonym groups for disaster reunification matching.
 * Kept neutral and factual; durable marks are weighted above transient clothing.
 */
export const SYNONYM_GROUPS: string[][] = [
  ["tattoo", "tattoos", "ink", "motif", "गोदना", "टैटू", "गुदा"],
  ["bird", "birds", "sparrow", "dove", "pigeon", "eagle", "पक्षी", "चिड़िया", "पंछी"],
  ["watch", "wristwatch", "analog", "digital", "strap", "घड़ी", "बेल्ट"],
  ["bangle", "bangles", "bracelet", "kada", "kangan", "चूड़ी", "कड़ा", "कंगन"],
  ["ring", "rings", "chhalla", "अंगूठी", "छल्ला"],
  ["chain", "necklace", "locket", "pendant", "tabeez", "चेन", "माला", "लॉकेट", "ताबीज"],
  ["jewelry", "jewellery", "ornament", "गहना", "आभूषण"],
  ["scar", "scars", "cut", "mark", "wound", "निशान", "घाव", "चोट", "जख्म"],
  ["birthmark", "mole", "तिल", "मस्सा", "जन्मचिह्न"],
  ["blue", "navy", "indigo", "नीला", "नीली", "नीले"],
  ["green", "olive", "हरा", "हरी", "हरे"],
  ["white", "cream", "सफेद", "सफ़ेद", "उजला"],
  ["black", "dark", "matte", "काला", "काली", "काले"],
  ["red", "maroon", "crimson", "लाल", "मैरून"],
  ["yellow", "amber", "mustard", "पीला", "पीली", "पीले"],
  ["grey", "gray", "silver", "steel", "स्लेटी", "चांदी", "चाँदी"],
  ["gold", "golden", "सोना", "सोने", "सुनहरा", "सुनहरी"],
  ["shirt", "tshirt", "kurta", "top", "blouse", "शर्ट", "कमीज", "कमीज़", "कुर्ता", "टीशर्ट"],
  [
    "trouser",
    "trousers",
    "pant",
    "pants",
    "jeans",
    "pajama",
    "dhoti",
    "sari",
    "saree",
    "dupatta",
    "पैंट",
    "जींस",
    "पायजामा",
    "धोती",
    "साड़ी",
    "दुपट्टा",
  ],
  ["clothing", "clothes", "dress", "कपड़े", "कपड़ा", "पहनावा"],
  ["forearm", "arm", "wrist", "hand", "बांह", "बाँह", "हाथ", "कलाई"],
  ["head", "forehead", "face", "brow", "eyebrow", "सिर", "माथा", "माथे", "चेहरा", "भौं"],
  ["leg", "shin", "thigh", "knee", "पैर", "टांग", "टाँग", "घुटना"],
  ["left", "बायां", "बायाँ", "बाईं", "बाएं"],
  ["right", "दायां", "दायाँ", "दाईं", "दाएं"],
  ["male", "man", "boy", "पुरुष", "आदमी", "लड़का"],
  ["female", "woman", "girl", "महिला", "औरत", "लड़की"],
  ["hair", "बाल"],
];

const STOPWORDS = new Set([
  "the",
  "and",
  "with",
  "for",
  "has",
  "was",
  "are",
  "his",
  "her",
  "had",
  "have",
  "that",
  "this",
  "from",
  "not",
  "but",
  "she",
  "him",
  "its",
  "you",
  "our",
  "who",
  "wearing",
  "wore",
  "about",
  "near",
  "on",
  "in",
  "at",
  "का",
  "की",
  "के",
  "है",
  "था",
  "थी",
  "थे",
  "और",
  "में",
  "पर",
  "से",
  "को",
  "एक",
]);

const DURABLE_CATEGORIES = new Set<IdTrait["category"]>([
  "tattoo",
  "scar",
  "birthmark",
  "watch",
  "jewelry",
]);

const PERMANENT_MARK_CATEGORIES = new Set<IdTrait["category"]>([
  "tattoo",
  "scar",
  "birthmark",
]);

const OBSCURED_ASCII_RE = /\b(muddy|soaked|obscured|torn|bloodstained|faded|unreliable)\b/i;
const OBSCURED_HI_TERMS = ["कीचड़", "भीगा", "भीगी", "धुंधला", "फटा", "फटी", "अस्पष्ट"];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isDevanagari(token: string): boolean {
  return /[\u0900-\u097F]/.test(token);
}

/**
 * Extracts normalized search tokens:
 * - ASCII tokens with length >= 3 (stopwords removed)
 * - Devanagari tokens with length >= 2 (stopwords removed)
 */
export function tokenizeQuery(text: string): string[] {
  const normalized = text.toLowerCase();
  const seen = new Set<string>();
  const out: string[] = [];

  const asciiMatches = normalized.match(/[a-z0-9]+/g) ?? [];
  for (const raw of asciiMatches) {
    if (raw.length < 3 || STOPWORDS.has(raw)) continue;
    if (!seen.has(raw)) {
      seen.add(raw);
      out.push(raw);
    }
  }

  const devaMatches = normalized.match(/[\u0900-\u097F]+/g) ?? [];
  for (const raw of devaMatches) {
    if (raw.length < 2 || STOPWORDS.has(raw)) continue;
    if (!seen.has(raw)) {
      seen.add(raw);
      out.push(raw);
    }
  }

  return out;
}

const SYNONYM_LOOKUP = new Map<string, string[]>();
for (const group of SYNONYM_GROUPS) {
  const lowered = group.map((g) => g.toLowerCase());
  for (const term of lowered) {
    const existing = SYNONYM_LOOKUP.get(term);
    if (existing) {
      SYNONYM_LOOKUP.set(term, Array.from(new Set([...existing, ...lowered])));
    } else {
      SYNONYM_LOOKUP.set(term, lowered);
    }
  }
}

function expandToken(token: string): string[] {
  return SYNONYM_LOOKUP.get(token) ?? [token];
}

function textMatchesTerm(haystackLower: string, haystackDevaSet: Set<string>, term: string): boolean {
  if (isDevanagari(term)) {
    return haystackDevaSet.has(term);
  }
  const re = new RegExp(`\\b${escapeRegExp(term)}\\b`, "i");
  return re.test(haystackLower);
}

function isObscuredText(text: string): boolean {
  if (OBSCURED_ASCII_RE.test(text)) return true;
  return OBSCURED_HI_TERMS.some((term) => text.includes(term));
}

function buildDevaTokenSet(text: string): Set<string> {
  const matches = text.toLowerCase().match(/[\u0900-\u097F]+/g) ?? [];
  return new Set(matches);
}

export interface TraitMatchResult {
  score: number;
  tier: MatchTier;
  tierLabel: string;
  matchedTokens: string[];
  matchedTraits: IdTrait[];
  matchedDurableCount: number;
  matchedClothingCount: number;
  hasObscuredClothing: boolean;
}

/**
 * Scores a family/liaison search query against restricted ID traits and an optional
 * person profile using word-boundary ASCII matching, exact Devanagari token matching,
 * and WHO/ICRC-aligned qualitative tiers (never pseudo-probability percentages).
 */
export function scoreTraitMatches(
  query: string,
  traits: IdTrait[],
  personProfile?: PersonProfile | null
): TraitMatchResult {
  const queryTokens = tokenizeQuery(query);
  if (queryTokens.length === 0) {
    return {
      score: 0,
      tier: "PARTIAL",
      tierLabel: TIER_LABELS.PARTIAL,
      matchedTokens: [],
      matchedTraits: [],
      matchedDurableCount: 0,
      matchedClothingCount: 0,
      hasObscuredClothing: false,
    };
  }

  let score = 0;
  let matchedDurableCount = 0;
  let matchedClothingCount = 0;
  let matchedPermanentMark = false;
  let hasObscuredClothing = false;
  const matchedTokensSet = new Set<string>();
  const matchedTraits: IdTrait[] = [];

  for (const trait of traits) {
    const rawHaystack = [
      trait.category,
      trait.bodyZone.replace(/-/g, " "),
      trait.description,
      trait.color,
      trait.conditionNote ?? "",
    ].join(" ");
    const haystackLower = rawHaystack.toLowerCase();
    const haystackDevaSet = buildDevaTokenSet(rawHaystack);

    const traitHits: string[] = [];
    for (const qTok of queryTokens) {
      const variants = expandToken(qTok);
      if (variants.some((v) => textMatchesTerm(haystackLower, haystackDevaSet, v))) {
        traitHits.push(qTok);
      }
    }

    if (traitHits.length === 0) continue;

    matchedTraits.push(trait);
    for (const h of traitHits) matchedTokensSet.add(h);

    const obscured = isObscuredText(`${trait.description} ${trait.conditionNote ?? ""}`);
    if (trait.category === "clothing") {
      matchedClothingCount += 1;
      if (obscured) hasObscuredClothing = true;
      const perHit = obscured ? 0.5 : 1.5;
      score += traitHits.length * perHit;
    } else if (PERMANENT_MARK_CATEGORIES.has(trait.category)) {
      matchedDurableCount += 1;
      matchedPermanentMark = true;
      score += traitHits.length * 4;
    } else if (DURABLE_CATEGORIES.has(trait.category)) {
      matchedDurableCount += 1;
      score += traitHits.length * 3;
    } else {
      score += traitHits.length * 2;
    }
  }

  if (personProfile) {
    const durableText = personProfile.durableMarks ?? "";
    const durableLower = durableText.toLowerCase();
    const durableDeva = buildDevaTokenSet(durableText);

    const clothingText = personProfile.clothing ?? "";
    const clothingLower = clothingText.toLowerCase();
    const clothingDeva = buildDevaTokenSet(clothingText);
    const profileClothingObscured = isObscuredText(clothingText);

    const generalText = [
      personProfile.summaryLine,
      personProfile.complexion ?? "",
      personProfile.hair ?? "",
      personProfile.apparentBuild ?? "",
    ].join(" ");
    const generalLower = generalText.toLowerCase();
    const generalDeva = buildDevaTokenSet(generalText);

    for (const qTok of queryTokens) {
      const variants = expandToken(qTok);
      if (durableText && variants.some((v) => textMatchesTerm(durableLower, durableDeva, v))) {
        matchedTokensSet.add(qTok);
        matchedDurableCount += 1;
        score += 2.5;
      } else if (
        clothingText &&
        variants.some((v) => textMatchesTerm(clothingLower, clothingDeva, v))
      ) {
        matchedTokensSet.add(qTok);
        matchedClothingCount += 1;
        if (profileClothingObscured) hasObscuredClothing = true;
        score += profileClothingObscured ? 0.35 : 0.75;
      } else if (variants.some((v) => textMatchesTerm(generalLower, generalDeva, v))) {
        matchedTokensSet.add(qTok);
        score += 1;
      }
    }
  }

  const matchedTokens = Array.from(matchedTokensSet);
  const roundedScore = Number(score.toFixed(2));

  let tier: MatchTier;
  if (
    matchedDurableCount > 0 &&
    (matchedPermanentMark || matchedTokens.length >= 2 || roundedScore >= 4)
  ) {
    tier = "STRONG_DURABLE";
  } else if (roundedScore > 0 && matchedDurableCount === 0 && matchedClothingCount > 0) {
    tier = "WEAK_CLOTHING_ONLY";
  } else {
    tier = "PARTIAL";
  }

  return {
    score: roundedScore,
    tier,
    tierLabel: TIER_LABELS[tier],
    matchedTokens,
    matchedTraits,
    matchedDurableCount,
    matchedClothingCount,
    hasObscuredClothing,
  };
}
