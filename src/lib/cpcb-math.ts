import {
  ARAI_CO2_G_PER_KM,
  CPCB_CATEGORY_STYLES,
  CPCB_POLLUTANT_CONFIG,
  EXPOSURE_REDUCTION_FACTORS,
  TAILPIPE_PM25_G_PER_KM,
  US_EPA_INVERSE_CONFIG,
} from "@/config/cpcb-breakpoints";
import type {
  AirQualitySnapshot,
  ChoiceImpactResult,
  ChoiceSimulatorInput,
  CpcbCategory,
  HourlyPoint,
  PollutantKey,
  PollutantReading,
  UserProfile,
} from "@/lib/schemas";

const roundTo = (value: number, decimals: number): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export function normalizeCoUgm3ToMgm3(coUgm3: number): number {
  if (!Number.isFinite(coUgm3) || coUgm3 <= 0) return 0;
  return roundTo(coUgm3 / 1000, 3);
}

export function inverseUsEpaToUgm3(
  pollutant: PollutantKey,
  usAqi: number | null | undefined,
): number | null {
  if (usAqi === null || usAqi === undefined || !Number.isFinite(usAqi)) return null;
  if (usAqi <= 0) return 0;
  const clampedAqi = Math.min(500, usAqi);
  const { ugm3PerEpaUnit, segments } = US_EPA_INVERSE_CONFIG[pollutant];
  const seg = segments.find((s) => clampedAqi >= s.iLo && clampedAqi <= s.iHi) ?? segments[segments.length - 1];
  const ratio = (clampedAqi - seg.iLo) / (seg.iHi - seg.iLo);
  return roundTo((seg.bLo + ratio * (seg.bHi - seg.bLo)) * ugm3PerEpaUnit, 2);
}

export function computeCpcbSubIndex(pollutant: PollutantKey, concentration: number): number {
  if (!Number.isFinite(concentration) || concentration <= 0) return 0;
  const { cpcbSegments } = CPCB_POLLUTANT_CONFIG[pollutant];
  const seg = cpcbSegments.find((s) => concentration <= s.bHi) ?? cpcbSegments[cpcbSegments.length - 1];
  const raw = ((seg.iHi - seg.iLo) / (seg.bHi - seg.bLo)) * (concentration - seg.bLo) + seg.iLo;
  return Math.round(clamp(raw, 0, 500));
}

export function getCpcbCategory(naqi: number): CpcbCategory {
  const rounded = Math.round(clamp(naqi, 0, 500));
  return CPCB_CATEGORY_STYLES.find((b) => rounded >= b.min && rounded <= b.max)?.key ?? "Severe";
}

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

export function computeCigaretteEquivalent(pm25Ugm3: number): number {
  if (!Number.isFinite(pm25Ugm3) || pm25Ugm3 <= 0) return 0;
  return roundTo(pm25Ugm3 / 22, 1);
}

function extractHourIst(point: HourlyPoint): number {
  const match = /(\d{2}):\d{2}/.exec(point.hourLabel) ?? /T(\d{2}):/.exec(point.timeIso);
  return match ? Number(match[1]) : 0;
}

function avgPeriod(points: readonly HourlyPoint[], start: number, end: number): number {
  const subset = points.filter((p) => {
    const h = extractHourIst(p);
    return h >= start && h <= end;
  });
  if (subset.length === 0) return 0;
  return roundTo(subset.reduce((sum, p) => sum + p.pm25, 0) / subset.length, 1);
}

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
    peakPm25 > 0 ? roundTo(clamp(((peakPm25 - roundedAvg) / peakPm25) * 100, 0, 100), 1) : 0;

  return {
    periodAveragesPm25: {
      morning: avgPeriod(hourly24h, 6, 11),
      afternoon: avgPeriod(hourly24h, 12, 17),
      evening: avgPeriod(hourly24h, 18, 23),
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

export function computeInversionRisk(input: {
  windSpeedKmh: number;
  humidityPct: number;
  pm25Ugm3: number;
}): "LOW" | "MODERATE" | "HIGH" {
  const score =
    Number(input.windSpeedKmh < 6) + Number(input.humidityPct > 70) + Number(input.pm25Ugm3 > 90);
  if (score === 3) return "HIGH";
  if (score === 2) return "MODERATE";
  return "LOW";
}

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

  const avoidedCo2KgPerWeek = canShiftCommute ? roundTo(((baseCo2 - metroCo2) * weeklyKm) / 1000, 2) : 0;
  const avoidedTailpipePm25GramsPerWeek = canShiftCommute
    ? roundTo(Math.max(0, (TAILPIPE_PM25_G_PER_KM[profile.commuteMode] - TAILPIPE_PM25_G_PER_KM.metro_bus) * weeklyKm), 2)
    : 0;

  let remainingFraction = 1;
  if (toggles.wearN95Mask) remainingFraction *= 1 - EXPOSURE_REDUCTION_FACTORS.n95Mask;
  if (toggles.runHepaPurifier) remainingFraction *= 1 - EXPOSURE_REDUCTION_FACTORS.hepaPurifier;
  if (toggles.shiftOutdoorToVentilationWindow) {
    const windowFactor = clamp(
      snapshot.bestVentilationWindow.reductionVsPeakPct / 100,
      EXPOSURE_REDUCTION_FACTORS.minVentilationShiftFactor,
      EXPOSURE_REDUCTION_FACTORS.maxVentilationShiftFactor,
    );
    remainingFraction *= 1 - windowFactor;
  }
  if (toggles.switchToMetroOrBus && profile.commuteMode === "two_wheeler") {
    remainingFraction *= 1 - EXPOSURE_REDUCTION_FACTORS.enclosedTransitVsTwoWheeler;
  }

  const exposureReductionPct = roundTo(clamp((1 - remainingFraction) * 100, 0, 95), 1);
  return {
    estimatedMode: "estimated_model",
    baselineDailyExposurePm25: baselinePm25,
    mitigatedDailyExposurePm25: roundTo(baselinePm25 * (1 - exposureReductionPct / 100), 1),
    exposureReductionPct,
    avoidedCo2KgPerWeek,
    avoidedTailpipePm25GramsPerWeek,
    disclaimer:
      "Estimated from live outdoor PM2.5 & your household setup (ARAI/IPCC transport & exposure model; not a live indoor sensor).",
  };
}

export function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return roundTo(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)), 2);
}
