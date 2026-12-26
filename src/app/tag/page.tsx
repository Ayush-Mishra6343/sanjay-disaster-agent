"use client";

import { QRCodeSVG } from "qrcode.react";
import { Printer, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSanjay } from "@/lib/sanjay-store";

export default function PrintableTagsPage() {
  const { activeCase } = useSanjay();

  const primaryZone = activeCase.clinicalObservations[0]?.bodyZone;
  const primarySlug = primaryZone
    ? primaryZone.toUpperCase().replace(/[^A-Z0-9]+/g, "-")
    : "ASSESSMENT";

  const tags = [
    {
      tagId: activeCase.tagId,
      role: "PRIMARY WRIST TAG",
      triage: activeCase.triage ?? "UNASSIGNED",
      summary: `v${activeCase.alertVersion}|${primarySlug}`,
      coords: `${activeCase.location.lat.toFixed(4)},${activeCase.location.lng.toFixed(4)}`,
      note: "Hand this physical tag to your teammate for live webcam arrival scan on /hospital.",
    },
    {
      tagId: "SJ-999",
      role: "TEST DECOY · MISMATCH CHECK",
      triage: "YELLOW",
      summary: "v1|WRONG-TAG-TEST",
      coords: "26.4792,80.3117",
      note: "Scan this decoy first on /hospital to confirm the system blocks wrong-patient handoffs.",
    },
  ];

  return (
    <div className="flex-1 w-full p-4 lg:p-8 pb-24 sm:pb-14 max-w-4xl mx-auto space-y-6">
      <div className="no-print surface-panel rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">
            Thermal Offline QR Wrist Tags
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            High-contrast offline wrist tags formatted for fast ER webcam scanning and printing.
          </p>
        </div>
        <Button size="sm" variant="ops" className="rounded-full px-4" onClick={() => window.print()}>
          <Printer className="h-3.5 w-3.5" strokeWidth={1.5} />
          Print Receipts
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {tags.map((t) => {
          const payload = `${t.tagId}|${t.triage}|${t.summary}|${t.coords}`;
          return (
            <div key={t.tagId} className="space-y-2">
              <div className="bg-[#FFFFFF] text-[#09090B] border border-dashed border-[#A1A1AA] rounded-lg p-6 flex flex-col gap-5 shadow-[0_24px_48px_-12px_rgba(0,0,0,0.65)] print:shadow-none print:border-2 print:border-black print:rounded-none">
                {/* Receipt Header */}
                <div className="flex items-start justify-between border-b border-dashed border-[#09090B]/30 pb-3">
                  <div>
                    <div className="font-mono-nums text-[10px] font-semibold tracking-[0.16em] uppercase text-[#52525B]">
                      SANJAY · {t.role}
                    </div>
                    <div className="font-mono-nums text-4xl font-bold tracking-tight mt-0.5">
                      {t.tagId}
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-[4px] font-mono-nums text-[11px] font-bold uppercase ${
                      t.triage === "RED"
                        ? "bg-[#DC2626] text-white"
                        : t.triage === "UNASSIGNED"
                        ? "bg-[#09090B] text-white"
                        : "bg-[#F59E0B] text-[#09090B]"
                    }`}
                  >
                    {t.triage === "AMBER" ? "YELLOW" : t.triage}
                  </span>
                </div>

                {/* High-Quiet-Zone jsQR-Optimized Code */}
                <div className="flex items-center justify-center py-3 bg-white">
                  <QRCodeSVG value={payload} size={184} level="M" includeMargin />
                </div>

                {/* Receipt Metadata Rows */}
                <div className="border-t border-dashed border-[#09090B]/30 pt-3 space-y-1.5 font-mono-nums text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-[#71717A]">GPS</span>
                    <span className="font-medium">{t.coords}</span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[#71717A]">PAYLOAD</span>
                    <span className="font-medium break-all leading-snug">{payload}</span>
                  </div>
                </div>

                {/* Perforated Tear-Off Line */}
                <div className="flex items-center gap-2 pt-1 text-[#71717A] text-[10px] font-mono-nums">
                  <Scissors className="h-3 w-3 shrink-0" strokeWidth={1.5} />
                  <div className="flex-1 border-t border-dashed border-[#71717A]" />
                  <span>TEAR / AFFIX WRIST</span>
                </div>
              </div>
              <p className="no-print text-[11px] text-[var(--text-muted)] px-1">{t.note}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
