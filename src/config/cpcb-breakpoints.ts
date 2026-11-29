import { US_EPA_INVERSE_CONFIG, type BreakpointSegment, type UsEpaInverseTable } from "@/config/us-epa-breakpoints";
import type { CpcbCategory, PollutantKey, UserProfile } from "@/lib/schemas";

export { US_EPA_INVERSE_CONFIG, type BreakpointSegment, type UsEpaInverseTable };

/** Display metadata, safe limit, and official CPCB NAQI breakpoint table for one pollutant. */
export interface PollutantMeta {
  readonly label: string;
  readonly unit: "ug/m3" | "mg/m3";
  readonly safeLimit: number;
  readonly cpcbSegments: readonly BreakpointSegment[];
}

/** Official Indian CPCB National Air Quality Index (NAQI) 24-hour / 8-hour breakpoints. */
export const CPCB_POLLUTANT_CONFIG: Record<PollutantKey, PollutantMeta> = {
  pm25: {
    label: "PM2.5",
    unit: "ug/m3",
    safeLimit: 60,
    cpcbSegments: [
      { bLo: 0, bHi: 30, iLo: 0, iHi: 50 },
      { bLo: 30, bHi: 60, iLo: 51, iHi: 100 },
      { bLo: 60, bHi: 90, iLo: 101, iHi: 200 },
      { bLo: 90, bHi: 120, iLo: 201, iHi: 300 },
      { bLo: 120, bHi: 250, iLo: 301, iHi: 400 },
      { bLo: 250, bHi: 380, iLo: 401, iHi: 500 },
    ],
  },
  pm10: {
    label: "PM10",
    unit: "ug/m3",
    safeLimit: 100,
    cpcbSegments: [
      { bLo: 0, bHi: 50, iLo: 0, iHi: 50 },
      { bLo: 50, bHi: 100, iLo: 51, iHi: 100 },
      { bLo: 100, bHi: 250, iLo: 101, iHi: 200 },
      { bLo: 250, bHi: 350, iLo: 201, iHi: 300 },
      { bLo: 350, bHi: 430, iLo: 301, iHi: 400 },
      { bLo: 430, bHi: 510, iLo: 401, iHi: 500 },
    ],
  },
  no2: {
    label: "NO2",
    unit: "ug/m3",
    safeLimit: 80,
    cpcbSegments: [
      { bLo: 0, bHi: 40, iLo: 0, iHi: 50 },
      { bLo: 40, bHi: 80, iLo: 51, iHi: 100 },
      { bLo: 80, bHi: 180, iLo: 101, iHi: 200 },
      { bLo: 180, bHi: 280, iLo: 201, iHi: 300 },
      { bLo: 280, bHi: 400, iLo: 301, iHi: 400 },
      { bLo: 400, bHi: 520, iLo: 401, iHi: 500 },
    ],
  },
  so2: {
    label: "SO2",
    unit: "ug/m3",
    safeLimit: 80,
    cpcbSegments: [
      { bLo: 0, bHi: 40, iLo: 0, iHi: 50 },
      { bLo: 40, bHi: 80, iLo: 51, iHi: 100 },
      { bLo: 80, bHi: 380, iLo: 101, iHi: 200 },
      { bLo: 380, bHi: 800, iLo: 201, iHi: 300 },
      { bLo: 800, bHi: 1600, iLo: 301, iHi: 400 },
      { bLo: 1600, bHi: 2400, iLo: 401, iHi: 500 },
    ],
  },
  o3: {
    label: "O3",
    unit: "ug/m3",
    safeLimit: 100,
    cpcbSegments: [
      { bLo: 0, bHi: 50, iLo: 0, iHi: 50 },
      { bLo: 50, bHi: 100, iLo: 51, iHi: 100 },
      { bLo: 100, bHi: 168, iLo: 101, iHi: 200 },
      { bLo: 168, bHi: 208, iLo: 201, iHi: 300 },
      { bLo: 208, bHi: 748, iLo: 301, iHi: 400 },
      { bLo: 748, bHi: 939, iLo: 401, iHi: 500 },
    ],
  },
  co: {
    label: "CO",
    unit: "mg/m3",
    safeLimit: 2.0,
    cpcbSegments: [
      { bLo: 0, bHi: 1.0, iLo: 0, iHi: 50 },
      { bLo: 1.0, bHi: 2.0, iLo: 51, iHi: 100 },
      { bLo: 2.0, bHi: 10.0, iLo: 101, iHi: 200 },
      { bLo: 10.0, bHi: 17.0, iLo: 201, iHi: 300 },
      { bLo: 17.0, bHi: 34.0, iLo: 301, iHi: 400 },
      { bLo: 34.0, bHi: 51.0, iLo: 401, iHi: 500 },
    ],
  },
};

/** High-contrast (>=4.5:1 WCAG AA) solid-surface styling tokens per CPCB severity band. */
export interface CpcbCategoryStyleMeta {
  readonly key: CpcbCategory;
  readonly min: number;
  readonly max: number;
  readonly textHex: string;
  readonly bgHex: string;
  readonly borderHex: string;
  readonly accentHex: string;
}

/** Ordered CPCB severity bands from Good (0-50) to Severe (401-500). */
export const CPCB_CATEGORY_STYLES: readonly CpcbCategoryStyleMeta[] = [
  { key: "Good", min: 0, max: 50, textHex: "#14532D", bgHex: "#DCFCE7", borderHex: "#86EFAC", accentHex: "#15803D" },
  { key: "Satisfactory", min: 51, max: 100, textHex: "#365314", bgHex: "#ECFCCB", borderHex: "#BEF264", accentHex: "#4D7C0F" },
  { key: "Moderate", min: 101, max: 200, textHex: "#713F12", bgHex: "#FEF9C3", borderHex: "#FDE047", accentHex: "#A16207" },
  { key: "Poor", min: 201, max: 300, textHex: "#7C2D12", bgHex: "#FFEDD5", borderHex: "#FDBA74", accentHex: "#C2410C" },
  { key: "Very Poor", min: 301, max: 400, textHex: "#7F1D1D", bgHex: "#FEE2E2", borderHex: "#FCA5A5", accentHex: "#B91C1C" },
  { key: "Severe", min: 401, max: 500, textHex: "#450A0A", bgHex: "#FECACA", borderHex: "#F87171", accentHex: "#7F1D1D" },
];

/** ARAI/IPCC Indian urban commuter CO2 emission factors (grams CO2 per passenger-km). */
export const ARAI_CO2_G_PER_KM: Record<UserProfile["commuteMode"], number> = {
  solo_car: 170,
  two_wheeler: 45,
  metro_bus: 30,
  walk_cycle_wfh: 0,
};

/** Indian urban tailpipe exhaust PM2.5 emission factors (grams PM2.5 per passenger-km). */
export const TAILPIPE_PM25_G_PER_KM: Record<UserProfile["commuteMode"], number> = {
  solo_car: 0.04,
  two_wheeler: 0.025,
  metro_bus: 0.005,
  walk_cycle_wfh: 0,
};

/** Literature-grounded multiplicative exposure mitigation fractions for the choice simulator. */
export const EXPOSURE_REDUCTION_FACTORS = {
  n95Mask: 0.38,
  hepaPurifier: 0.45,
  enclosedTransitVsTwoWheeler: 0.2,
  minVentilationShiftFactor: 0.05,
  maxVentilationShiftFactor: 0.45,
} as const;
