import { computeCigaretteEquivalent, computeCpcbNaqi, computeHourlyAnalytics, computeInversionRisk } from "@/lib/cpcb-math";
import { getDb, type AirwatchDb } from "@/lib/db";
import { fetchOpenMeteoAq, fetchOpenMeteoWeather, fetchWaqiNearbyStations, UpstreamAqiError } from "@/lib/etl-clients";
import { formatObservedIst, mergeWaqiTelemetry } from "@/lib/etl-merge";
import { logger } from "@/lib/logger";
import { resolveIndianPincode } from "@/lib/pincode-resolver";
import { AirQualitySnapshotSchema, IndianPincodeSchema, type AirQualitySnapshot, type CityStationPoint } from "@/lib/schemas";

const SNAPSHOT_CACHE_TTL_MINUTES = 15;

export { formatObservedIst };

/** Dependency-injection and cache control options for {@link getAirQualitySnapshot}. */
export interface EtlOptions {
  forceRefresh?: boolean;
  db?: AirwatchDb;
  fetchImpl?: typeof fetch;
  waqiToken?: string;
  now?: Date;
}

/**
 * Resolves an Indian 6-digit PIN code to coordinates, executes parallel live Open-Meteo
 * and optional WAQI station fetches, computes deterministic CPCB NAQI + 24h analytics,
 * caches the Zod-verified snapshot for 15 minutes in SQLite, and logs ETL telemetry.
 */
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
    const cached = db.getFreshSnapshot(pincode, SNAPSHOT_CACHE_TTL_MINUTES, now.getTime());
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
    const merged = await mergeWaqiTelemetry({
      pincode,
      aq,
      waqiToken,
      waqiResult: waqiRes,
      db,
      fetchImpl,
    });
    if (merged.calledWaqiFeed) sourcesCalled.push("waqi_feed");

    const naqi = computeCpcbNaqi(merged.mergedConcentrations, merged.convertedKeys);
    const analytics = computeHourlyAnalytics(aq.hourly24h);
    const pm25Reading = naqi.readings.find((r) => r.key === "pm25")?.concentration ?? 0;

    const snapshot = AirQualitySnapshotSchema.parse({
      pincode,
      location,
      provenance: {
        primarySource: merged.primarySource,
        isGriddedFallback: merged.isGriddedFallback,
        stationName: merged.stationName,
        stationDistanceKm: merged.stationDistanceKm,
        observedAtIso: merged.observedAtIso,
        observedAtIst: formatObservedIst(merged.observedAtIso),
      },
      naqi: {
        value: naqi.value,
        category: naqi.category,
        dominantPollutant: naqi.dominantPollutant,
        cigaretteEquivalentPerDay: computeCigaretteEquivalent(pm25Reading),
        inversionRisk: computeInversionRisk({
          windSpeedKmh: weather.windSpeedKmh,
          humidityPct: weather.humidityPct,
          pm25Ugm3: pm25Reading,
        }),
      },
      pollutants: naqi.readings,
      weather,
      hourly24h: aq.hourly24h,
      periodAveragesPm25: analytics.periodAveragesPm25,
      bestVentilationWindow: analytics.bestVentilationWindow,
      cityStations: merged.cityStations,
    });

    db.insertSnapshot(snapshot, now.toISOString());
    db.insertEtlRunLog({
      pincode,
      startedAt,
      durationMs: Date.now() - t0,
      cacheHit: false,
      sourcesCalled,
      fallbackTriggered: merged.fallbackTriggered,
      status: merged.status,
      errorDetail: merged.errorDetail,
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
