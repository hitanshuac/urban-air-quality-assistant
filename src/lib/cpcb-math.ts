import {
  CPCB_CATEGORY_STYLES,
  CPCB_POLLUTANT_CONFIG,
  US_EPA_INVERSE_CONFIG,
} from "@/config/cpcb-breakpoints";
import {
  clamp,
  computeChoiceImpact,
  computeHourlyAnalytics,
  computeInversionRisk,
  roundTo,
} from "@/lib/exposure-math";
import type { CpcbCategory, PollutantKey, PollutantReading } from "@/lib/schemas";

const UGM3_PER_MGM3 = 1000;
const CO_DECIMALS = 3;
const MAX_AQI_VALUE = 500;
const BERKELEY_EARTH_PM25_PER_CIGARETTE = 22;
const EARTH_RADIUS_KM = 6371;
const DEGREES_HALF_CIRCLE = 180;

export { computeChoiceImpact, computeHourlyAnalytics, computeInversionRisk };

/** Converts Open-Meteo Carbon Monoxide (`ug/m3`) to CPCB `mg/m3` units. */
export function normalizeCoUgm3ToMgm3(coUgm3: number): number {
  if (!Number.isFinite(coUgm3) || coUgm3 <= 0) return 0;
  return roundTo(coUgm3 / UGM3_PER_MGM3, CO_DECIMALS);
}

/**
 * Inverts a WAQI US-EPA AQI sub-index (0-500) back into raw concentration (`ug/m3`)
 * before applying official Indian CPCB NAQI breakpoints.
 */
export function inverseUsEpaToUgm3(
  pollutant: PollutantKey,
  usAqi: number | null | undefined,
): number | null {
  if (usAqi === null || usAqi === undefined || !Number.isFinite(usAqi)) return null;
  if (usAqi <= 0) return 0;
  const clampedAqi = Math.min(MAX_AQI_VALUE, usAqi);
  const { ugm3PerEpaUnit, segments } = US_EPA_INVERSE_CONFIG[pollutant];
  const seg = segments.find((s) => clampedAqi >= s.iLo && clampedAqi <= s.iHi) ?? segments[segments.length - 1];
  const ratio = (clampedAqi - seg.iLo) / (seg.iHi - seg.iLo);
  return roundTo((seg.bLo + ratio * (seg.bHi - seg.bLo)) * ugm3PerEpaUnit, 2);
}

/** Computes the Indian CPCB NAQI sub-index (0-500) for a single criteria pollutant concentration. */
export function computeCpcbSubIndex(pollutant: PollutantKey, concentration: number): number {
  if (!Number.isFinite(concentration) || concentration <= 0) return 0;
  const { cpcbSegments } = CPCB_POLLUTANT_CONFIG[pollutant];
  const seg = cpcbSegments.find((s) => concentration <= s.bHi) ?? cpcbSegments[cpcbSegments.length - 1];
  const raw = ((seg.iHi - seg.iLo) / (seg.bHi - seg.bLo)) * (concentration - seg.bLo) + seg.iLo;
  return Math.round(clamp(raw, 0, MAX_AQI_VALUE));
}

/** Maps a numeric CPCB NAQI score (0-500) to its official severity category label. */
export function getCpcbCategory(naqi: number): CpcbCategory {
  const rounded = Math.round(clamp(naqi, 0, MAX_AQI_VALUE));
  return CPCB_CATEGORY_STYLES.find((b) => rounded >= b.min && rounded <= b.max)?.key ?? "Severe";
}

/**
 * Computes overall Indian CPCB NAQI as the maximum sub-index across all 6 criteria
 * pollutants (`PM2.5`, `PM10`, `NO2`, `SO2`, `O3`, `CO [mg/m3]`) and identifies the dominant species.
 */
export function computeCpcbNaqi(
  concentrations: Record<PollutantKey, number>,
  waqiConvertedKeys?: ReadonlySet<PollutantKey>,
): {
  value: number;
  category: CpcbCategory;
  dominantPollutant: PollutantKey;
  readings: PollutantReading[];
} {
  const keys: PollutantKey[] = ["pm25", "pm10", "no2", "so2", "o3", "co"];
  const readings: PollutantReading[] = keys.map((key) => {
    const meta = CPCB_POLLUTANT_CONFIG[key];
    const conc =
      Number.isFinite(concentrations[key]) && concentrations[key] > 0
        ? roundTo(concentrations[key], key === "co" ? 2 : 1)
        : 0;
    const subIndex = computeCpcbSubIndex(key, conc);
    return {
      key,
      label: meta.label,
      concentration: conc,
      unit: meta.unit,
      safeLimit: meta.safeLimit,
      subIndex,
      exceedsLimit: conc > meta.safeLimit,
      isInverseConvertedFromWaqi: waqiConvertedKeys?.has(key) ?? false,
    };
  });

  const dominant = readings.reduce((max, item) => (item.subIndex > max.subIndex ? item : max), readings[0]);
  return {
    value: dominant.subIndex,
    category: getCpcbCategory(dominant.subIndex),
    dominantPollutant: dominant.key,
    readings,
  };
}

/** Computes Berkeley Earth cigarette equivalence (`round(PM2.5 / 22, 1)` cigarettes/day). */
export function computeCigaretteEquivalent(pm25Ugm3: number): number {
  if (!Number.isFinite(pm25Ugm3) || pm25Ugm3 <= 0) return 0;
  return roundTo(pm25Ugm3 / BERKELEY_EARTH_PM25_PER_CIGARETTE, 1);
}

/** Computes great-circle Haversine distance in kilometers between two WGS84 coordinates. */
export function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / DEGREES_HALF_CIRCLE;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return roundTo(EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)), 2);
}
