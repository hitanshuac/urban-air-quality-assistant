import { describe, expect, it } from "vitest";
import { EVALUATOR_PERSONAS } from "@/config/personas";
import {
  computeChoiceImpact,
  computeCigaretteEquivalent,
  computeCpcbNaqi,
  computeCpcbSubIndex,
  computeHourlyAnalytics,
  computeInversionRisk,
  haversineDistanceKm,
  inverseUsEpaToUgm3,
  normalizeCoUgm3ToMgm3,
} from "@/lib/cpcb-math";
import {
  AdvisoryResponseSchema,
  AirQualitySnapshotSchema,
  IndianPincodeSchema,
  PincodeLocationSchema,
  type AirQualitySnapshot,
} from "@/lib/schemas";

describe("CPCB NAQI & Unit Normalization", () => {
  it("computes exact PM2.5 CPCB breakpoints across 0..380+", () => {
    expect(computeCpcbSubIndex("pm25", 0)).toBe(0);
    expect(computeCpcbSubIndex("pm25", 30)).toBe(50);
    expect(computeCpcbSubIndex("pm25", 60)).toBe(100);
    expect(computeCpcbSubIndex("pm25", 90)).toBe(200);
    expect(computeCpcbSubIndex("pm25", 120)).toBe(300);
    expect(computeCpcbSubIndex("pm25", 250)).toBe(400);
    expect(computeCpcbSubIndex("pm25", 380)).toBe(500);
    expect(computeCpcbSubIndex("pm25", 450)).toBe(500);
  });

  it("computes exact CPCB sub-indices for PM10, NO2, SO2, O3, and CO mg/m3", () => {
    expect(computeCpcbSubIndex("pm10", 100)).toBe(100);
    expect(computeCpcbSubIndex("pm10", 250)).toBe(200);
    expect(computeCpcbSubIndex("no2", 80)).toBe(100);
    expect(computeCpcbSubIndex("so2", 380)).toBe(200);
    expect(computeCpcbSubIndex("o3", 168)).toBe(200);
    const coMgm3 = normalizeCoUgm3ToMgm3(2000);
    expect(coMgm3).toBe(2);
    expect(computeCpcbSubIndex("co", coMgm3)).toBe(100);
  });

  it("picks maximum sub-index as overall NAQI and dominant pollutant", () => {
    const result = computeCpcbNaqi({
      pm25: 120,
      pm10: 150,
      no2: 40,
      so2: 20,
      o3: 50,
      co: normalizeCoUgm3ToMgm3(1000),
    });
    expect(result.value).toBe(300);
    expect(result.category).toBe("Poor");
    expect(result.dominantPollutant).toBe("pm25");
    expect(result.readings).toHaveLength(6);
  });
});

describe("Inverse US-EPA to ug/m3 Conversion (WAQI Trap)", () => {
  it("inverts PM2.5 US-EPA AQI boundaries accurately", () => {
    expect(inverseUsEpaToUgm3("pm25", 0)).toBe(0);
    expect(inverseUsEpaToUgm3("pm25", 50)).toBe(12);
    expect(inverseUsEpaToUgm3("pm25", 100)).toBe(35.4);
    expect(inverseUsEpaToUgm3("pm25", 150)).toBe(55.4);
    expect(inverseUsEpaToUgm3("pm25", 200)).toBe(150.4);
    expect(inverseUsEpaToUgm3("pm25", 300)).toBe(250.4);
    expect(inverseUsEpaToUgm3("pm25", 500)).toBe(500.4);
    expect(inverseUsEpaToUgm3("pm25", 650)).toBe(500.4);
  });

  it("inverts gaseous EPA indices to ug/m3 and handles invalid/negative values", () => {
    expect(inverseUsEpaToUgm3("no2", 100)).toBe(188);
    expect(inverseUsEpaToUgm3("so2", 100)).toBe(196.5);
    expect(inverseUsEpaToUgm3("co", 100)).toBe(10763);
    expect(inverseUsEpaToUgm3("pm25", -10)).toBe(0);
    expect(inverseUsEpaToUgm3("pm25", null)).toBeNull();
    expect(inverseUsEpaToUgm3("pm25", Number.NaN)).toBeNull();
  });
});

describe("Exposure, Ventilation, Inversion & Simulator Analytics", () => {
  it("computes Berkeley Earth cigarette equivalence accurately", () => {
    expect(computeCigaretteEquivalent(0)).toBe(0);
    expect(computeCigaretteEquivalent(22)).toBe(1);
    expect(computeCigaretteEquivalent(120)).toBe(5.5);
    expect(computeCigaretteEquivalent(250)).toBe(11.4);
  });

  it("finds lowest rolling 2-hour ventilation window and period averages", () => {
    const hourly = Array.from({ length: 24 }, (_, h) => ({
      timeIso: `2026-11-25T${String(h).padStart(2, "0")}:00`,
      hourLabel: `${String(h).padStart(2, "0")}:00`,
      pm25: h === 14 || h === 15 ? 45 : h >= 6 && h <= 11 ? 180 : 120,
      pm10: 210,
    }));
    const analytics = computeHourlyAnalytics(hourly);
    expect(analytics.bestVentilationWindow.startHour).toBe("14:00");
    expect(analytics.bestVentilationWindow.endHour).toBe("15:00");
    expect(analytics.bestVentilationWindow.avgPm25).toBe(45);
    expect(analytics.bestVentilationWindow.reductionVsPeakPct).toBe(75);
    expect(analytics.periodAveragesPm25.morning).toBe(180);

    const flatZero = computeHourlyAnalytics([
      { timeIso: "2026-11-25T00:00", hourLabel: "00:00", pm25: 0, pm10: 0 },
    ]);
    expect(flatZero.bestVentilationWindow.reductionVsPeakPct).toBe(0);

    const minAtEnd = Array.from({ length: 24 }, (_, i) => ({
      timeIso: `2026-11-25T${String(i).padStart(2, "0")}:00`,
      hourLabel: `${String(i).padStart(2, "0")}:00`,
      pm25: 200 - i * 5,
      pm10: 210,
    }));
    const endAnalytics = computeHourlyAnalytics(minAtEnd);
    expect(endAnalytics.bestVentilationWindow.startHour).toBe("22:00");
    expect(endAnalytics.bestVentilationWindow.endHour).toBe("23:00");
  });

  it("classifies winter inversion risk across LOW, MODERATE, and HIGH", () => {
    expect(computeInversionRisk({ windSpeedKmh: 4, humidityPct: 82, pm25Ugm3: 150 })).toBe("HIGH");
    expect(computeInversionRisk({ windSpeedKmh: 4, humidityPct: 82, pm25Ugm3: 55 })).toBe("MODERATE");
    expect(computeInversionRisk({ windSpeedKmh: 12, humidityPct: 45, pm25Ugm3: 110 })).toBe("LOW");
  });

  it("computes ARAI CO2 savings & estimated exposure reduction cleanly", () => {
    const naqi = computeCpcbNaqi({ pm25: 150, pm10: 200, no2: 50, so2: 20, o3: 40, co: 1.5 });
    const snapshot: AirQualitySnapshot = {
      pincode: "110001",
      location: {
        pincode: "110001",
        locality: "Connaught Place",
        district: "New Delhi",
        state: "Delhi",
        lat: 28.63,
        lon: 77.22,
        resolvedSource: "india_pincode_api",
      },
      provenance: {
        primarySource: "OPEN_METEO_CAMS",
        isGriddedFallback: true,
        stationName: "Open-Meteo Gridded",
        stationDistanceKm: null,
        observedAtIso: "2026-11-25T10:30:00.000Z",
        observedAtIst: "25 Nov, 16:00 IST",
      },
      naqi: {
        value: naqi.value,
        category: naqi.category,
        dominantPollutant: naqi.dominantPollutant,
        cigaretteEquivalentPerDay: computeCigaretteEquivalent(150),
        inversionRisk: "HIGH",
      },
      pollutants: naqi.readings,
      weather: { temperatureC: 19, humidityPct: 78, windSpeedKmh: 4.5 },
      hourly24h: [
        { timeIso: "2026-11-25T14:00", hourLabel: "14:00", pm25: 90, pm10: 140 },
        { timeIso: "2026-11-25T15:00", hourLabel: "15:00", pm25: 90, pm10: 140 },
      ],
      periodAveragesPm25: { morning: 150, afternoon: 90, evening: 160 },
      bestVentilationWindow: {
        startHour: "14:00",
        endHour: "15:00",
        avgPm25: 90,
        peakPm25: 180,
        reductionVsPeakPct: 50,
      },
      cityStations: [],
    };
    expect(AirQualitySnapshotSchema.parse(snapshot).pincode).toBe("110001");

    const commuter = EVALUATOR_PERSONAS[0];
    const impact = computeChoiceImpact(snapshot, commuter, {
      switchToMetroOrBus: true,
      wearN95Mask: true,
      runHepaPurifier: false,
      shiftOutdoorToVentilationWindow: true,
    });
    expect(impact.avoidedCo2KgPerWeek).toBe(19.6);
    expect(impact.exposureReductionPct).toBe(65.9);
    expect(impact.mitigatedDailyExposurePm25).toBeLessThan(150);
  });

  it("computes accurate Haversine distances across Indian stations/cities", () => {
    const cpToIto = haversineDistanceKm(28.6315, 77.2167, 28.6289, 77.2405);
    expect(cpToIto).toBeGreaterThan(2);
    expect(cpToIto).toBeLessThan(3);

    const delhiToMumbai = haversineDistanceKm(28.6139, 77.209, 19.076, 72.8777);
    expect(delhiToMumbai).toBeGreaterThan(1100);
    expect(delhiToMumbai).toBeLessThan(1200);
  });
});

describe("Canonical Zod Guards", () => {
  it("validates 3 evaluator personas and rejects invalid PINs, coords & missing meta", () => {
    expect(EVALUATOR_PERSONAS).toHaveLength(3);
    expect(EVALUATOR_PERSONAS[0].pincode).toBe("110001");
    expect(EVALUATOR_PERSONAS[1].pincode).toBe("110001");
    expect(EVALUATOR_PERSONAS[2].pincode).toBe("700001");

    expect(IndianPincodeSchema.safeParse("011001").success).toBe(false);
    expect(IndianPincodeSchema.safeParse("11001").success).toBe(false);
    expect(IndianPincodeSchema.safeParse("abc123").success).toBe(false);

    expect(
      PincodeLocationSchema.safeParse({
        pincode: "110001",
        locality: "Out",
        district: null,
        state: "Unknown",
        lat: 51.5,
        lon: -0.12,
        resolvedSource: "india_pincode_api",
      }).success,
    ).toBe(false);

    expect(
      AdvisoryResponseSchema.safeParse({
        headline: "Stay indoors",
        routine: [],
        indoorHacks: [],
        communityRippleNote: "Note",
      }).success,
    ).toBe(false);
  });
});

