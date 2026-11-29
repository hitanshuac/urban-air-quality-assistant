import { z } from "zod";
import { haversineDistanceKm, inverseUsEpaToUgm3, normalizeCoUgm3ToMgm3 } from "@/lib/cpcb-math";
import { redactUrl } from "@/lib/logger";
import type { CityStationPoint, PollutantKey } from "@/lib/schemas";

const WAQI_TIMEOUT_MS = 4000;
const WAQI_BOUNDS_DELTA_DEG = 0.25;
const WAQI_MAX_AGE_MS = 3 * 60 * 60 * 1000;
const WAQI_MAX_FUTURE_SKEW_MS = 15 * 60 * 1000;
const WAQI_MAX_STATIONS = 25;

const WaqiBoundsSchema = z.object({
  status: z.string(),
  data: z.array(
    z.object({
      uid: z.union([z.number(), z.string()]),
      lat: z.number(),
      lon: z.number(),
      aqi: z.union([z.string(), z.number()]),
      station: z.object({ name: z.string(), time: z.string() }),
    }),
  ),
});

const WaqiFeedSchema = z.object({
  status: z.string(),
  data: z.object({
    time: z.object({ iso: z.string().optional(), s: z.string().optional() }).optional(),
    iaqi: z.record(z.string(), z.object({ v: z.number().nullable().optional() })).optional(),
  }),
});

/**
 * Fetches nearby WAQI ground monitoring stations within +/-0.25 deg of `(lat, lon)`,
 * filtering out missing (`"-"`) and stale (`>3h`) readings and sorting by distance.
 */
export async function fetchWaqiNearbyStations(
  lat: number,
  lon: number,
  token: string,
  fetchImpl: typeof fetch,
  nowMs = Date.now(),
): Promise<CityStationPoint[]> {
  const s = lat - WAQI_BOUNDS_DELTA_DEG;
  const w = lon - WAQI_BOUNDS_DELTA_DEG;
  const n = lat + WAQI_BOUNDS_DELTA_DEG;
  const e = lon + WAQI_BOUNDS_DELTA_DEG;
  const url = `https://api.waqi.info/v2/map/bounds/?latlng=${s},${w},${n},${e}&token=${encodeURIComponent(token)}`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(WAQI_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`WAQI bounds HTTP ${res.status} (${redactUrl(url)})`);
  const parsed = WaqiBoundsSchema.parse(await res.json());
  if (parsed.status !== "ok") throw new Error(`WAQI bounds status=${parsed.status}`);

  return parsed.data
    .map((item): CityStationPoint | null => {
      if (item.aqi === "-") return null;
      const numericAqi = typeof item.aqi === "number" ? item.aqi : Number(item.aqi);
      const obsMs = Date.parse(item.station.time);
      if (!Number.isFinite(numericAqi) || !Number.isFinite(obsMs)) return null;
      if (nowMs - obsMs > WAQI_MAX_AGE_MS || obsMs - nowMs > WAQI_MAX_FUTURE_SKEW_MS) return null;
      return {
        uid: String(item.uid),
        name: item.station.name,
        lat: item.lat,
        lon: item.lon,
        distanceKm: haversineDistanceKm(lat, lon, item.lat, item.lon),
        aqiReported: numericAqi,
        observedAtIso: new Date(obsMs).toISOString(),
      };
    })
    .filter((st): st is CityStationPoint => st !== null)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, WAQI_MAX_STATIONS);
}

/**
 * Fetches a WAQI station feed and converts US-EPA `iaqi.*.v` sub-indices back
 * to physical concentrations (`ug/m3`, and `mg/m3` for CO) before CPCB NAQI scoring.
 */
export async function fetchWaqiStationConcentrations(
  uid: string,
  token: string,
  fetchImpl: typeof fetch,
): Promise<{ concentrations: Partial<Record<PollutantKey, number>>; observedAtIso?: string }> {
  const url = `https://api.waqi.info/feed/@${encodeURIComponent(uid)}/?token=${encodeURIComponent(token)}`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(WAQI_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`WAQI feed HTTP ${res.status} (${redactUrl(url)})`);
  const parsed = WaqiFeedSchema.parse(await res.json());
  if (parsed.status !== "ok" || !parsed.data.iaqi) throw new Error(`WAQI feed status=${parsed.status}`);

  const iaqi = parsed.data.iaqi;
  const out: Partial<Record<PollutantKey, number>> = {};
  const species: PollutantKey[] = ["pm25", "pm10", "no2", "so2", "o3", "co"];
  for (const key of species) {
    const raw = iaqi[key]?.v;
    const ugm3 = inverseUsEpaToUgm3(key, raw);
    if (ugm3 !== null) {
      out[key] = key === "co" ? normalizeCoUgm3ToMgm3(ugm3) : ugm3;
    }
  }
  return { concentrations: out, observedAtIso: parsed.data.time?.iso };
}
