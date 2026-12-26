/**
 * Strict Zod runtime schemas for ALL SANJAY API payloads & agent tool arguments.
 */

import { z } from "zod";

export const BODY_ZONE_ENUM = z.enum([
  "head",
  "neck",
  "chest",
  "abdomen",
  "pelvis",
  "left-shoulder",
  "right-shoulder",
  "left-forearm",
  "right-forearm",
  "left-hand",
  "right-hand",
  "left-thigh",
  "right-thigh",
  "left-shin",
  "right-shin",
  "upper-back",
  "lower-back",
]);

export const TRAFFIC_STATUS_ENUM = z.enum(["CLEAR", "MODERATE", "HEAVY", "BLOCKED"]);

export const HospitalInputSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(120),
  shortName: z.string().min(1).max(60).optional(),
  traumaBeds: z.number().int().min(0).max(500),
  icuFull: z.boolean(),
  etaMinutes: z.number().min(0).max(600),
  status: z.enum(["AVAILABLE", "DECLINED", "ACCEPTED", "REROUTED", "PENDING"]),
  declineReason: z.string().max(240).optional(),
  trafficStatus: TRAFFIC_STATUS_ENUM.optional().default("CLEAR"),
  trafficDelayMin: z.number().min(0).max(300).optional().default(0),
  corridorName: z.string().max(100).optional(),
});

export const AgentRequestSchema = z.object({
  goal: z
    .enum([
      "score_and_route",
      "reroute_after_decline",
      "traffic_rescore",
      "triage_escalation",
      "status_check",
    ])
    .optional()
    .default("score_and_route"),
  tagId: z.string().min(1).max(32).default("SJ-042"),
  triage: z.enum(["RED", "AMBER", "GREEN", "BLACK"]).nullable().optional(),
  status: z
    .enum([
      "CAPTURED",
      "HOSPITAL_QUERYING",
      "HOSPITAL_DECLINED",
      "ALERT_SENT",
      "ACCEPTED",
      "DETERIORATION_UPDATE",
      "RE_ACKNOWLEDGED",
      "ARRIVED_QR_VERIFIED",
    ])
    .optional()
    .default("CAPTURED"),
  alertVersion: z.number().int().min(1).max(99).optional().default(1),
  requiresFreshAck: z.boolean().optional().default(false),
  consciousness: z.string().max(40).optional().default("Unknown"),
  redFlags: z.array(z.string().max(240)).max(25).optional().default([]),
  utterance: z.string().max(500).optional(),
  lang: z.enum(["hi-IN", "en-IN"]).optional().default("hi-IN"),
  assignedHospitalId: z.string().max(64).nullable().optional(),
  arrivedAt: z.string().max(64).optional(),
  arrivedHospital: z.string().max(120).optional(),
  arrivedConfirmedBy: z.string().max(100).optional(),
  hospitals: z.array(HospitalInputSchema).min(1).max(20),
});

export const VerifyQrRequestSchema = z.object({
  rawQr: z.string().min(1).max(240),
  expectedTagId: z.string().min(1).max(32),
  assignedHospitalId: z.string().max(64).nullable(),
  assignedHospitalName: z.string().max(120).optional(),
  requiresFreshAck: z.boolean().default(false),
  alertVersion: z.number().int().min(1).default(1),
  confirmedBy: z.string().min(1).max(100).default("ER Desk"),
});

export const IdTraitInputSchema = z.object({
  id: z.string().min(1).max(64),
  category: z.enum(["tattoo", "scar", "birthmark", "watch", "jewelry", "clothing", "appearance"]),
  bodyZone: BODY_ZONE_ENUM,
  description: z.string().min(1).max(240),
  color: z.string().max(60).default(""),
  conditionNote: z.string().max(240).optional(),
});

export const ReunifyRequestSchema = z.object({
  query: z.string().min(2).max(300),
  actorName: z.string().min(1).max(100),
  actorRole: z.enum(["police_liaison", "er_id_liaison", "command_admin"]),
  reason: z.string().min(3).max(200),
  tagId: z.string().min(1).max(32).default("SJ-042"),
  traits: z.array(IdTraitInputSchema).max(50),
});

export const VisionResponseSchema = z.object({
  personProfile: z
    .object({
      summaryLine: z.string().min(1).max(220),
      complexion: z.string().max(80).optional(),
      hair: z.string().max(80).optional(),
      clothing: z.string().max(160).optional(),
      durableMarks: z.string().max(160).optional(),
      apparentBuild: z.string().max(100).optional(),
    })
    .optional(),
  suggestedTriage: z.enum(["RED", "AMBER", "GREEN"]).optional(),
  triageReason: z.string().max(180).optional(),
  observations: z
    .array(
      z.object({
        bodyZone: BODY_ZONE_ENUM,
        label: z.string().min(1).max(120),
        severityFlag: z.enum(["RED_FLAG", "CAUTION", "INFO"]),
        notes: z.string().max(220),
        box: z
          .tuple([
            z.number().min(0).max(1000),
            z.number().min(0).max(1000),
            z.number().min(0).max(1000),
            z.number().min(0).max(1000),
          ])
          .optional(),
      })
    )
    .max(6)
    .default([]),
  idTraits: z
    .array(
      z.object({
        category: z.enum(["tattoo", "scar", "birthmark", "watch", "jewelry", "clothing", "appearance"]),
        bodyZone: BODY_ZONE_ENUM,
        description: z.string().min(1).max(180),
        color: z.string().max(60).default("Observed"),
        conditionNote: z.string().max(180).optional(),
      })
    )
    .max(8)
    .default([]),
});

export type HospitalInput = z.infer<typeof HospitalInputSchema>;
export type AgentRequest = z.infer<typeof AgentRequestSchema>;
export type VerifyQrRequest = z.infer<typeof VerifyQrRequestSchema>;
export type ReunifyRequest = z.infer<typeof ReunifyRequestSchema>;
export type IdTraitInput = z.infer<typeof IdTraitInputSchema>;
