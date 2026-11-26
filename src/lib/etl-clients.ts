import { z } from "zod";
import { haversineDistanceKm, inverseUsEpaToUgm3, normalizeCoUgm3ToMgm3 } from "@/lib/cpcb-math";
import { redactUrl } from "@/lib/logger";
import type { CityStationPoint, HourlyPoint, PollutantKey } from "@/lib/schemas";

const OpenMeteoAqSchema = z.object({
  current: z.object({
    time: z.string(),
    pm2_5: z.number().nullable(),
    pm10: z.number().nullable(),
    nitrogen_dioxide: z.number().nullable(),
    sulphur_dioxide: z.number().nullable(),
    ozone: z.number().nullable(),
    carbon_monoxide: z.number().nullable(),
  }),
  hourly: z.object({
    time: z.array(z.string()),
    pm2_5: z.array(z.number().nullable()),
    pm10: z.array(z.number().nullable()),
  }),
});

const OpenMeteoWeatherSchema = z.object({
  current: z.object({
    time: z.string(),
    temperature_2m: z.number(),
    relative_humidity_2m: z.number(),
    wind_speed_10m: z.number(),
  }),
});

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

export interface OpenMeteoAqResult {
  observedAtIso: string;
  concentrations: Record<PollutantKey, number>;
  hourly24h: HourlyPoint[];
}

export interface OpenMeteoWeatherResult {
  temperatureC: number;
  humidityPct: number;
  windSpeedKmh: number;
}

export class UpstreamAqiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UpstreamAqiError";
  }
}

export function getIstDateHourPrefix(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const hr = pick("hour") === "24" ? "00" : pick("hour");
  return `${pick("year")}-${pick("month")}-${pick("day")}T${hr}:00`;
}

export async function fetchOpenMeteoAq(
  lat: number,
  lon: number,
  fetchImpl: typeof fetch,
  now = new Date(),
): Promise<OpenMeteoAqResult> {
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=pm2_5,pm10,nitrogen_dioxide,sulphur_dioxide,ozone,carbon_monoxide&hourly=pm2_5,pm10&timezone=Asia%2FKolkata&forecast_days=2`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new UpstreamAqiError(`Open-Meteo AQ returned HTTP ${res.status}`);

  const parsed = OpenMeteoAqSchema.parse(await res.json());
  const c = parsed.current;
  const prefix = getIstDateHourPrefix(now);
  const idx = parsed.hourly.time.findIndex((t) => t >= prefix);
  const start = idx >= 0 ? idx : Math.max(0, parsed.hourly.time.length - 24);
  const hourly24h: HourlyPoint[] = parsed.hourly.time.slice(start, start + 24).map((timeIso, offset) => {
    const rawIdx = start + offset;
    const hourMatch = /T(\d{2}:\d{2})/.exec(timeIso);
    return {
      timeIso,
      hourLabel: hourMatch ? hourMatch[1] : timeIso.slice(-5),
      pm25: Math.max(0, Math.round((parsed.hourly.pm2_5[rawIdx] ?? 0) * 10) / 10),
      pm10: Math.max(0, Math.round((parsed.hourly.pm10[rawIdx] ?? 0) * 10) / 10),
    };
  });

  return {
    observedAtIso: c.time,
    concentrations: {
      pm25: Math.max(0, c.pm2_5 ?? 0),
      pm10: Math.max(0, c.pm10 ?? 0),
      no2: Math.max(0, c.nitrogen_dioxide ?? 0),
      so2: Math.max(0, c.sulphur_dioxide ?? 0),
      o3: Math.max(0, c.ozone ?? 0),
      co: normalizeCoUgm3ToMgm3(c.carbon_monoxide ?? 0),
    },
    hourly24h,
  };
}

export async function fetchOpenMeteoWeather(
  lat: number,
  lon: number,
  fetchImpl: typeof fetch,
): Promise<OpenMeteoWeatherResult> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,wind_speed_10m&timezone=Asia%2FKolkata`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new UpstreamAqiError(`Open-Meteo Weather returned HTTP ${res.status}`);
  const parsed = OpenMeteoWeatherSchema.parse(await res.json());
  return {
    temperatureC: parsed.current.temperature_2m,
    humidityPct: Math.min(100, Math.max(0, parsed.current.relative_humidity_2m)),
    windSpeedKmh: Math.max(0, parsed.current.wind_speed_10m),
  };
}

export async function fetchWaqiNearbyStations(
  lat: number,
  lon: number,
  token: string,
  fetchImpl: typeof fetch,
  nowMs = Date.now(),
): Promise<CityStationPoint[]> {
  const url = `https://api.waqi.info/v2/map/bounds/?latlng=${lat - 0.25},${lon - 0.25},${lat + 0.25},${lon + 0.25}&token=${encodeURIComponent(token)}`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error(`WAQI bounds HTTP ${res.status} (${redactUrl(url)})`);
  const parsed = WaqiBoundsSchema.parse(await res.json());
  if (parsed.status !== "ok") throw new Error(`WAQI bounds status=${parsed.status}`);

  const maxAgeMs = 3 * 60 * 60 * 1000;
  return parsed.data
    .map((item): CityStationPoint | null => {
      if (item.aqi === "-") return null;
      const numericAqi = typeof item.aqi === "number" ? item.aqi : Number(item.aqi);
      const obsMs = Date.parse(item.station.time);
      if (!Number.isFinite(numericAqi) || !Number.isFinite(obsMs)) return null;
      if (nowMs - obsMs > maxAgeMs || obsMs - nowMs > 15 * 60 * 1000) return null;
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
    .filter((s): s is CityStationPoint => s !== null)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, 25);
}

export async function fetchWaqiStationConcentrations(
  uid: string,
  token: string,
  fetchImpl: typeof fetch,
): Promise<{ concentrations: Partial<Record<PollutantKey, number>>; observedAtIso?: string }> {
  const url = `https://api.waqi.info/feed/@${encodeURIComponent(uid)}/?token=${encodeURIComponent(token)}`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(4000) });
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

