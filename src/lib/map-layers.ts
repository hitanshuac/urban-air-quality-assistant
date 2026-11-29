import type { GeoJSONSource, LineLayerSpecification, Map as MapLibreMap } from "maplibre-gl";
import type { AirQualitySnapshot, CityStationPoint } from "@/lib/schemas";

export const DEFAULT_MAP_CENTER: [number, number] = [77.22, 28.61];
export const DEFAULT_MAP_ZOOM = 11;
export const PIN_FOCUS_ZOOM = 11.2;
export const NEIGHBORHOOD_RING_KM = 5;
export const MAX_VISIBLE_STATIONS = 18;
export const OPENFREEMAP_POSITRON_STYLE = "https://tiles.openfreemap.org/styles/positron";

const KM_PER_LAT_DEGREE = 111.32;
const RING_POLYGON_STEPS = 48;
const DEGREES_HALF_CIRCLE = 180;

/** Builds a GeoJSON polygon ring approximating a `radiusKm` circle around `(lon, lat)`. */
export function buildRadiusRingGeoJson(lon: number, lat: number, radiusKm: number) {
  const coords: [number, number][] = [];
  const latDeg = radiusKm / KM_PER_LAT_DEGREE;
  const lonDeg = radiusKm / (KM_PER_LAT_DEGREE * Math.cos((lat * Math.PI) / DEGREES_HALF_CIRCLE));
  for (let i = 0; i <= RING_POLYGON_STEPS; i += 1) {
    const theta = (i / RING_POLYGON_STEPS) * 2 * Math.PI;
    coords.push([lon + lonDeg * Math.cos(theta), lat + latDeg * Math.sin(theta)]);
  }
  return {
    type: "FeatureCollection" as const,
    features: [
      {
        type: "Feature" as const,
        properties: {},
        geometry: { type: "Polygon" as const, coordinates: [coords] },
      },
    ],
  };
}

/** Finds the matched ground station referenced by `snapshot.provenance`, if not gridded fallback. */
export function findMatchedStation(snapshot: AirQualitySnapshot): CityStationPoint | undefined {
  if (snapshot.provenance.isGriddedFallback) return undefined;
  return (
    snapshot.cityStations.find((s) => s.name === snapshot.provenance.stationName) ??
    snapshot.cityStations[0]
  );
}

/** Builds a dashed GeoJSON LineString connecting the PIN centroid to the matched ground station. */
export function buildStationConnectorGeoJson(
  lon: number,
  lat: number,
  matchedStation: CityStationPoint | undefined,
) {
  return {
    type: "FeatureCollection" as const,
    features: matchedStation
      ? [
          {
            type: "Feature" as const,
            properties: {},
            geometry: {
              type: "LineString" as const,
              coordinates: [
                [lon, lat],
                [matchedStation.lon, matchedStation.lat],
              ],
            },
          },
        ]
      : [],
  };
}

/** Returns true when WebGL or WebGL2 rendering contexts are supported in the current browser. */
export function hasWebGlSupport(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Creates or updates a MapLibre GeoJSON source and its associated line layer idempotently. */
export function upsertGeoJsonLineLayer(
  map: MapLibreMap,
  sourceId: string,
  layerId: string,
  data: GeoJSON.GeoJSON,
  paint: LineLayerSpecification["paint"],
): void {
  const existing = map.getSource(sourceId) as GeoJSONSource | undefined;
  if (existing) {
    existing.setData(data);
    return;
  }
  map.addSource(sourceId, { type: "geojson", data });
  map.addLayer({ id: layerId, type: "line", source: sourceId, paint });
}
