import type { AirwatchDb } from "@/lib/db";
import { fetchWaqiStationConcentrations, type OpenMeteoAqResult } from "@/lib/etl-clients";
import { logger } from "@/lib/logger";
import type { CityStationPoint, PollutantKey } from "@/lib/schemas";

const WAQI_MAX_STATION_DISTANCE_KM = 25;
const OPEN_METEO_GRIDDED_LABEL = "Open-Meteo Gridded (ECMWF CAMS)";

/** Formats an ISO or IST-naive timestamp into a readable `DD Mon, HH:MM IST` badge label. */
export function formatObservedIst(isoOrLocal: string): string {
  const parsed = isoOrLocal.includes("Z") || isoOrLocal.includes("+")
    ? new Date(isoOrLocal)
    : new Date(`${isoOrLocal}+05:30`);
  const safeDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const datePart = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
  }).format(safeDate);
  const timePart = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(safeDate);
  return `${datePart}, ${timePart} IST`;
}

/** Normalized telemetry merge result combining Open-Meteo CAMS baseline with optional WAQI upgrade. */
export interface MergedTelemetryResult {
  cityStations: CityStationPoint[];
  primarySource: "WAQI_STATION" | "OPEN_METEO_CAMS";
  isGriddedFallback: boolean;
  stationName: string;
  stationDistanceKm: number | null;
  observedAtIso: string;
  mergedConcentrations: Record<PollutantKey, number>;
  convertedKeys: Set<PollutantKey>;
  fallbackTriggered: boolean;
  status: "OK" | "PARTIAL";
  errorDetail: string | null;
  calledWaqiFeed: boolean;
}

/**
 * Merges live Open-Meteo CAMS pollutants with the nearest valid WAQI station (`<= 25 km`,
 * `< 3h` old) when `WAQI_API_TOKEN` is configured, falling back cleanly to gridded telemetry.
 */
export async function mergeWaqiTelemetry(params: {
  pincode: string;
  aq: OpenMeteoAqResult;
  waqiToken?: string;
  waqiResult: PromiseSettledResult<CityStationPoint[]>;
  db: AirwatchDb;
  fetchImpl: typeof fetch;
}): Promise<MergedTelemetryResult> {
  const { pincode, aq, waqiToken, waqiResult, db, fetchImpl } = params;
  let cityStations: CityStationPoint[] = [];
  let primarySource: "WAQI_STATION" | "OPEN_METEO_CAMS" = "OPEN_METEO_CAMS";
  let isGriddedFallback = true;
  let stationName = OPEN_METEO_GRIDDED_LABEL;
  let stationDistanceKm: number | null = null;
  let observedAtIso = aq.observedAtIso;
  const mergedConcentrations: Record<PollutantKey, number> = { ...aq.concentrations };
  const convertedKeys = new Set<PollutantKey>();
  let fallbackTriggered = false;
  let status: "OK" | "PARTIAL" = "OK";
  let errorDetail: string | null = null;
  let calledWaqiFeed = false;

  if (!waqiToken) {
    return {
      cityStations, primarySource, isGriddedFallback, stationName, stationDistanceKm,
      observedAtIso, mergedConcentrations, convertedKeys, fallbackTriggered, status, errorDetail, calledWaqiFeed,
    };
  }

  if (waqiResult.status === "rejected") {
    errorDetail = `WAQI bounds failed: ${String(waqiResult.reason)}`;
    logger.warn("waqi_bounds_fallback", { pincode, error: errorDetail });
    return {
      cityStations, primarySource, isGriddedFallback, stationName, stationDistanceKm,
      observedAtIso, mergedConcentrations, convertedKeys, fallbackTriggered: true, status: "PARTIAL", errorDetail, calledWaqiFeed,
    };
  }

  cityStations = waqiResult.value;
  db.upsertStations(cityStations);
  const nearest = cityStations.find((s) => s.distanceKm <= WAQI_MAX_STATION_DISTANCE_KM);
  if (!nearest) {
    return {
      cityStations, primarySource, isGriddedFallback, stationName, stationDistanceKm,
      observedAtIso, mergedConcentrations, convertedKeys,
      fallbackTriggered: true, status, errorDetail: `No valid WAQI station within ${WAQI_MAX_STATION_DISTANCE_KM} km (<3h old)`, calledWaqiFeed,
    };
  }

  try {
    calledWaqiFeed = true;
    const feed = await fetchWaqiStationConcentrations(nearest.uid, waqiToken, fetchImpl);
    const entries = Object.entries(feed.concentrations) as [PollutantKey, number][];
    if (entries.length === 0) {
      fallbackTriggered = true;
      status = "PARTIAL";
      errorDetail = `WAQI station ${nearest.uid} returned empty iaqi`;
    } else {
      for (const [k, v] of entries) {
        mergedConcentrations[k] = v;
        convertedKeys.add(k);
      }
      primarySource = "WAQI_STATION";
      isGriddedFallback = false;
      stationName = nearest.name;
      stationDistanceKm = nearest.distanceKm;
      observedAtIso = feed.observedAtIso ?? nearest.observedAtIso;
    }
  } catch (feedErr) {
    fallbackTriggered = true;
    status = "PARTIAL";
    errorDetail = `WAQI feed failed: ${String(feedErr)}`;
    logger.warn("waqi_feed_fallback", { pincode, stationUid: nearest.uid, error: errorDetail });
  }

  return {
    cityStations, primarySource, isGriddedFallback, stationName, stationDistanceKm,
    observedAtIso, mergedConcentrations, convertedKeys, fallbackTriggered, status, errorDetail, calledWaqiFeed,
  };
}
