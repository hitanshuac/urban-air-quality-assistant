import { describe, expect, it, vi } from "vitest";
import { getAirQualitySnapshot } from "@/lib/aqi-etl";
import { AirwatchDb } from "@/lib/db";
import { redactUrl } from "@/lib/logger";
import { PincodeNotFoundError, resolveIndianPincode } from "@/lib/pincode-resolver";

const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function make48hOpenMeteoAq() {
  const times: string[] = [];
  const pm25: number[] = [];
  const pm10: number[] = [];
  for (let d = 25; d <= 26; d += 1) {
    for (let h = 0; h < 24; h += 1) {
      times.push(`2026-11-${d}T${String(h).padStart(2, "0")}:00`);
      pm25.push(h >= 14 && h <= 16 ? 55 : 140);
      pm10.push(200);
    }
  }
  return {
    current: {
      time: "2026-11-25T16:00",
      pm2_5: 120,
      pm10: 180,
      nitrogen_dioxide: 40,
      sulphur_dioxide: 20,
      ozone: 50,
      carbon_monoxide: 2000,
    },
    hourly: { time: times, pm2_5: pm25, pm10 },
  };
}

const openMeteoWeather = {
  current: { time: "2026-11-25T16:00", temperature_2m: 20, relative_humidity_2m: 75, wind_speed_10m: 4 },
};

describe("Logger Secret Redaction", () => {
  it("redacts token and key query parameters from URLs", () => {
    const clean = redactUrl("https://api.waqi.info/feed/@123/?token=MY_SECRET_TOKEN&key=AIzaFakeKey12345678901");
    expect(clean).not.toContain("MY_SECRET_TOKEN");
    expect(clean).not.toContain("AIzaFakeKey");
    expect(clean).toContain("token=%5BREDACTED%5D");
  });
});

describe("India Pincode Resolver", () => {
  it("filters null/out-of-bounds coords, computes centroid, and caches in SQLite", async () => {
    const db = new AirwatchDb(":memory:");
    const fetchMock = vi.fn(async () =>
      jsonRes({
        state: "DELHI",
        district: "NEW DELHI",
        offices: [
          { officeName: "Bad Outlier", latitude: 51.5, longitude: -0.1 },
          { officeName: "Null Office", latitude: null, longitude: null },
          { officeName: "Connaught Place SO", deliveryStatus: "Delivery", latitude: "28.63", longitude: "77.21" },
          { officeName: "Baroda House SO", latitude: 28.61, longitude: 77.23 },
        ],
      }),
    );

    const loc1 = await resolveIndianPincode("110001", { db, fetchImpl: fetchMock as typeof fetch });
    expect(loc1.resolvedSource).toBe("india_pincode_api");
    expect(loc1.locality).toBe("Connaught Place SO");
    expect(loc1.lat).toBe(28.62);
    expect(loc1.lon).toBe(77.22);

    const loc2 = await resolveIndianPincode("110001", { db, fetchImpl: fetchMock as typeof fetch });
    expect(loc2.resolvedSource).toBe("sqlite_cache");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    db.close();
  });

  it("falls back to Open-Meteo Geocoding when all office coords are null", async () => {
    const db = new AirwatchDb(":memory:");
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const s = String(url);
      if (s.includes("india-pincode-api")) {
        return jsonRes({
          state: "MAHARASHTRA",
          district: "SATARA",
          offices: [{ officeName: "Rural BO", latitude: null, longitude: null }],
        });
      }
      return jsonRes({
        results: [
          { name: "Satara", latitude: 17.685, longitude: 73.993, admin1: "Maharashtra", country_code: "IN" },
        ],
      });
    });

    const loc = await resolveIndianPincode("415001", { db, fetchImpl: fetchMock as typeof fetch });
    expect(loc.resolvedSource).toBe("open_meteo_geocoding");
    expect(loc.lat).toBe(17.685);
    db.close();
  });

  it("throws PincodeNotFoundError on 404 PIN", async () => {
    const db = new AirwatchDb(":memory:");
    const fetchMock = vi.fn(async () => new Response("Not Found", { status: 404 }));
    await expect(resolveIndianPincode("999999", { db, fetchImpl: fetchMock as typeof fetch })).rejects.toBeInstanceOf(
      PincodeNotFoundError,
    );
    db.close();
  });
});

describe("Live AQI ETL, WAQI Fault Injection & Caching", () => {
  const now = new Date("2026-11-25T10:30:00.000Z"); // 16:00 IST

  it("falls back honestly to Open-Meteo on WAQI 401 and slices hourly array at IST hour", async () => {
    const db = new AirwatchDb(":memory:");
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const s = String(url);
      if (s.includes("india-pincode-api")) {
        return jsonRes({ state: "DELHI", district: "NEW DELHI", offices: [{ officeName: "CP", latitude: 28.63, longitude: 77.22 }] });
      }
      if (s.includes("air-quality-api.open-meteo.com")) return jsonRes(make48hOpenMeteoAq());
      if (s.includes("api.open-meteo.com")) return jsonRes(openMeteoWeather);
      if (s.includes("api.waqi.info")) return new Response("Unauthorized", { status: 401 });
      throw new Error(`Unexpected URL ${s}`);
    });

    const snap = await getAirQualitySnapshot("110001", { db, fetchImpl: fetchMock as typeof fetch, waqiToken: "bad_tok", now });
    expect(snap.provenance.primarySource).toBe("OPEN_METEO_CAMS");
    expect(snap.provenance.isGriddedFallback).toBe(true);
    expect(snap.hourly24h).toHaveLength(24);
    expect(snap.hourly24h[0].hourLabel).toBe("16:00");
    expect(snap.pollutants.find((p) => p.key === "co")?.concentration).toBe(2);
    expect(snap.pollutants.find((p) => p.key === "co")?.subIndex).toBe(100);

    const logs = db.getRecentEtlLogs("110001");
    expect(logs[0].status).toBe("PARTIAL");
    expect(logs[0].fallback_triggered).toBe(1);
    db.close();
  });

  it("rejects WAQI '-' / stale >3h / >25km stations and uses Open-Meteo gridded", async () => {
    const db = new AirwatchDb(":memory:");
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const s = String(url);
      if (s.includes("india-pincode-api")) {
        return jsonRes({ state: "DELHI", district: "NEW DELHI", offices: [{ officeName: "CP", latitude: 28.63, longitude: 77.22 }] });
      }
      if (s.includes("air-quality-api.open-meteo.com")) return jsonRes(make48hOpenMeteoAq());
      if (s.includes("api.open-meteo.com")) return jsonRes(openMeteoWeather);
      return jsonRes({
        status: "ok",
        data: [
          { uid: 1, lat: 28.63, lon: 77.22, aqi: "-", station: { name: "Down", time: "2026-11-25T15:50:00+05:30" } },
          { uid: 2, lat: 28.63, lon: 77.22, aqi: "180", station: { name: "Stale", time: "2026-11-25T11:00:00+05:30" } },
          { uid: 3, lat: 28.95, lon: 77.55, aqi: "190", station: { name: "Far", time: "2026-11-25T15:50:00+05:30" } },
        ],
      });
    });

    const snap = await getAirQualitySnapshot("110001", { db, fetchImpl: fetchMock as typeof fetch, waqiToken: "tok", now });
    expect(snap.provenance.primarySource).toBe("OPEN_METEO_CAMS");
    expect(snap.cityStations).toHaveLength(1); // only UID 3 passes aqi & <3h, then rejected for >25km
    expect(db.getRecentEtlLogs("110001")[0].fallback_triggered).toBe(1);
    db.close();
  });

  it("merges partial WAQI iaqi via inverse US-EPA, backfills Open-Meteo, and hits 15m SQLite cache", async () => {
    const db = new AirwatchDb(":memory:");
    let upstreamCalls = 0;
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      upstreamCalls += 1;
      const s = String(url);
      if (s.includes("india-pincode-api")) {
        return jsonRes({ state: "DELHI", district: "NEW DELHI", offices: [{ officeName: "CP", latitude: 28.63, longitude: 77.22 }] });
      }
      if (s.includes("air-quality-api.open-meteo.com")) return jsonRes(make48hOpenMeteoAq());
      if (s.includes("api.open-meteo.com")) return jsonRes(openMeteoWeather);
      if (s.includes("/v2/map/bounds/")) {
        return jsonRes({
          status: "ok",
          data: [{ uid: 101, lat: 28.64, lon: 77.22, aqi: "150", station: { name: "ITO Delhi", time: "2026-11-25T15:45:00+05:30" } }],
        });
      }
      return jsonRes({ status: "ok", data: { time: { iso: "2026-11-25T15:45:00+05:30" }, iaqi: { pm25: { v: 150 } } } });
    });

    const snap1 = await getAirQualitySnapshot("110001", { db, fetchImpl: fetchMock as typeof fetch, waqiToken: "tok", now });
    expect(snap1.provenance.primarySource).toBe("WAQI_STATION");
    expect(snap1.provenance.isGriddedFallback).toBe(false);
    expect(snap1.pollutants.find((p) => p.key === "pm25")?.concentration).toBe(55.4);
    expect(snap1.pollutants.find((p) => p.key === "pm25")?.isInverseConvertedFromWaqi).toBe(true);
    expect(snap1.pollutants.find((p) => p.key === "co")?.concentration).toBe(2);
    expect(snap1.pollutants.find((p) => p.key === "co")?.isInverseConvertedFromWaqi).toBe(false);

    const callsAfterFirst = upstreamCalls;
    const snap2 = await getAirQualitySnapshot("110001", { db, fetchImpl: fetchMock as typeof fetch, waqiToken: "tok", now });
    expect(upstreamCalls).toBe(callsAfterFirst);
    expect(snap2.naqi.value).toBe(snap1.naqi.value);
    expect(db.getRecentEtlLogs("110001")[0].cache_hit).toBe(1);
    db.close();
  });
});

