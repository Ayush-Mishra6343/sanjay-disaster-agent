"use client";

import { useState, useMemo } from "react";
import { Search, ShieldCheck, CheckCircle2, PhoneCall, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSanjay } from "@/lib/sanjay-store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const SYNONYM_GROUPS: string[][] = [
  ["bird", "पक्षी", "चिड़िया"],
  ["tattoo", "टैटू"],
  ["watch", "wristwatch", "घड़ी"],
  ["blue", "नीली", "नीला"],
  ["green", "हरी", "हरा"],
  ["white", "सफेद", "सफ़ेद"],
  ["black", "काली", "काला"],
  ["shirt", "शर्ट", "कमीज", "check", "checkered", "चेक"],
  ["kurta", "कुर्ता"],
  ["scar", "निशान", "चोट"],
  ["bangle", "चूड़ी", "कड़ा", "silver", "चांदी"],
  ["male", "man", "boy", "लड़का", "पुरुष", "भाई", "पिता"],
  ["female", "woman", "girl", "महिला", "लड़की", "बहन", "माँ"],
];

function expandQueryTokens(q: string): string[] {
  const lower = q.toLowerCase();
  const base = lower.split(/[\s,;।.]+/).filter((w) => w.length >= 2);
  const out = new Set<string>(base);
  for (const grp of SYNONYM_GROUPS) {
    if (grp.some((syn) => lower.includes(syn))) {
      grp.forEach((syn) => out.add(syn));
    }
  }
  return Array.from(out);
}

const DURABLE_CATEGORIES = new Set(["tattoo", "scar", "birthmark", "watch", "jewelry"]);

export default function FamilyReunificationPage() {
  const { cases, hospitals, familyInquiries, submitFamilyInquiry } = useSanjay();

  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState(false);
  const [lang, setLang] = useState<"en-IN" | "hi-IN">("en-IN");
  const [reporterName, setReporterName] = useState("");
  const [contact, setContact] = useState("");
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  const rankedMatches = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const tokens = expandQueryTokens(trimmed);
    return cases
      .map((c) => {
        const traitHits = c.idTraits.filter((t) => {
          const hay = `${t.category} ${t.description} ${t.color} ${t.conditionNote ?? ""}`.toLowerCase();
          return tokens.some((tok) => hay.includes(tok));
        });
        const profileHay = `${c.personProfile?.summaryLine ?? ""} ${c.personProfile?.clothing ?? ""} ${c.personProfile?.complexion ?? ""} ${c.personProfile?.hair ?? ""} ${c.personProfile?.durableMarks ?? ""}`.toLowerCase();
        const profileHitCount = tokens.filter((tok) => profileHay.includes(tok)).length;
        const durableCount = traitHits.filter((t) => DURABLE_CATEGORIES.has(t.category)).length;
        const score = Math.min(95, durableCount * 30 + traitHits.length * 14 + profileHitCount * 10);
        const hosp = hospitals.find((h) => h.id === (c.assignedHospitalId || c.recommendedHospitalId));
        return {
          rescueCase: c,
          traitHits,
          durableCount,
          score,
          hospitalName: c.arrivedHospital ?? hosp?.name ?? "Kanpur Coordination Desk",
        };
      })
      .filter((m) => m.score > 0)
      .sort((a, b) => b.score - a.score);
  }, [cases, hospitals, query]);

  const handleSearch = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!query.trim()) {
      toast.info("Enter clothing, watch, tattoo, or appearance details");
      return;
    }
    setSearched(true);
  };

  const handleSubmitInquiry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reporterName.trim() || !contact.trim() || !query.trim()) {
      toast.warning("Please enter your name, phone number, and description.");
      return;
    }
    const created = submitFamilyInquiry({
      reporterName,
      contact,
      query,
      language: lang,
      matchedTagId: selectedTagId ?? rankedMatches[0]?.rescueCase.tagId ?? null,
    });
    setSubmittedId(created.id);
    setReporterName("");
    setContact("");
  };

  const isHi = lang === "hi-IN";

  return (
    <div className="flex-1 w-full">
      <div className="w-full max-w-4xl mx-auto px-4 lg:px-8 pt-6 pb-28 sm:pb-16 space-y-8">
        {/* Compassionate Header */}
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
          <div className="space-y-1.5 max-w-xl">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">
              {isHi ? "परिवार सहायता · किसी अपने को खोजें" : "Family Help Desk · Find Someone"}
            </h1>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {isHi
                ? "कपड़े, घड़ी, टैटू या पहचान के निशान से सभी सक्रिय रेस्क्यू टैग खोजें। गोपनीयता के लिए यहाँ फोटो नहीं दिखाए जाते।"
                : "Search across all rescued tags using clothing, watch, tattoo, or visible marks. No victim photos are shown publicly."}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setLang((l) => (l === "en-IN" ? "hi-IN" : "en-IN"))}
            className="h-9 px-3.5 rounded-full glass-sheet text-xs font-mono-nums font-semibold cursor-pointer shrink-0"
          >
            {isHi ? "Switch to English" : "हिंदी में देखें"}
          </button>
        </header>

        {/* Privacy Notice */}
        <div className="rounded-xl bg-[var(--accent-ops-soft)] px-4 py-3 flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
          <ShieldCheck className="h-4 w-4 text-[var(--accent-ops)] shrink-0 mt-0.5" />
          <span>
            {isHi
              ? "केवल कपड़े पहचान की पुष्टि नहीं करते। किसी भी संभावित मिलान को पुलिस/हेल्प डेस्क अधिकारी ही सत्यापित करेंगे।"
              : "Clothing alone never confirms identity. Every possible lead requires in-person verification by Help Desk or Police Liaison."}
          </span>
        </div>

        {/* Search Form */}
        <form onSubmit={handleSearch} className="surface-panel rounded-2xl p-4 sm:p-5 space-y-3">
          <label htmlFor="family-search-input" className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {isHi ? "विवरण लिखें" : "Describe the missing person"}
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="family-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isHi
                  ? "उदा.: नीली चेक शर्ट, बाएँ हाथ पर पक्षी का टैटू, काली घड़ी…"
                  : "e.g., blue checkered shirt, bird tattoo, black watch, green kurta…"
              }
              className="flex-1 h-11 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-ops-fill)]"
            />
            <Button type="submit" className="h-11 rounded-xl px-5 bg-[var(--text-primary)] text-[var(--bg-canvas)] font-semibold">
              <Search className="h-4 w-4" />
              {isHi ? "खोजें" : "Search Tags"}
            </Button>
          </div>

          <div className="flex flex-wrap gap-2 pt-1 text-xs">
            {[
              "bird tattoo black watch",
              "green kurta silver bangle",
              "scar eyebrow white t-shirt",
            ].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setQuery(sample);
                  setSearched(true);
                }}
                className="rounded-full px-3 py-1 bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {sample}
              </button>
            ))}
          </div>
        </form>

        {/* Ranked Possible Matches (NO face photos!) */}
        {searched && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                {isHi ? `संभावित रिकॉर्ड (${rankedMatches.length})` : `Possible Matches (${rankedMatches.length} of ${cases.length} active tags)`}
              </h2>
              <span className="text-[11px] text-[var(--text-muted)]">
                {isHi ? "सार्वजनिक फोटो बंद हैं" : "Photos withheld for privacy"}
              </span>
            </div>

            {rankedMatches.length === 0 ? (
              <div className="surface-panel rounded-2xl p-6 text-center space-y-2">
                <AlertCircle className="h-5 w-5 text-[var(--text-muted)] mx-auto" />
                <p className="text-sm font-medium">
                  {isHi ? "अभी कोई सीधा मिलान नहीं मिला।" : "No matching record found right now."}
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  {isHi
                    ? "नीचे अपनी पूछताछ दर्ज करें — नया केस जुड़ते ही टीम संपर्क करेगी।"
                    : "Submit an inquiry below so our desk alerts you as soon as a matching person is tagged."}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {rankedMatches.map(({ rescueCase: c, traitHits, durableCount, score, hospitalName }) => {
                  const statusLabel =
                    c.status === "ARRIVED_QR_VERIFIED"
                      ? isHi
                        ? `अस्पताल में पुष्टि हुई (${hospitalName})`
                        : `Confirmed at ${hospitalName}`
                      : c.assignedHospitalId
                      ? isHi
                        ? `${hospitalName} की ओर रवाना`
                        : `Assigned to ${hospitalName}`
                      : isHi
                      ? "घटनास्थल पर सहायता जारी"
                      : "At rescue site (pending hospital handoff)";
                  return (
                    <div
                      key={c.tagId}
                      className="surface-panel rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-nums text-base font-bold">{c.tagId}</span>
                          <span
                            className={cn(
                              "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                              durableCount > 0
                                ? "bg-[var(--triage-green-soft)] text-[var(--triage-green)]"
                                : "bg-[var(--triage-amber-soft)] text-[var(--triage-amber)]"
                            )}
                          >
                            {durableCount > 0
                              ? `${score}% · Durable clue lead`
                              : `${score}% · Clothing only — verify carefully`}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {statusLabel} · {c.location.landmark}
                        </p>
                        {traitHits.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {traitHits.map((t) => (
                              <span
                                key={t.id}
                                className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-primary)]"
                              >
                                {t.category}: {t.description}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <Button
                        size="sm"
                        variant={selectedTagId === c.tagId ? "confirm" : "outline"}
                        className="rounded-xl shrink-0"
                        onClick={() => setSelectedTagId(c.tagId)}
                      >
                        {selectedTagId === c.tagId ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Selected
                          </>
                        ) : isHi ? (
                          "यह रिकॉर्ड चुनें"
                        ) : (
                          "Request Verification"
                        )}
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Submit Family Inquiry Form */}
        <form onSubmit={handleSubmitInquiry} className="surface-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PhoneCall className="h-4 w-4 text-[var(--accent-ops)]" />
              <h2 className="text-sm font-semibold">
                {isHi ? "हेल्प डेस्क पूछताछ दर्ज करें" : "Submit Missing-Person Inquiry"}
              </h2>
            </div>
            {selectedTagId && (
              <span className="font-mono-nums text-xs text-[var(--accent-ops)]">
                Linked: {selectedTagId}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              value={reporterName}
              onChange={(e) => setReporterName(e.target.value)}
              placeholder={isHi ? "आपका नाम" : "Your name"}
              className="h-10 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-ops-fill)]"
            />
            <input
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder={isHi ? "फ़ोन नंबर" : "Phone number"}
              className="h-10 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-ops-fill)]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] text-[var(--text-muted)]">
              {submittedId
                ? `Saved! Reference ID: ${submittedId}. Show this at the Kanpur Help Desk.`
                : isHi
                ? "पुलिस / हॉस्पिटल संपर्क अधिकारी जाँच कर के कॉल करेंगे।"
                : "Generates a reference ID for the Hospital Help Desk / Police Liaison."}
            </span>
            <Button type="submit" size="sm" variant="ops" className="rounded-xl px-4">
              {isHi ? "पूछताछ भेजें" : "Submit Inquiry"}
            </Button>
          </div>
        </form>

        {/* Active Inquiries List */}
        {familyInquiries.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Logged Inquiries ({familyInquiries.length})
            </h2>
            <div className="divide-y divide-[var(--border-hairline)] border-t border-b border-[var(--border-hairline)]">
              {familyInquiries.map((inq) => (
                <div key={inq.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-mono-nums font-bold mr-2">{inq.id}</span>
                    <span className="font-medium">{inq.reporterName}</span>
                    <span className="text-[var(--text-muted)] ml-2">· {inq.query}</span>
                  </div>
                  <div className="font-mono-nums text-[11px] text-[var(--text-muted)]">
                    {inq.matchedTagId ? `Lead: ${inq.matchedTagId} · ` : ""}
                    {inq.createdAt}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
