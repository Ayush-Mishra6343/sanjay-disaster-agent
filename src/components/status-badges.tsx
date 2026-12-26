"use client";

import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Eye,
  Mic,
  Stethoscope,
  QrCode,
  ShieldAlert,
  PencilLine,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { ProvenanceSource, TriageLevel, CaseStatus } from "@/lib/sanjay-types";

export function TriageBadge({ level }: { level: TriageLevel }) {
  if (!level) {
    return (
      <Badge variant="amber">
        <AlertTriangle className="h-3 w-3" />
        Needs triage
      </Badge>
    );
  }
  switch (level) {
    case "RED":
      return (
        <Badge variant="redSolid">
          <AlertOctagon className="h-3 w-3" />
          RED · Immediate
        </Badge>
      );
    case "AMBER":
      return (
        <Badge variant="amberSolid">
          <AlertTriangle className="h-3 w-3" />
          YELLOW · Delayed
        </Badge>
      );
    case "GREEN":
      return (
        <Badge variant="greenSolid">
          <CheckCircle2 className="h-3 w-3" />
          GREEN · Minor
        </Badge>
      );
    case "BLACK":
      return (
        <Badge variant="blackSolid">
          <XCircle className="h-3 w-3" />
          BLACK · Expectant
        </Badge>
      );
  }
}

export function ProvenanceBadge({
  source,
  verified,
}: {
  source: ProvenanceSource;
  verified?: boolean;
}) {
  const config = {
    AI_VISION: {
      icon: Eye,
      label: verified ? "Vision · Verified" : "Vision · Unverified",
      variant: verified ? "green" : "amber",
    },
    VOICE_RESPONDER: {
      icon: Mic,
      label: verified ? "Voice · Verified" : "Voice · Unverified",
      variant: verified ? "green" : "amber",
    },
    MANUAL_RESPONDER: {
      icon: PencilLine,
      label: verified ? "Manual · Checked" : "Manual · Note",
      variant: verified ? "green" : "ops",
    },
    MEDIC_CONFIRMED: {
      icon: Stethoscope,
      label: "Medic · Confirmed",
      variant: "green",
    },
    QR_VERIFIED: {
      icon: QrCode,
      label: "QR · Verified",
      variant: "green",
    },
  } as const;

  const item = config[source];
  const Icon = item.icon;
  return (
    <Badge variant={item.variant}>
      <Icon className="h-3 w-3" />
      {item.label}
    </Badge>
  );
}

export function CaseStatusBadge({ status }: { status: CaseStatus }) {
  switch (status) {
    case "CAPTURED":
      return <Badge variant="neutral">At scene</Badge>;
    case "ARRIVED_QR_VERIFIED":
      return (
        <Badge variant="greenSolid">
          <CheckCircle2 className="h-3 w-3" />
          Arrived · QR Confirmed
        </Badge>
      );
    case "DETERIORATION_UPDATE":
      return (
        <Badge variant="redSolid">
          <ShieldAlert className="h-3 w-3" />
          v2 Update · Ack Required
        </Badge>
      );
    case "HOSPITAL_DECLINED":
      return (
        <Badge variant="red">
          <XCircle className="h-3 w-3" />
          Declined · Reroute Ready
        </Badge>
      );
    case "ACCEPTED":
    case "RE_ACKNOWLEDGED":
      return (
        <Badge variant="green">
          <CheckCircle2 className="h-3 w-3" />
          {status === "ACCEPTED" ? "Accepted · On the way" : "Re-Acknowledged"}
        </Badge>
      );
    case "ALERT_SENT":
      return (
        <Badge variant="amber">
          <AlertTriangle className="h-3 w-3" />
          Alert Sent · Pending Ack
        </Badge>
      );
    default:
      return <Badge variant="neutral">{status.replaceAll("_", " ")}</Badge>;
  }
}
