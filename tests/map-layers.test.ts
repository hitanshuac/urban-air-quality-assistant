import { describe, expect, it } from "vitest";
import { EVALUATOR_PERSONAS } from "@/config/personas";
import {
  computeChoiceImpact,
  computeHourlyAnalytics,
  computeInversionRisk,
  haversineDistanceKm,
} from "@/lib/cpcb-math";
import {
  computeChoiceImpact as computeChoiceImpactDirect,
  computeHourlyAnalytics as computeHourlyAnalyticsDirect,
  computeInversionRisk as computeInversionRiskDirect,
} from "@/lib/exposure-math";
import {
  buildRadiusRingGeoJson,
  buildStationConnectorGeoJson,
  findMatchedStation,
  NEIGHBORHOOD_RING_KM,
} from "@/lib/map-layers";
import { makeTestSnapshot110001 } from "./fixtures";

describe("Map Layers GeoJSON Builders & Station Matching", () => {
  it("builds a closed 5 km GeoJSON polygon ring centered on the PIN coordinates", () => {
    const ring = buildRadiusRingGeoJson(77.22, 28.61, NEIGHBORHOOD_RING_KM);
    expect(ring.type).toBe("FeatureCollection");
    expect(ring.features).toHaveLength(1);
    const coords = ring.features[0].geometry.coordinates[0];
    expect(coords.length).toBeGreaterThan(20);
    expect(coords[0][0]).toBeCloseTo(coords[coords.length - 1][0], 5);
    expect(coords[0][1]).toBeCloseTo(coords[coords.length - 1][1], 5);
    const edgeDist = haversineDistanceKm(28.61, 77.22, coords[0][1], coords[0][0]);
    expect(edgeDist).toBeGreaterThan(4.8);
    expect(edgeDist).toBeLessThan(5.2);
  });

  it("matches ground station and builds connector LineString only when not gridded fallback", () => {
    const griddedSnap = makeTestSnapshot110001();
    expect(findMatchedStation(griddedSnap)).toBeUndefined();
    const emptyLine = buildStationConnectorGeoJson(77.22, 28.61, undefined);
    expect(emptyLine.features).toHaveLength(0);

    const stationSnap = {
      ...griddedSnap,
      provenance: {
        ...griddedSnap.provenance,
        primarySource: "WAQI_STATION" as const,
        isGriddedFallback: false,
        stationName: "ITO Delhi",
        stationDistanceKm: 2.4,
      },
      cityStations: [
        {
          uid: "101",
          name: "ITO Delhi",
          lat: 28.6289,
          lon: 77.2405,
          distanceKm: 2.4,
          aqiReported: 245,
          observedAtIso: "2026-11-25T10:00:00.000Z",
        },
      ],
    };
    const matched = findMatchedStation(stationSnap);
    expect(matched?.uid).toBe("101");
    const connector = buildStationConnectorGeoJson(77.22, 28.61, matched);
    expect(connector.features).toHaveLength(1);
    expect(connector.features[0].geometry.coordinates).toEqual([
      [77.22, 28.61],
      [77.2405, 28.6289],
    ]);
  });
});

describe("Exposure Math Re-Exports & Boundary Edge Cases", () => {
  it("preserves identical exports across cpcb-math and exposure-math", () => {
    expect(computeHourlyAnalytics).toBe(computeHourlyAnalyticsDirect);
    expect(computeInversionRisk).toBe(computeInversionRiskDirect);
    expect(computeChoiceImpact).toBe(computeChoiceImpactDirect);
  });

  it("handles empty hourly curve and capped exposure reduction edge cases", () => {
    const emptyAnalytics = computeHourlyAnalytics([]);
    expect(emptyAnalytics.bestVentilationWindow.startHour).toBe("00:00");
    expect(emptyAnalytics.periodAveragesPm25).toEqual({ morning: 0, afternoon: 0, evening: 0 });

    const snap = makeTestSnapshot110001();
    const zeroToggles = computeChoiceImpact(snap, EVALUATOR_PERSONAS[0], {
      switchToMetroOrBus: false,
      wearN95Mask: false,
      runHepaPurifier: false,
      shiftOutdoorToVentilationWindow: false,
    });
    expect(zeroToggles.exposureReductionPct).toBe(0);
    expect(zeroToggles.avoidedCo2KgPerWeek).toBe(0);

    const maxToggles = computeChoiceImpact(snap, EVALUATOR_PERSONAS[2], {
      switchToMetroOrBus: true,
      wearN95Mask: true,
      runHepaPurifier: true,
      shiftOutdoorToVentilationWindow: true,
    });
    expect(maxToggles.exposureReductionPct).toBeLessThanOrEqual(95);
    expect(maxToggles.avoidedCo2KgPerWeek).toBeGreaterThan(0);
  });
});
