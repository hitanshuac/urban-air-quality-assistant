import type { PollutantKey } from "@/lib/schemas";

/** Single piecewise-linear breakpoint segment mapping source index to concentration. */
export interface BreakpointSegment {
  readonly bLo: number;
  readonly bHi: number;
  readonly iLo: number;
  readonly iHi: number;
}

/** Inverse US-EPA AQI lookup table and unit conversion factor to ug/m3. */
export interface UsEpaInverseTable {
  readonly ugm3PerEpaUnit: number;
  readonly segments: readonly BreakpointSegment[];
}

/**
 * Official US-EPA AQI -> concentration breakpoints (inverted) with ambient 25C/1atm
 * unit conversion multipliers so WAQI `iaqi.*.v` sub-indices convert accurately to ug/m3.
 */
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
    ugm3PerEpaUnit: 1.88,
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
    ugm3PerEpaUnit: 2.62,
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
    ugm3PerEpaUnit: 1960,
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
    ugm3PerEpaUnit: 1145,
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
