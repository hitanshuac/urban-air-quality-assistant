import { z } from "zod";

if (typeof window !== "undefined") {
  z.config({ jitless: true });
}

export const IndianPincodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9][0-9]{5}$/, "Enter a valid 6-digit Indian PIN code");

export const PincodeLocationSchema = z.object({
  pincode: IndianPincodeSchema,
  locality: z.string().min(1),
  district: z.string().nullable(),
  state: z.string().min(1),
  lat: z.number().min(6).max(38),
  lon: z.number().min(68).max(98),
  resolvedSource: z.enum([
    "india_pincode_api",
    "open_meteo_geocoding",
    "sqlite_cache",
  ]),
});

export const PollutantKeySchema = z.enum([
  "pm25",
  "pm10",
  "no2",
  "so2",
  "o3",
  "co",
]);

export const CpcbCategorySchema = z.enum([
  "Good",
  "Satisfactory",
  "Moderate",
  "Poor",
  "Very Poor",
  "Severe",
]);

export const PollutantReadingSchema = z.object({
  key: PollutantKeySchema,
  label: z.string().min(1),
  concentration: z.number().nonnegative(),
  unit: z.enum(["ug/m3", "mg/m3"]),
  safeLimit: z.number().positive(),
  subIndex: z.number().min(0).max(500),
  exceedsLimit: z.boolean(),
  isInverseConvertedFromWaqi: z.boolean(),
});

export const CityStationPointSchema = z.object({
  uid: z.string().min(1),
  name: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  distanceKm: z.number().nonnegative(),
  aqiReported: z.number().nullable(),
  observedAtIso: z.string().min(1),
});

export const HourlyPointSchema = z.object({
  timeIso: z.string().min(1),
  hourLabel: z.string().min(1),
  pm25: z.number().nonnegative(),
  pm10: z.number().nonnegative(),
});

export const VentilationWindowSchema = z.object({
  startHour: z.string().min(1),
  endHour: z.string().min(1),
  avgPm25: z.number().nonnegative(),
  peakPm25: z.number().nonnegative(),
  reductionVsPeakPct: z.number().min(0).max(100),
});

export const AirQualitySnapshotSchema = z.object({
  pincode: IndianPincodeSchema,
  location: PincodeLocationSchema,
  provenance: z.object({
    primarySource: z.enum(["WAQI_STATION", "OPEN_METEO_CAMS"]),
    isGriddedFallback: z.boolean(),
    stationName: z.string().min(1),
    stationDistanceKm: z.number().nonnegative().nullable(),
    observedAtIso: z.string().min(1),
    observedAtIst: z.string().min(1),
  }),
  naqi: z.object({
    value: z.number().int().min(0).max(500),
    category: CpcbCategorySchema,
    dominantPollutant: PollutantKeySchema,
    cigaretteEquivalentPerDay: z.number().nonnegative(),
    inversionRisk: z.enum(["LOW", "MODERATE", "HIGH"]),
  }),
  pollutants: z.array(PollutantReadingSchema).length(6),
  weather: z.object({
    temperatureC: z.number(),
    humidityPct: z.number().min(0).max(100),
    windSpeedKmh: z.number().nonnegative(),
  }),
  hourly24h: z.array(HourlyPointSchema).min(1).max(48),
  periodAveragesPm25: z.object({
    morning: z.number().nonnegative(),
    afternoon: z.number().nonnegative(),
    evening: z.number().nonnegative(),
  }),
  bestVentilationWindow: VentilationWindowSchema,
  cityStations: z.array(CityStationPointSchema),
});

export const UserProfileSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  pincode: IndianPincodeSchema,
  workPincode: IndianPincodeSchema.nullable().optional(),
  commuteMode: z.enum(["solo_car", "two_wheeler", "metro_bus", "walk_cycle_wfh"]),
  commuteDistanceKmPerDay: z.number().min(0).max(200),
  commuteDaysPerWeek: z.number().int().min(0).max(7),
  hasAsthmaOrRespiratory: z.boolean(),
  hasYoungChildren: z.boolean(),
  hasSeniors: z.boolean(),
  hasAirPurifier: z.boolean(),
  budgetTier: z.enum(["budget", "standard", "flexible"]),
  outdoorActivity: z.enum([
    "none",
    "morning_jog",
    "evening_walk",
    "kids_evening_play",
    "outdoor_work",
  ]),
});

export const ChoiceSimulatorInputSchema = z.object({
  switchToMetroOrBus: z.boolean(),
  wearN95Mask: z.boolean(),
  runHepaPurifier: z.boolean(),
  shiftOutdoorToVentilationWindow: z.boolean(),
});

export const ChoiceImpactResultSchema = z.object({
  estimatedMode: z.literal("estimated_model"),
  baselineDailyExposurePm25: z.number().nonnegative(),
  mitigatedDailyExposurePm25: z.number().nonnegative(),
  exposureReductionPct: z.number().min(0).max(95),
  avoidedCo2KgPerWeek: z.number().nonnegative(),
  avoidedTailpipePm25GramsPerWeek: z.number().nonnegative(),
  disclaimer: z.string().min(1),
});

export const GenAiMetaSchema = z.object({
  mode: z.enum(["live_gemini", "deterministic_fallback"]),
  model: z.string().min(1),
  fallbackReason: z.string().optional(),
});

export const RoutineSlotCardSchema = z.object({
  period: z.enum(["morning", "afternoon", "evening"]),
  riskLevel: z.enum(["low", "moderate", "high", "critical"]),
  windowLabel: z.string().min(1),
  action: z.string().min(1),
  directImpact: z.string().min(1),
});

export const IndoorHackCardSchema = z.object({
  title: z.string().min(1),
  steps: z.string().min(1),
  estimatedImpact: z.string().min(1),
  costTag: z.enum(["free", "low_cost", "uses_existing_hepa"]),
});

export const AdvisoryRequestSchema = z.object({
  snapshot: AirQualitySnapshotSchema,
  profile: UserProfileSchema,
});

export const AdvisoryResponseSchema = z.object({
  headline: z.string().min(1),
  routine: z.array(RoutineSlotCardSchema).length(3),
  indoorHacks: z.array(IndoorHackCardSchema).min(2).max(5),
  communityRippleNote: z.string().min(1),
  meta: GenAiMetaSchema,
});

export const AdvisoryPayloadSchema = AdvisoryResponseSchema.omit({ meta: true });

export const ChatTurnSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(2000),
});

export const ChatRequestSchema = z.object({
  snapshot: AirQualitySnapshotSchema,
  profile: UserProfileSchema,
  history: z.array(ChatTurnSchema).max(10).default([]),
  message: z.string().trim().min(1).max(1000),
});

export const ChatResponseSchema = z.object({
  reply: z.string().min(1),
  languageDetected: z.enum(["en", "hinglish", "hi"]),
  citedNumbers: z.array(z.string()),
  meta: GenAiMetaSchema,
});

export const ChatPayloadSchema = ChatResponseSchema.omit({ meta: true });

export type PincodeLocation = z.infer<typeof PincodeLocationSchema>;
export type PollutantKey = z.infer<typeof PollutantKeySchema>;
export type CpcbCategory = z.infer<typeof CpcbCategorySchema>;
export type PollutantReading = z.infer<typeof PollutantReadingSchema>;
export type CityStationPoint = z.infer<typeof CityStationPointSchema>;
export type HourlyPoint = z.infer<typeof HourlyPointSchema>;
export type AirQualitySnapshot = z.infer<typeof AirQualitySnapshotSchema>;
export type UserProfile = z.infer<typeof UserProfileSchema>;
export type ChoiceSimulatorInput = z.infer<typeof ChoiceSimulatorInputSchema>;
export type ChoiceImpactResult = z.infer<typeof ChoiceImpactResultSchema>;
export type AdvisoryResponse = z.infer<typeof AdvisoryResponseSchema>;
export type ChatResponse = z.infer<typeof ChatResponseSchema>;

