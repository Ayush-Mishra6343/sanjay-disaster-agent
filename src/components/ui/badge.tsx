import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 text-[11px] font-medium tracking-[0.01em] whitespace-nowrap",
  {
    variants: {
      variant: {
        neutral:
          "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]",
        red: "border-[var(--triage-red-border)] bg-[var(--triage-red-soft)] text-[var(--triage-red)] font-semibold",
        redSolid: "border-transparent bg-[var(--triage-red-fill)] text-white font-semibold",
        amber:
          "border-[var(--triage-amber-border)] bg-[var(--triage-amber-soft)] text-[var(--triage-amber)] font-semibold",
        amberSolid:
          "border-transparent bg-[var(--triage-amber-fill)] text-[var(--triage-amber-on-fill)] font-semibold",
        green:
          "border-[var(--triage-green-border)] bg-[var(--triage-green-soft)] text-[var(--triage-green)] font-semibold",
        greenSolid: "border-transparent bg-[var(--triage-green-fill)] text-white font-semibold",
        blackSolid:
          "border-[var(--border-strong)] bg-[var(--triage-black)] text-white font-semibold",
        ops: "border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-primary)] font-medium",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
