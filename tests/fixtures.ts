import { computeCigaretteEquivalent, computeCpcbNaqi } from "@/lib/cpcb-math";
import type { AirQualitySnapshot } from "@/lib/schemas";

export function makeTestSnapshot110001(): AirQualitySnapshot {
  const naqi = computeCpcbNaqi({ pm25: 140, pm10: 210, no2: 50, so2: 18, o3: 65, co: 1.5 });
  return {
    pincode: "110001",
    location: {
      pincode: "110001",
      locality: "New Delhi GPO",
      district: "NEW DELHI",
      state: "DELHI",
      lat: 28.61,
      lon: 77.22,
      resolvedSource: "india_pincode_api",
    },
    provenance: {
      primarySource: "OPEN_METEO_CAMS",
      isGriddedFallback: true,
      stationName: "Open-Meteo Gridded (ECMWF CAMS)",
      stationDistanceKm: null,
      observedAtIso: "2026-11-26T14:00",
      observedAtIst: "26 Nov, 14:00 IST",
    },
    naqi: {
      value: naqi.value,
      category: naqi.category,
      dominantPollutant: naqi.dominantPollutant,
      cigaretteEquivalentPerDay: computeCigaretteEquivalent(140),
      inversionRisk: "MODERATE",
    },
    pollutants: naqi.readings,
    weather: { temperatureC: 21, humidityPct: 60, windSpeedKmh: 4.2 },
    hourly24h: [
      { timeIso: "2026-11-26T14:00", hourLabel: "14:00", pm25: 75, pm10: 120 },
      { timeIso: "2026-11-26T15:00", hourLabel: "15:00", pm25: 80, pm10: 125 },
    ],
    periodAveragesPm25: { morning: 155, afternoon: 77.5, evening: 170 },
    bestVentilationWindow: { startHour: "14:00", endHour: "15:00", avgPm25: 77.5, peakPm25: 170, reductionVsPeakPct: 54.4 },
    cityStations: [],
  };
}

