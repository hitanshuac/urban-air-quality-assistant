import type { CpcbCategory, PollutantKey, UserProfile } from "@/lib/schemas";

export interface BreakpointSegment {
  readonly bLo: number;
  readonly bHi: number;
  readonly iLo: number;
  readonly iHi: number;
}

export interface PollutantMeta {
  readonly label: string;
  readonly unit: "ug/m3" | "mg/m3";
  readonly safeLimit: number;
  readonly cpcbSegments: readonly BreakpointSegment[];
}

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

export interface UsEpaInverseTable {
  readonly ugm3PerEpaUnit: number;
  readonly segments: readonly BreakpointSegment[];
}

export const US_EPA_INVERSE_CONFIG: Record<PollutantKey, UsEpaInverseTable> = {
  pm25: {
    ugm3PerEpaUnit: 1,
    segments: [
      { iLo: 0, iHi: 50, bLo: 0, bHi: 12.0 },
      { iLo: 50, iHi: 100, bLo: 12.0, bHi: 35.4 },
      { iLo: 100, iHi: 150, bLo: 35.4, bHi: 55.4 },
      { iLo: 150, iHi: 200, bLo: 55.4, bHi: 150.4 },
      { iLo: 200, iHi: 300, bLo: 150.4, bHi: 250.4 },
      { iLo: 300, iHi: 400, bLo: 250.4, bHi: 350.4 },
      { iLo: 400, iHi: 500, bLo: 350.4, bHi: 500.4 },
    ],
  },
  pm10: {
    ugm3PerEpaUnit: 1,
    segments: [
      { iLo: 0, iHi: 50, bLo: 0, bHi: 54 },
      { iLo: 50, iHi: 100, bLo: 54, bHi: 154 },
      { iLo: 100, iHi: 150, bLo: 154, bHi: 254 },
      { iLo: 150, iHi: 200, bLo: 254, bHi: 354 },
      { iLo: 200, iHi: 300, bLo: 354, bHi: 424 },
      { iLo: 300, iHi: 400, bLo: 424, bHi: 504 },
      { iLo: 400, iHi: 500, bLo: 504, bHi: 604 },
    ],
  },
  no2: {
    ugm3PerEpaUnit: 1.88, // ppb -> ug/m3 at 25C, 1 atm
    segments: [
      { iLo: 0, iHi: 50, bLo: 0, bHi: 53 },
      { iLo: 50, iHi: 100, bLo: 53, bHi: 100 },
      { iLo: 100, iHi: 150, bLo: 100, bHi: 360 },
      { iLo: 150, iHi: 200, bLo: 360, bHi: 649 },
      { iLo: 200, iHi: 300, bLo: 649, bHi: 1249 },
      { iLo: 300, iHi: 400, bLo: 1249, bHi: 1649 },
      { iLo: 400, iHi: 500, bLo: 1649, bHi: 2049 },
    ],
  },
  so2: {
    ugm3PerEpaUnit: 2.62, // ppb -> ug/m3 at 25C, 1 atm
    segments: [
      { iLo: 0, iHi: 50, bLo: 0, bHi: 35 },
      { iLo: 50, iHi: 100, bLo: 35, bHi: 75 },
      { iLo: 100, iHi: 150, bLo: 75, bHi: 185 },
      { iLo: 150, iHi: 200, bLo: 185, bHi: 304 },
      { iLo: 200, iHi: 300, bLo: 304, bHi: 604 },
      { iLo: 300, iHi: 400, bLo: 604, bHi: 804 },
      { iLo: 400, iHi: 500, bLo: 804, bHi: 1004 },
    ],
  },
  o3: {
    ugm3PerEpaUnit: 1960, // ppm -> ug/m3 at 25C, 1 atm
    segments: [
      { iLo: 0, iHi: 50, bLo: 0, bHi: 0.054 },
      { iLo: 50, iHi: 100, bLo: 0.054, bHi: 0.07 },
      { iLo: 100, iHi: 150, bLo: 0.07, bHi: 0.085 },
      { iLo: 150, iHi: 200, bLo: 0.085, bHi: 0.105 },
      { iLo: 200, iHi: 300, bLo: 0.105, bHi: 0.2 },
      { iLo: 300, iHi: 400, bLo: 0.404, bHi: 0.504 },
      { iLo: 400, iHi: 500, bLo: 0.504, bHi: 0.604 },
    ],
  },
  co: {
    ugm3PerEpaUnit: 1145, // ppm -> ug/m3 at 25C, 1 atm
    segments: [
      { iLo: 0, iHi: 50, bLo: 0, bHi: 4.4 },
      { iLo: 50, iHi: 100, bLo: 4.4, bHi: 9.4 },
      { iLo: 100, iHi: 150, bLo: 9.4, bHi: 12.4 },
      { iLo: 150, iHi: 200, bLo: 12.4, bHi: 15.4 },
      { iLo: 200, iHi: 300, bLo: 15.4, bHi: 30.4 },
      { iLo: 300, iHi: 400, bLo: 30.4, bHi: 40.4 },
      { iLo: 400, iHi: 500, bLo: 40.4, bHi: 50.4 },
    ],
  },
};

export interface CpcbCategoryStyleMeta {
  readonly key: CpcbCategory;
  readonly min: number;
  readonly max: number;
  readonly textHex: string;
  readonly bgHex: string;
  readonly borderHex: string;
  readonly accentHex: string;
}

export const CPCB_CATEGORY_STYLES: readonly CpcbCategoryStyleMeta[] = [
  { key: "Good", min: 0, max: 50, textHex: "#14532D", bgHex: "#DCFCE7", borderHex: "#86EFAC", accentHex: "#15803D" },
  { key: "Satisfactory", min: 51, max: 100, textHex: "#365314", bgHex: "#ECFCCB", borderHex: "#BEF264", accentHex: "#4D7C0F" },
  { key: "Moderate", min: 101, max: 200, textHex: "#713F12", bgHex: "#FEF9C3", borderHex: "#FDE047", accentHex: "#A16207" },
  { key: "Poor", min: 201, max: 300, textHex: "#7C2D12", bgHex: "#FFEDD5", borderHex: "#FDBA74", accentHex: "#C2410C" },
  { key: "Very Poor", min: 301, max: 400, textHex: "#7F1D1D", bgHex: "#FEE2E2", borderHex: "#FCA5A5", accentHex: "#B91C1C" },
  { key: "Severe", min: 401, max: 500, textHex: "#450A0A", bgHex: "#FECACA", borderHex: "#F87171", accentHex: "#7F1D1D" },
];

export const ARAI_CO2_G_PER_KM: Record<UserProfile["commuteMode"], number> = {
  solo_car: 170,
  two_wheeler: 45,
  metro_bus: 30,
  walk_cycle_wfh: 0,
};

export const TAILPIPE_PM25_G_PER_KM: Record<UserProfile["commuteMode"], number> = {
  solo_car: 0.04,
  two_wheeler: 0.025,
  metro_bus: 0.005,
  walk_cycle_wfh: 0,
};

export const EXPOSURE_REDUCTION_FACTORS = {
  n95Mask: 0.38,
  hepaPurifier: 0.45,
  enclosedTransitVsTwoWheeler: 0.2,
  minVentilationShiftFactor: 0.05,
  maxVentilationShiftFactor: 0.45,
} as const;

