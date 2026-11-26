import {
  computeCigaretteEquivalent,
  computeCpcbNaqi,
  computeHourlyAnalytics,
  computeInversionRisk,
} from "@/lib/cpcb-math";
import { getDb, type AirwatchDb } from "@/lib/db";
import {
  fetchOpenMeteoAq,
  fetchOpenMeteoWeather,
  fetchWaqiNearbyStations,
  fetchWaqiStationConcentrations,
  UpstreamAqiError,
} from "@/lib/etl-clients";
import { logger } from "@/lib/logger";
import { resolveIndianPincode } from "@/lib/pincode-resolver";
import { AirQualitySnapshotSchema, IndianPincodeSchema, type AirQualitySnapshot, type CityStationPoint, type PollutantKey } from "@/lib/schemas";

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

export interface EtlOptions {
  forceRefresh?: boolean;
  db?: AirwatchDb;
  fetchImpl?: typeof fetch;
  waqiToken?: string;
  now?: Date;
}

export async function getAirQualitySnapshot(
  rawPin: string,
  options?: EtlOptions,
): Promise<AirQualitySnapshot> {
  const pincode = IndianPincodeSchema.parse(rawPin);
  const db = options?.db ?? getDb();
  const fetchImpl = options?.fetchImpl ?? fetch;
  const waqiToken = options?.waqiToken ?? process.env.WAQI_API_TOKEN?.trim();
  const now = options?.now ?? new Date();
  const startedAt = now.toISOString();
  const t0 = Date.now();

  if (!options?.forceRefresh) {
    const cached = db.getFreshSnapshot(pincode, 15, now.getTime());
    if (cached) {
      db.insertEtlRunLog({
        pincode,
        startedAt,
        durationMs: Date.now() - t0,
        cacheHit: true,
        sourcesCalled: ["sqlite_cache"],
        fallbackTriggered: false,
        status: "OK",
      });
      return cached;
    }
  }

  const sourcesCalled: string[] = [];
  let fallbackTriggered = false;
  let errorDetail: string | null = null;
  let status: "OK" | "PARTIAL" | "ERROR" = "OK";

  try {
    const location = await resolveIndianPincode(pincode, { db, fetchImpl });
    sourcesCalled.push(location.resolvedSource, "open_meteo_aq", "open_meteo_weather");

    const aqPromise = fetchOpenMeteoAq(location.lat, location.lon, fetchImpl, now);
    const wxPromise = fetchOpenMeteoWeather(location.lat, location.lon, fetchImpl);
    const waqiPromise = waqiToken
      ? (sourcesCalled.push("waqi_bounds"), fetchWaqiNearbyStations(location.lat, location.lon, waqiToken, fetchImpl, now.getTime()))
      : Promise.resolve([] as CityStationPoint[]);

    const [aqRes, wxRes, waqiRes] = await Promise.allSettled([aqPromise, wxPromise, waqiPromise]);
    if (aqRes.status === "rejected" || wxRes.status === "rejected") {
      const reason = aqRes.status === "rejected" ? String(aqRes.reason) : String((wxRes as PromiseRejectedResult).reason);
      throw new UpstreamAqiError(reason);
    }

    const aq = aqRes.value;
    const weather = wxRes.value;
    let cityStations: CityStationPoint[] = [];
    let primarySource: "WAQI_STATION" | "OPEN_METEO_CAMS" = "OPEN_METEO_CAMS";
    let isGriddedFallback = true;
    let stationName = "Open-Meteo Gridded (ECMWF CAMS)";
    let stationDistanceKm: number | null = null;
    let observedAtIso = aq.observedAtIso;
    const mergedConcentrations: Record<PollutantKey, number> = { ...aq.concentrations };
    const convertedKeys = new Set<PollutantKey>();

    if (waqiToken) {
      if (waqiRes.status === "rejected") {
        fallbackTriggered = true;
        status = "PARTIAL";
        errorDetail = `WAQI bounds failed: ${String(waqiRes.reason)}`;
        logger.warn("waqi_bounds_fallback", { pincode, error: errorDetail });
      } else {
        cityStations = waqiRes.value;
        db.upsertStations(cityStations);
        const nearest = cityStations.find((s) => s.distanceKm <= 25);
        if (!nearest) {
          fallbackTriggered = true;
          errorDetail = "No valid WAQI station within 25 km (<3h old)";
        } else {
          try {
            sourcesCalled.push("waqi_feed");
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
        }
      }
    }

    const naqi = computeCpcbNaqi(mergedConcentrations, convertedKeys);
    const analytics = computeHourlyAnalytics(aq.hourly24h);
    const snapshot = AirQualitySnapshotSchema.parse({
      pincode,
      location,
      provenance: {
        primarySource,
        isGriddedFallback,
        stationName,
        stationDistanceKm,
        observedAtIso,
        observedAtIst: formatObservedIst(observedAtIso),
      },
      naqi: {
        value: naqi.value,
        category: naqi.category,
        dominantPollutant: naqi.dominantPollutant,
        cigaretteEquivalentPerDay: computeCigaretteEquivalent(
          naqi.readings.find((r) => r.key === "pm25")?.concentration ?? 0,
        ),
        inversionRisk: computeInversionRisk({
          windSpeedKmh: weather.windSpeedKmh,
          humidityPct: weather.humidityPct,
          pm25Ugm3: naqi.readings.find((r) => r.key === "pm25")?.concentration ?? 0,
        }),
      },
      pollutants: naqi.readings,
      weather,
      hourly24h: aq.hourly24h,
      periodAveragesPm25: analytics.periodAveragesPm25,
      bestVentilationWindow: analytics.bestVentilationWindow,
      cityStations,
    });

    db.insertSnapshot(snapshot, now.toISOString());
    db.insertEtlRunLog({
      pincode,
      startedAt,
      durationMs: Date.now() - t0,
      cacheHit: false,
      sourcesCalled,
      fallbackTriggered,
      status,
      errorDetail,
    });
    return snapshot;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    db.insertEtlRunLog({
      pincode,
      startedAt,
      durationMs: Date.now() - t0,
      cacheHit: false,
      sourcesCalled,
      fallbackTriggered: true,
      status: "ERROR",
      errorDetail: message,
    });
    logger.error("aqi_etl_failed", { pincode, error: message });
    throw err;
  }
}
