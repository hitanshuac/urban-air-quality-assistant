/**
 * Canonical Zod contracts and inferred TypeScript types (Single Source of Truth).
 * Telemetry/profile schemas live in `telemetry-schemas.ts`; GenAI/simulator schemas live in `advisory-schemas.ts`.
 */
export {
  AdvisoryPayloadSchema,
  AdvisoryRequestSchema,
  AdvisoryResponseSchema,
  ChatPayloadSchema,
  ChatRequestSchema,
  ChatResponseSchema,
  ChatTurnSchema,
  ChoiceImpactResultSchema,
  ChoiceSimulatorInputSchema,
  GenAiMetaSchema,
  IndoorHackCardSchema,
  RoutineSlotCardSchema,
  type AdvisoryResponse,
  type ChatResponse,
  type ChoiceImpactResult,
  type ChoiceSimulatorInput,
} from "@/lib/advisory-schemas";

export {
  AirQualitySnapshotSchema,
  CityStationPointSchema,
  CpcbCategorySchema,
  HourlyPointSchema,
  IndianPincodeSchema,
  PincodeLocationSchema,
  PollutantKeySchema,
  PollutantReadingSchema,
  UserProfileSchema,
  VentilationWindowSchema,
  type AirQualitySnapshot,
  type CityStationPoint,
  type CpcbCategory,
  type HourlyPoint,
  type PincodeLocation,
  type PollutantKey,
  type PollutantReading,
  type UserProfile,
} from "@/lib/telemetry-schemas";
