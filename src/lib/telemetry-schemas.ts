import { z } from "zod";

if (typeof window !== "undefined") {
  z.config({ jitless: true });
}

/** Validates a 6-digit Indian PIN code (first digit 1-9). */
export const IndianPincodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9][0-9]{5}$/, "Enter a valid 6-digit Indian PIN code");

/** Canonical India-bounded centroid coordinates and provenance for a resolved PIN code. */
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

/** Supported CPCB criteria pollutant identifiers. */
export const PollutantKeySchema = z.enum([
  "pm25",
  "pm10",
  "no2",
  "so2",
  "o3",
  "co",
]);

/** Official Indian CPCB NAQI severity band labels. */
export const CpcbCategorySchema = z.enum([
  "Good",
  "Satisfactory",
  "Moderate",
  "Poor",
  "Very Poor",
  "Severe",
]);

/** Normalized pollutant concentration, CPCB sub-index, and unit provenance. */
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

/** Nearby ground monitoring station plotted on the neighborhood map. */
export const CityStationPointSchema = z.object({
  uid: z.string().min(1),
  name: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  distanceKm: z.number().nonnegative(),
  aqiReported: z.number().nullable(),
  observedAtIso: z.string().min(1),
});

/** Single hourly PM2.5 / PM10 forecast point in IST. */
export const HourlyPointSchema = z.object({
  timeIso: z.string().min(1),
  hourLabel: z.string().min(1),
  pm25: z.number().nonnegative(),
  pm10: z.number().nonnegative(),
});

/** Lowest rolling 2-hour PM2.5 window computed from the 24-hour forecast curve. */
export const VentilationWindowSchema = z.object({
  startHour: z.string().min(1),
  endHour: z.string().min(1),
  avgPm25: z.number().nonnegative(),
  peakPm25: z.number().nonnegative(),
  reductionVsPeakPct: z.number().min(0).max(100),
});

/** Canonical Zod-validated environmental telemetry snapshot driving KPIs, charts, maps, and GenAI prompts. */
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

/** Transient in-memory household and commute profile (never persisted as user PII). */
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

export type PincodeLocation = z.infer<typeof PincodeLocationSchema>;
export type PollutantKey = z.infer<typeof PollutantKeySchema>;
export type CpcbCategory = z.infer<typeof CpcbCategorySchema>;
export type PollutantReading = z.infer<typeof PollutantReadingSchema>;
export type CityStationPoint = z.infer<typeof CityStationPointSchema>;
export type HourlyPoint = z.infer<typeof HourlyPointSchema>;
export type AirQualitySnapshot = z.infer<typeof AirQualitySnapshotSchema>;
export type UserProfile = z.infer<typeof UserProfileSchema>;
