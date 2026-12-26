"use client";

import { QRCodeSVG } from "qrcode.react";
import { Printer, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSanjay } from "@/lib/sanjay-store";

function triageBadgeClass(triage: string): string {
  switch (triage) {
    case "RED":
      return "bg-[#dc2626] text-white";
    case "GREEN":
      return "bg-[#047857] text-white";
    case "BLACK":
      return "bg-[#09090b] text-white";
    case "AMBER":
    case "YELLOW":
      return "bg-[#f59e0b] text-[#0b0e14]";
    default:
      return "bg-[#27272a] text-white";
  }
}

export default function PrintableTagsPage() {
  const { activeCase, cases, selectCase } = useSanjay();

  const tags = [
    {
      tagId: activeCase.tagId,
      role: "PRIMARY WRIST TAG",
      triage: activeCase.triage ?? "UNASSIGNED",
      version: `v${activeCase.alertVersion}`,
      note: "Hand this physical tag to your teammate for live webcam arrival scan on /hospital.",
    },
    {
      tagId: "SJ-999",
      role: "TEST DECOY · MISMATCH CHECK",
      triage: "YELLOW",
      version: "DECOY",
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
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Choose patient tag to display"
            value={activeCase.tagId}
            onChange={(e) => selectCase(e.target.value)}
            className="h-9 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-3 text-xs font-mono-nums text-[var(--text-primary)] cursor-pointer"
          >
            {cases.map((c) => (
              <option key={c.tagId} value={c.tagId}>
                {c.tagId}
              </option>
            ))}
          </select>
          <Button size="sm" variant="ops" className="rounded-full px-4" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" strokeWidth={1.5} />
            Print Receipts
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {tags.map((t) => {
          const payload = `${t.tagId}|${t.triage}`;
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
                    className={`px-2.5 py-1 rounded-[4px] font-mono-nums text-[11px] font-bold uppercase ${triageBadgeClass(
                      t.triage
                    )}`}
                  >
                    {t.triage === "AMBER" ? "YELLOW" : t.triage}
                  </span>
                </div>

                {/* High-Quiet-Zone Scanner-Optimized Code (white border + crisp #000 modules) */}
                <div className="flex items-center justify-center py-4 bg-white">
                  <QRCodeSVG
                    value={payload}
                    size={228}
                    level="M"
                    marginSize={4}
                    bgColor="#FFFFFF"
                    fgColor="#000000"
                  />
                </div>

                {/* Receipt Metadata Rows */}
                <div className="border-t border-dashed border-[#09090B]/30 pt-3 space-y-1.5 font-mono-nums text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-[#71717A]">ALERT</span>
                    <span className="font-medium">{t.version}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#71717A]">TOKEN</span>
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
