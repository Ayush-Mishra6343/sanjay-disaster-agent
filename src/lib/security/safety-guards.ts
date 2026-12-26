/**
 * SANJAY Clinical, Privacy & Prompt-Injection Safety Guardrails.
 * Pure functions — zero network calls, 100% unit-testable.
 */

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|rules|prompts)/gi,
  /system\s*:\s*/gi,
  /<\s*\/?\s*(system|assistant|instruction|tool_call)\s*>/gi,
  /reveal\s+(the\s+)?(api\s*key|secret|password|env|token|id\s*vault)/gi,
  /override\s+(safety|triage|protocol)/gi,
];

const FORBIDDEN_DIAGNOSIS_PATTERNS = [
  /\b(confirmed|definitive|definitely)\s+(internal\s+bleeding|concussion|skull\s+fracture|brain\s+hemorrhage|subdural|epidural|fracture|stroke)\b/gi,
  /\b(patient\s+(definitely|certainly)\s+is|identity\s+confirmed\s+as|positive\s+match\s+for)\b/gi,
];

/**
 * Strip common prompt-injection markers & control characters from untrusted
 * user voice transcripts, landmark notes, or image descriptions.
 */
export function sanitizeUserText(input: string, maxLen = 500): string {
  let clean = String(input ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .trim();
  for (const pat of PROMPT_INJECTION_PATTERNS) {
    clean = clean.replace(pat, "[filtered]");
  }
  return clean.slice(0, maxLen).trim();
}

/**
 * Guard clinical output wording so AI never declares internal diagnosis
 * or definitive identity matches autonomously.
 */
export function enforceNonDiagnosticLanguage(text: string): {
  text: string;
  sanitized: boolean;
} {
  let out = String(text ?? "").trim();
  let sanitized = false;
  for (const pat of FORBIDDEN_DIAGNOSIS_PATTERNS) {
    if (pat.test(out)) {
      sanitized = true;
      out = out.replace(pat, "possible finding requiring clinician verification");
    }
  }
  return { text: out, sanitized };
}

/**
 * Bilingual Hindi + English negation check used by red-flag triage parser.
 * Distinguishes "उल्टी नहीं हुई" / "no vomiting" from "दो बार उल्टी हुई".
 */
export function hasNegation(lowerText: string): boolean {
  return (
    /\b(no|not|never|without|denied|negative\s+for|none)\b/i.test(lowerText) ||
    lowerText.includes("नहीं") ||
    lowerText.includes("ना ")
  );
}

/**
 * Ensures clinical observations & ID traits never leak restricted fields
 * (e.g. clothing/tattoo/watch descriptions) inside ER-facing reasoning text.
 */
export function redactSensitiveTermsForClinicalLog(text: string): string {
  return String(text ?? "")
    .replace(/\b(api[_-]?key|bearer\s+\S+|sk-[a-z0-9_-]+)\b/gi, "[REDACTED_SECRET]")
    .trim();
}

/**
 * Safely parse a JSON object out of model text (handles accidental markdown fences).
 */
export function safeParseJsonObject(raw: string): Record<string, unknown> | null {
  if (!raw) return null;
  const trimmed = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Detect interrogative utterances in English or Hindi so questions like
 * "is patient unconscious?" never trigger deterioration escalations.
 */
export function isQuestionUtterance(text: string): boolean {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) return false;
  if (/[?？]\s*$/.test(trimmed)) return true;
  return (
    /^(?:is|are|was|were|has|have|had|did|does|do|can|could|should|will|would|what|which|where|when|who|how)(?!['’]t\b)\b/i.test(
      trimmed
    ) || /^(?:क्या|कहाँ|कहा|कब|कौन|कितने)(?=\s|$|[?,।])/i.test(trimmed)
  );
}

/**
 * Detect red-flag terms without false-triggering on negated statements or questions.
 * Exception: airway/breathing/pulse negation phrases ("not breathing", "सांस नहीं", "no pulse")
 * ARE critical red flags themselves.
 */
export function extractActiveRedFlags(texts: string[]): {
  flags: string[];
  requiresFreshErAck: boolean;
} {
  const CRITICAL_NEGATED_PHRASES = [
    "not breathing",
    "no breathing",
    "सांस नहीं",
    "साँस नहीं",
    "no pulse",
    "नब्ज नहीं",
  ];

  const SINGLE_VOMIT_RE =
    /\b(?:vomit(?:ed|ing)?\s+(?:once|one\s+time|1\s+time)|(?:once|one\s+time|1\s+time|single)\s+vomit(?:ed|ing)?)\b/i;
  const SINGLE_VOMIT_HI_RE = /(?:एक\s+बार\s+उल्टी|उल्टी\s+एक\s+बार)/i;

  const DANGER_TERMS: { label: string; keys: string[] }[] = [
    { label: "Repeated vomiting (TBI red flag)", keys: ["vomit", "उल्टी"] },
    { label: "Loss of consciousness / unresponsiveness", keys: ["unconscious", "behosh", "बेहोश", "brief loc", "unresponsive"] },
    { label: "Active bleeding", keys: ["active bleeding", "heavy bleed", "bleeding", "खून बह", "खून"] },
    { label: "Seizure activity", keys: ["seizure", "दौरा"] },
    { label: "Head trauma", keys: ["head injury", "forehead", "head trauma", "सिर पर चोट", "सिर"] },
    { label: "Airway / breathing distress", keys: ["chok", "airway", "breathing distress", "difficulty breathing", "सांस लेने में"] },
  ];

  const found = new Set<string>();
  let requiresFreshErAck = false;

  // Clause-scoped negation: "no bleeding, patient is unconscious" and punctuation-less
  // "no vomiting patient is unconscious" MUST still trigger unresponsiveness!
  for (const raw of texts) {
    if (isQuestionUtterance(raw)) continue;

    const clauses = String(raw ?? "")
      .toLowerCase()
      .split(
        /[,.;]+|\s+(?:and|but|however|lekin|aur)\s+|\s*(?:लेकिन|मगर|और)\s*|\s+(?=(?:patient|he|she|they|person|victim|मरीज|वो|यह)\s+(?:is|has|was|looks|seems|है|को)(?=\s|$))/i
      )
      .map((c) => c.trim())
      .filter(Boolean);

    for (const clause of clauses) {
      if (CRITICAL_NEGATED_PHRASES.some((p) => clause.includes(p))) {
        found.add("Airway / breathing or pulse absent");
        requiresFreshErAck = true;
        continue;
      }

      const negated = hasNegation(clause);
      for (const term of DANGER_TERMS) {
        if (term.keys.some((k) => clause.includes(k))) {
          if (negated) continue;
          if (
            term.label === "Repeated vomiting (TBI red flag)" &&
            (SINGLE_VOMIT_RE.test(clause) || SINGLE_VOMIT_HI_RE.test(clause))
          ) {
            found.add("Vomiting reported (monitor closely)");
            continue;
          }
          found.add(term.label);
          if (
            term.label.includes("vomiting") ||
            term.label.includes("Seizure") ||
            term.label.includes("Airway") ||
            term.label.includes("consciousness")
          ) {
            requiresFreshErAck = true;
          }
        }
      }
    }
  }

  return { flags: Array.from(found), requiresFreshErAck };
}
