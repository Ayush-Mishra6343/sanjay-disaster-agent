/**
 * Single source of truth for Sarvam AI multilingual support in SANJAY.
 * - STT (saaras:v4, codemix): 23 Indian languages (auto-detect + explicit hint)
 * - TTS (bulbul:v4-flash): 11 Indian languages verified live
 */

export type SarvamLangCode =
  | "en-IN"
  | "hi-IN"
  | "bn-IN"
  | "ta-IN"
  | "te-IN"
  | "mr-IN"
  | "gu-IN"
  | "kn-IN"
  | "ml-IN"
  | "pa-IN"
  | "od-IN";

export interface SarvamLanguageSpec {
  code: SarvamLangCode;
  short: string;
  english: string;
  native: string;
  speaker: "simran_en_customer" | "kavya_hi_conversational";
  placeholder: string;
  hospitalPrompt: string;
  statusPrompt: string;
}

export const SARVAM_LANGUAGES: SarvamLanguageSpec[] = [
  {
    code: "en-IN",
    short: "EN",
    english: "English",
    native: "English",
    speaker: "simran_en_customer",
    placeholder: "Ask: “Which hospital is open?”",
    hospitalPrompt: "Which hospital is open?",
    statusPrompt: "Did SJ-042 arrive?",
  },
  {
    code: "hi-IN",
    short: "HI",
    english: "Hindi",
    native: "हिन्दी",
    speaker: "kavya_hi_conversational",
    placeholder: "पूछें: “कौन सा अस्पताल खाली है?”",
    hospitalPrompt: "कौन सा अस्पताल खाली है?",
    statusPrompt: "क्या SJ-042 अस्पताल पहुँच गए?",
  },
  {
    code: "bn-IN",
    short: "BN",
    english: "Bengali",
    native: "বাংলা",
    speaker: "kavya_hi_conversational",
    placeholder: "জিজ্ঞাসা করুন: “কোন হাসপাতাল খোলা আছে?”",
    hospitalPrompt: "কোন হাসপাতাল খোলা আছে?",
    statusPrompt: "SJ-042 কি হাসপাতালে পৌঁছেছে?",
  },
  {
    code: "ta-IN",
    short: "TA",
    english: "Tamil",
    native: "தமிழ்",
    speaker: "kavya_hi_conversational",
    placeholder: "கேளுங்கள்: “எந்த மருத்துவமனை திறந்துள்ளது?”",
    hospitalPrompt: "எந்த மருத்துவமனை திறந்துள்ளது?",
    statusPrompt: "SJ-042 மருத்துவமனைக்கு வந்தாரா?",
  },
  {
    code: "te-IN",
    short: "TE",
    english: "Telugu",
    native: "తెలుగు",
    speaker: "kavya_hi_conversational",
    placeholder: "అడగండి: “ఏ ఆసుపత్రి ఖాళీగా ఉంది?”",
    hospitalPrompt: "ఏ ఆసుపత్రి ఖాళీగా ఉంది?",
    statusPrompt: "SJ-042 ఆసుపత్రికి చేరుకున్నారా?",
  },
  {
    code: "mr-IN",
    short: "MR",
    english: "Marathi",
    native: "मराठी",
    speaker: "kavya_hi_conversational",
    placeholder: "विचारा: “कोणते रुग्णालय खुले आहे?”",
    hospitalPrompt: "कोणते रुग्णालय खुले आहे?",
    statusPrompt: "SJ-042 रुग्णालयात पोहोचले का?",
  },
  {
    code: "gu-IN",
    short: "GU",
    english: "Gujarati",
    native: "ગુજરાતી",
    speaker: "kavya_hi_conversational",
    placeholder: "પૂછો: “કઈ હોસ્પિટલ ખુલ્લી છે?”",
    hospitalPrompt: "કઈ હોસ્પિટલ ખુલ્લી છે?",
    statusPrompt: "શું SJ-042 હોસ્પિટલ પહોંચ્યા?",
  },
  {
    code: "kn-IN",
    short: "KN",
    english: "Kannada",
    native: "ಕನ್ನಡ",
    speaker: "kavya_hi_conversational",
    placeholder: "ಕೇಳಿ: “ಯಾವ ಆಸ್ಪತ್ರೆ ತೆರೆದಿದೆ?”",
    hospitalPrompt: "ಯಾವ ಆಸ್ಪತ್ರೆ ತೆರೆದಿದೆ?",
    statusPrompt: "SJ-042 ಆಸ್ಪತ್ರೆಗೆ ತಲುಪಿದ್ದಾರಾ?",
  },
  {
    code: "ml-IN",
    short: "ML",
    english: "Malayalam",
    native: "മലയാളം",
    speaker: "kavya_hi_conversational",
    placeholder: "ചോദിക്കുക: “ഏത് ആശുപത്രി തുറന്നിട്ടുണ്ട്?”",
    hospitalPrompt: "ഏത് ആശുപത്രി തുറന്നിട്ടുണ്ട്?",
    statusPrompt: "SJ-042 ആശുപത്രിയിൽ എത്തിയോ?",
  },
  {
    code: "pa-IN",
    short: "PA",
    english: "Punjabi",
    native: "ਪੰਜਾਬੀ",
    speaker: "kavya_hi_conversational",
    placeholder: "ਪੁੱਛੋ: “ਕਿਹੜਾ ਹਸਪਤਾਲ ਖੁੱਲ੍ਹਾ ਹੈ?”",
    hospitalPrompt: "ਕਿਹੜਾ ਹਸਪਤਾਲ ਖੁੱਲ੍ਹਾ ਹੈ?",
    statusPrompt: "ਕੀ SJ-042 ਹਸਪਤਾਲ ਪਹੁੰਚ ਗਏ?",
  },
  {
    code: "od-IN",
    short: "OD",
    english: "Odia",
    native: "ଓଡ଼ିଆ",
    speaker: "kavya_hi_conversational",
    placeholder: "ପଚାରନ୍ତୁ: “କେଉଁ ଡାକ୍ତରଖାନା ଖୋଲା ଅଛି?”",
    hospitalPrompt: "କେଉଁ ଡାକ୍ତରଖାନା ଖୋଲା ଅଛି?",
    statusPrompt: "SJ-042 ଡାକ୍ତରଖାନାରେ ପହଞ୍ଚିଲେ କି?",
  },
];

export const SARVAM_LANG_MAP = new Map<string, SarvamLanguageSpec>(
  SARVAM_LANGUAGES.map((l) => [l.code, l])
);

export const SARVAM_TTS_CODES = new Set<string>(SARVAM_LANGUAGES.map((l) => l.code));

/** Additional Indic STT codes supported by Sarvam saaras:v4 (23 total). */
export const SARVAM_STT_ALLOWED_CODES = new Set<string>([
  ...SARVAM_TTS_CODES,
  "as-IN",
  "brx-IN",
  "doi-IN",
  "kok-IN",
  "ks-IN",
  "mai-IN",
  "mni-IN",
  "ne-IN",
  "sa-IN",
  "sat-IN",
  "sd-IN",
  "ur-IN",
  "unknown",
]);

export function getSarvamLanguage(code?: string | null): SarvamLanguageSpec {
  if (code && SARVAM_LANG_MAP.has(code)) {
    return SARVAM_LANG_MAP.get(code)!;
  }
  return SARVAM_LANGUAGES[0];
}
