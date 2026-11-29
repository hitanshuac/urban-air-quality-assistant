import { z } from "zod";
import { AirQualitySnapshotSchema, UserProfileSchema } from "@/lib/telemetry-schemas";

/** Interactive toggle inputs for the personal exposure and emission simulator. */
export const ChoiceSimulatorInputSchema = z.object({
  switchToMetroOrBus: z.boolean(),
  wearN95Mask: z.boolean(),
  runHepaPurifier: z.boolean(),
  shiftOutdoorToVentilationWindow: z.boolean(),
});

/** Deterministic simulator output tagged explicitly as an estimated model. */
export const ChoiceImpactResultSchema = z.object({
  estimatedMode: z.literal("estimated_model"),
  baselineDailyExposurePm25: z.number().nonnegative(),
  mitigatedDailyExposurePm25: z.number().nonnegative(),
  exposureReductionPct: z.number().min(0).max(95),
  avoidedCo2KgPerWeek: z.number().nonnegative(),
  avoidedTailpipePm25GramsPerWeek: z.number().nonnegative(),
  disclaimer: z.string().min(1),
});

/** Provenance metadata attached to every advisory and chat response. */
export const GenAiMetaSchema = z.object({
  mode: z.enum(["live_gemini", "deterministic_fallback"]),
  model: z.string().min(1),
  fallbackReason: z.string().optional(),
});

/** Single Morning, Afternoon, or Evening structured routine recommendation card. */
export const RoutineSlotCardSchema = z.object({
  period: z.enum(["morning", "afternoon", "evening"]),
  riskLevel: z.enum(["low", "moderate", "high", "critical"]),
  windowLabel: z.string().min(1),
  action: z.string().min(1),
  directImpact: z.string().min(1),
});

/** Setup-aware indoor mitigation card adhering to household purifier and budget constraints. */
export const IndoorHackCardSchema = z.object({
  title: z.string().min(1),
  steps: z.string().min(1),
  estimatedImpact: z.string().min(1),
  costTag: z.enum(["free", "low_cost", "uses_existing_hepa"]),
});

/** Request body schema for `POST /api/advisory`. */
export const AdvisoryRequestSchema = z.object({
  snapshot: AirQualitySnapshotSchema,
  profile: UserProfileSchema,
});

/** Full structured advisory payload returned by `POST /api/advisory`. */
export const AdvisoryResponseSchema = z.object({
  headline: z.string().min(1),
  routine: z.array(RoutineSlotCardSchema).length(3),
  indoorHacks: z.array(IndoorHackCardSchema).min(2).max(5),
  communityRippleNote: z.string().min(1),
  meta: GenAiMetaSchema,
});

/** Gemini JSON payload schema without server-injected `meta` provenance. */
export const AdvisoryPayloadSchema = AdvisoryResponseSchema.omit({ meta: true });

/** Single conversation turn validated inside chat history payloads. */
export const ChatTurnSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(2000),
});

/** Request body schema for `POST /api/chat`. */
export const ChatRequestSchema = z.object({
  snapshot: AirQualitySnapshotSchema,
  profile: UserProfileSchema,
  history: z.array(ChatTurnSchema).max(10).default([]),
  message: z.string().trim().min(1).max(1000),
});

/** Grounded English/Hinglish/Hindi chat response returned by `POST /api/chat`. */
export const ChatResponseSchema = z.object({
  reply: z.string().min(1),
  languageDetected: z.enum(["en", "hinglish", "hi"]),
  citedNumbers: z.array(z.string()),
  meta: GenAiMetaSchema,
});

/** Gemini JSON chat payload schema without server-injected `meta` provenance. */
export const ChatPayloadSchema = ChatResponseSchema.omit({ meta: true });

export type ChoiceSimulatorInput = z.infer<typeof ChoiceSimulatorInputSchema>;
export type ChoiceImpactResult = z.infer<typeof ChoiceImpactResultSchema>;
export type AdvisoryResponse = z.infer<typeof AdvisoryResponseSchema>;
export type ChatResponse = z.infer<typeof ChatResponseSchema>;
