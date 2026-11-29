import { z } from "zod";
import { getDb, type AirwatchDb } from "@/lib/db";
import { logger, redactUrl } from "@/lib/logger";
import { IndianPincodeSchema, PincodeLocationSchema, type PincodeLocation } from "@/lib/schemas";

const OfficeSchema = z.object({
  officeName: z.string().optional(),
  officeType: z.string().optional(),
  deliveryStatus: z.string().optional(),
  latitude: z.union([z.number(), z.string(), z.null()]).optional(),
  longitude: z.union([z.number(), z.string(), z.null()]).optional(),
});

const IndiaPincodeApiSchema = z.object({
  state: z.string().min(1),
  district: z.string().nullable().optional(),
  offices: z.array(OfficeSchema).min(1),
});

const OpenMeteoGeoSchema = z.object({
  results: z
    .array(
      z.object({
        name: z.string(),
        latitude: z.number(),
        longitude: z.number(),
        admin1: z.string().optional(),
        country_code: z.string().optional(),
      }),
    )
    .optional(),
});

const PINCODE_FETCH_TIMEOUT_MS = 6000;
const INDIA_MIN_LAT = 6;
const INDIA_MAX_LAT = 38;
const INDIA_MIN_LON = 68;
const INDIA_MAX_LON = 98;
const COORD_PRECISION_SCALE = 100_000;

/** Error raised when a 6-digit PIN code does not exist in India Post or geocoding records. */
export class PincodeNotFoundError extends Error {
  constructor(pincode: string) {
    super(`Indian PIN code ${pincode} was not found.`);
    this.name = "PincodeNotFoundError";
  }
}

/** Error raised when upstream PIN code resolution endpoints fail or time out. */
export class UpstreamPincodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UpstreamPincodeError";
  }
}

function toIndiaCoord(latRaw: unknown, lonRaw: unknown): { lat: number; lon: number } | null {
  const lat = typeof latRaw === "number" ? latRaw : typeof latRaw === "string" && latRaw.trim() !== "" ? Number(latRaw) : Number.NaN;
  const lon = typeof lonRaw === "number" ? lonRaw : typeof lonRaw === "string" && lonRaw.trim() !== "" ? Number(lonRaw) : Number.NaN;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < INDIA_MIN_LAT || lat > INDIA_MAX_LAT || lon < INDIA_MIN_LON || lon > INDIA_MAX_LON) return null;
  return { lat, lon };
}

function normalizeState(name: string): string {
  return name.toLowerCase().replace(/\bnct of\b/g, "").replace(/[^a-z]/g, "");
}

function pickLocality(offices: z.infer<typeof OfficeSchema>[], fallback: string): string {
  const preferred =
    offices.find((o) => o.deliveryStatus?.toLowerCase() === "delivery" && o.officeName) ??
    offices.find((o) => o.officeType?.toUpperCase() === "HO" && o.officeName) ??
    offices.find((o) => Boolean(o.officeName));
  return preferred?.officeName?.trim() || fallback;
}

async function fallbackGeocodeDistrict(
  district: string | null,
  state: string,
  fetchImpl: typeof fetch,
): Promise<{ lat: number; lon: number } | null> {
  const queryName = district?.trim() || state.trim();
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(queryName)}&count=5&language=en&format=json&countryCode=IN`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(PINCODE_FETCH_TIMEOUT_MS) });
  if (!res.ok) return null;

  const parsed = OpenMeteoGeoSchema.safeParse(await res.json());
  if (!parsed.success || !parsed.data.results?.length) return null;

  const targetState = normalizeState(state);
  const inBounds = parsed.data.results.filter((r) => toIndiaCoord(r.latitude, r.longitude) !== null);
  const stateMatch = inBounds.find((r) => {
    if (!r.admin1) return false;
    const cand = normalizeState(r.admin1);
    return cand === targetState || cand.includes(targetState) || targetState.includes(cand);
  });
  const chosen = stateMatch ?? inBounds[0];
  return chosen ? { lat: chosen.latitude, lon: chosen.longitude } : null;
}

/**
 * Resolves any 6-digit Indian PIN code via SQLite cache -> `india-pincode-api` centroid
 * -> Open-Meteo district+state geocoding fallback, clamping coordinates to India bounds.
 */
export async function resolveIndianPincode(
  rawPin: string,
  options?: { db?: AirwatchDb; fetchImpl?: typeof fetch },
): Promise<PincodeLocation> {
  const pincode = IndianPincodeSchema.parse(rawPin);
  const db = options?.db ?? getDb();
  const fetchImpl = options?.fetchImpl ?? fetch;

  const cached = db.getCachedPincode(pincode);
  if (cached) return cached;

  const url = `https://aniket-thapa.github.io/india-pincode-api/pincodes/${pincode}.json`;
  let res: Response;
  try {
    res = await fetchImpl(url, { signal: AbortSignal.timeout(PINCODE_FETCH_TIMEOUT_MS) });
  } catch (err) {
    logger.warn("pincode_api_network_error", { pincode, url: redactUrl(url), error: String(err) });
    throw new UpstreamPincodeError("India Pincode service timed out or failed.");
  }

  if (res.status === 404) throw new PincodeNotFoundError(pincode);
  if (!res.ok) throw new UpstreamPincodeError(`India Pincode service returned HTTP ${res.status}`);

  const parsed = IndiaPincodeApiSchema.safeParse(await res.json());
  if (!parsed.success) throw new PincodeNotFoundError(pincode);

  const state = parsed.data.state.trim();
  const district = parsed.data.district?.trim() || null;
  const locality = pickLocality(parsed.data.offices, district ?? state);
  const validCoords = parsed.data.offices
    .map((o) => toIndiaCoord(o.latitude, o.longitude))
    .filter((c): c is { lat: number; lon: number } => c !== null);

  let coords: { lat: number; lon: number } | null = null;
  let resolvedSource: PincodeLocation["resolvedSource"] = "india_pincode_api";

  if (validCoords.length > 0) {
    const sum = validCoords.reduce((acc, c) => ({ lat: acc.lat + c.lat, lon: acc.lon + c.lon }), { lat: 0, lon: 0 });
    coords = {
      lat: Math.round((sum.lat / validCoords.length) * COORD_PRECISION_SCALE) / COORD_PRECISION_SCALE,
      lon: Math.round((sum.lon / validCoords.length) * COORD_PRECISION_SCALE) / COORD_PRECISION_SCALE,
    };
  } else {
    coords = await fallbackGeocodeDistrict(district, state, fetchImpl);
    resolvedSource = "open_meteo_geocoding";
  }

  if (!coords) throw new PincodeNotFoundError(pincode);

  const location = PincodeLocationSchema.parse({
    pincode,
    locality,
    district,
    state,
    lat: coords.lat,
    lon: coords.lon,
    resolvedSource,
  });
  db.upsertPincode(location);
  return location;
}

