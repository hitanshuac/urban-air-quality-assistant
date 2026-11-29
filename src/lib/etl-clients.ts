import { z } from "zod";
import { normalizeCoUgm3ToMgm3 } from "@/lib/cpcb-math";
import type { HourlyPoint, PollutantKey } from "@/lib/schemas";
import { fetchWaqiNearbyStations, fetchWaqiStationConcentrations } from "@/lib/waqi-client";

const OPEN_METEO_TIMEOUT_MS = 6000;
const FORECAST_HOURS_WINDOW = 24;
const MAX_HUMIDITY_PCT = 100;

export { fetchWaqiNearbyStations, fetchWaqiStationConcentrations };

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

/** Normalized Open-Meteo ECMWF CAMS air quality concentrations and 24h IST curve. */
export interface OpenMeteoAqResult {
  observedAtIso: string;
  concentrations: Record<PollutantKey, number>;
  hourly24h: HourlyPoint[];
}

/** Normalized Open-Meteo current meteorological snapshot used for inversion risk. */
export interface OpenMeteoWeatherResult {
  temperatureC: number;
  humidityPct: number;
  windSpeedKmh: number;
}

/** Error raised when an essential upstream environmental telemetry endpoint fails. */
export class UpstreamAqiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UpstreamAqiError";
  }
}

/** Formats an `Asia/Kolkata` date-hour prefix (`YYYY-MM-DDTHH:00`) for slicing the 24h curve. */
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

/** Fetches live Open-Meteo ECMWF CAMS pollutant concentrations and 48h/24h IST forecast. */
export async function fetchOpenMeteoAq(
  lat: number,
  lon: number,
  fetchImpl: typeof fetch,
  now = new Date(),
): Promise<OpenMeteoAqResult> {
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=pm2_5,pm10,nitrogen_dioxide,sulphur_dioxide,ozone,carbon_monoxide&hourly=pm2_5,pm10&timezone=Asia%2FKolkata&forecast_days=2`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(OPEN_METEO_TIMEOUT_MS) });
  if (!res.ok) throw new UpstreamAqiError(`Open-Meteo AQ returned HTTP ${res.status}`);

  const parsed = OpenMeteoAqSchema.parse(await res.json());
  const c = parsed.current;
  const prefix = getIstDateHourPrefix(now);
  const idx = parsed.hourly.time.findIndex((t) => t >= prefix);
  const start = idx >= 0 ? idx : Math.max(0, parsed.hourly.time.length - FORECAST_HOURS_WINDOW);
  const hourly24h: HourlyPoint[] = parsed.hourly.time
    .slice(start, start + FORECAST_HOURS_WINDOW)
    .map((timeIso, offset) => {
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

/** Fetches current temperature, relative humidity, and surface wind speed from Open-Meteo. */
export async function fetchOpenMeteoWeather(
  lat: number,
  lon: number,
  fetchImpl: typeof fetch,
): Promise<OpenMeteoWeatherResult> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,wind_speed_10m&timezone=Asia%2FKolkata`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(OPEN_METEO_TIMEOUT_MS) });
  if (!res.ok) throw new UpstreamAqiError(`Open-Meteo Weather returned HTTP ${res.status}`);
  const parsed = OpenMeteoWeatherSchema.parse(await res.json());
  return {
    temperatureC: parsed.current.temperature_2m,
    humidityPct: Math.min(MAX_HUMIDITY_PCT, Math.max(0, parsed.current.relative_humidity_2m)),
    windSpeedKmh: Math.max(0, parsed.current.wind_speed_10m),
  };
}
