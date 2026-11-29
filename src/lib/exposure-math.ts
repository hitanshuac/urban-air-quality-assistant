import {
  ARAI_CO2_G_PER_KM,
  EXPOSURE_REDUCTION_FACTORS,
  TAILPIPE_PM25_G_PER_KM,
} from "@/config/cpcb-breakpoints";
import type {
  AirQualitySnapshot,
  ChoiceImpactResult,
  ChoiceSimulatorInput,
  HourlyPoint,
  UserProfile,
} from "@/lib/schemas";

const MORNING_START_HOUR = 6;
const MORNING_END_HOUR = 11;
const AFTERNOON_START_HOUR = 12;
const AFTERNOON_END_HOUR = 17;
const EVENING_START_HOUR = 18;
const EVENING_END_HOUR = 23;
const INVERSION_WIND_THRESHOLD_KMH = 6;
const INVERSION_HUMIDITY_THRESHOLD_PCT = 70;
const INVERSION_PM25_THRESHOLD_UGM3 = 90;
const GRAMS_PER_KG = 1000;
const PERCENT_SCALE = 100;
const MAX_EXPOSURE_REDUCTION_PCT = 95;

/** Rounds a floating-point number to the requested number of decimal places. */
export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** Clamps a numeric value inclusively between `min` and `max`. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function extractHourIst(point: HourlyPoint): number {
  const match = /(\d{2}):\d{2}/.exec(point.hourLabel) ?? /T(\d{2}):/.exec(point.timeIso);
  return match ? Number(match[1]) : 0;
}

function avgPeriod(points: readonly HourlyPoint[], start: number, end: number): number {
  const subset = points.filter((p) => {
    const hour = extractHourIst(p);
    return hour >= start && hour <= end;
  });
  if (subset.length === 0) return 0;
  return roundTo(subset.reduce((sum, p) => sum + p.pm25, 0) / subset.length, 1);
}

/**
 * Computes Morning/Afternoon/Evening PM2.5 period averages and identifies the
 * lowest rolling 2-hour ventilation window across the 24-hour IST forecast curve.
 */
export function computeHourlyAnalytics(hourly24h: readonly HourlyPoint[]): {
  periodAveragesPm25: { morning: number; afternoon: number; evening: number };
  bestVentilationWindow: AirQualitySnapshot["bestVentilationWindow"];
} {
  if (hourly24h.length === 0) {
    return {
      periodAveragesPm25: { morning: 0, afternoon: 0, evening: 0 },
      bestVentilationWindow: { startHour: "00:00", endHour: "02:00", avgPm25: 0, peakPm25: 0, reductionVsPeakPct: 0 },
    };
  }

  const peakPm25 = roundTo(Math.max(...hourly24h.map((p) => p.pm25)), 1);
  let bestIndex = 0;
  let bestAvg = Number.POSITIVE_INFINITY;
  const pairLimit = hourly24h.length > 1 ? hourly24h.length - 1 : 1;
  for (let i = 0; i < pairLimit; i += 1) {
    const next = hourly24h[i + 1] ?? hourly24h[i];
    const windowAvg = (hourly24h[i].pm25 + next.pm25) / 2;
    if (windowAvg < bestAvg) {
      bestAvg = windowAvg;
      bestIndex = i;
    }
  }

  const startPoint = hourly24h[bestIndex];
  const endPoint = hourly24h[bestIndex + 1] ?? startPoint;
  const roundedAvg = roundTo(bestAvg, 1);
  const reductionVsPeakPct =
    peakPm25 > 0 ? roundTo(clamp(((peakPm25 - roundedAvg) / peakPm25) * PERCENT_SCALE, 0, PERCENT_SCALE), 1) : 0;

  return {
    periodAveragesPm25: {
      morning: avgPeriod(hourly24h, MORNING_START_HOUR, MORNING_END_HOUR),
      afternoon: avgPeriod(hourly24h, AFTERNOON_START_HOUR, AFTERNOON_END_HOUR),
      evening: avgPeriod(hourly24h, EVENING_START_HOUR, EVENING_END_HOUR),
    },
    bestVentilationWindow: {
      startHour: startPoint.hourLabel,
      endHour: endPoint.hourLabel,
      avgPm25: roundedAvg,
      peakPm25,
      reductionVsPeakPct,
    },
  };
}

/**
 * Classifies winter thermal inversion trapping risk from surface wind speed,
 * relative humidity, and PM2.5 concentration (`HIGH` = all 3, `MODERATE` = 2, else `LOW`).
 */
export function computeInversionRisk(input: {
  windSpeedKmh: number;
  humidityPct: number;
  pm25Ugm3: number;
}): "LOW" | "MODERATE" | "HIGH" {
  const score =
    Number(input.windSpeedKmh < INVERSION_WIND_THRESHOLD_KMH) +
    Number(input.humidityPct > INVERSION_HUMIDITY_THRESHOLD_PCT) +
    Number(input.pm25Ugm3 > INVERSION_PM25_THRESHOLD_UGM3);
  if (score === 3) return "HIGH";
  if (score === 2) return "MODERATE";
  return "LOW";
}

/**
 * Estimates personal PM2.5 exposure reduction and weekly avoided CO2/tailpipe PM2.5
 * using ARAI/IPCC Indian transport emission factors and household mitigation toggles.
 */
export function computeChoiceImpact(
  snapshot: AirQualitySnapshot,
  profile: UserProfile,
  toggles: ChoiceSimulatorInput,
): ChoiceImpactResult {
  const baselinePm25 = snapshot.pollutants.find((p) => p.key === "pm25")?.concentration ?? 0;
  const weeklyKm = profile.commuteDistanceKmPerDay * profile.commuteDaysPerWeek;
  const baseCo2 = ARAI_CO2_G_PER_KM[profile.commuteMode];
  const metroCo2 = ARAI_CO2_G_PER_KM.metro_bus;
  const canShiftCommute = toggles.switchToMetroOrBus && baseCo2 > metroCo2;

  const avoidedCo2KgPerWeek = canShiftCommute ? roundTo(((baseCo2 - metroCo2) * weeklyKm) / GRAMS_PER_KG, 2) : 0;
  const avoidedTailpipePm25GramsPerWeek = canShiftCommute
    ? roundTo(Math.max(0, (TAILPIPE_PM25_G_PER_KM[profile.commuteMode] - TAILPIPE_PM25_G_PER_KM.metro_bus) * weeklyKm), 2)
    : 0;

  let remainingFraction = 1;
  if (toggles.wearN95Mask) remainingFraction *= 1 - EXPOSURE_REDUCTION_FACTORS.n95Mask;
  if (toggles.runHepaPurifier) remainingFraction *= 1 - EXPOSURE_REDUCTION_FACTORS.hepaPurifier;
  if (toggles.shiftOutdoorToVentilationWindow) {
    const windowFactor = clamp(
      snapshot.bestVentilationWindow.reductionVsPeakPct / PERCENT_SCALE,
      EXPOSURE_REDUCTION_FACTORS.minVentilationShiftFactor,
      EXPOSURE_REDUCTION_FACTORS.maxVentilationShiftFactor,
    );
    remainingFraction *= 1 - windowFactor;
  }
  if (toggles.switchToMetroOrBus && profile.commuteMode === "two_wheeler") {
    remainingFraction *= 1 - EXPOSURE_REDUCTION_FACTORS.enclosedTransitVsTwoWheeler;
  }

  const exposureReductionPct = roundTo(
    clamp((1 - remainingFraction) * PERCENT_SCALE, 0, MAX_EXPOSURE_REDUCTION_PCT),
    1,
  );
  return {
    estimatedMode: "estimated_model",
    baselineDailyExposurePm25: baselinePm25,
    mitigatedDailyExposurePm25: roundTo(baselinePm25 * (1 - exposureReductionPct / PERCENT_SCALE), 1),
    exposureReductionPct,
    avoidedCo2KgPerWeek,
    avoidedTailpipePm25GramsPerWeek,
    disclaimer:
      "Estimated from live outdoor PM2.5 & your household setup (ARAI/IPCC transport & exposure model; not a live indoor sensor).",
  };
}
