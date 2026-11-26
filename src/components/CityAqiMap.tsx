"use client";

import { useEffect, useRef, useState } from "react";
import { Map as MapLibreMap, Marker, setWorkerUrl, type GeoJSONSource } from "maplibre-gl";
import { LocateFixed, Minus, Plus } from "lucide-react";
import { CPCB_CATEGORY_STYLES } from "@/config/cpcb-breakpoints";
import { getCpcbCategory } from "@/lib/cpcb-math";
import type { AirQualitySnapshot, CityStationPoint } from "@/lib/schemas";

interface CityAqiMapProps {
  snapshot: AirQualitySnapshot | null;
}

function buildRadiusRingGeoJson(lon: number, lat: number, radiusKm: number) {
  const coords: [number, number][] = [];
  const steps = 48;
  const latDeg = radiusKm / 111.32;
  const lonDeg = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= steps; i += 1) {
    const theta = (i / steps) * 2 * Math.PI;
    coords.push([lon + lonDeg * Math.cos(theta), lat + latDeg * Math.sin(theta)]);
  }
  return {
    type: "FeatureCollection" as const,
    features: [{ type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [coords] } }],
  };
}

function hasWebGlSupport(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

export default function CityAqiMap({ snapshot }: CityAqiMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const [mapReady, setMapReady] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [selectedStation, setSelectedStation] = useState<CityStationPoint | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    if (!hasWebGlSupport()) {
      setWebglUnavailable(true);
      return;
    }

    let map: MapLibreMap;
    try {
      setWorkerUrl("/maplibre-gl-worker.mjs");
      map = new MapLibreMap({
        container: containerRef.current,
        style: "https://tiles.openfreemap.org/styles/positron",
        center: [77.22, 28.61],
        zoom: 11,
        scrollZoom: false,
        attributionControl: { compact: true },
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    map.on("load", () => setMapReady(true));
    map.on("error", () => {
      // Keep interactive controls functional even if tile CDN lags
    });
    mapRef.current = map;

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !snapshot || !mapReady) return;

    const { lat, lon } = snapshot.location;
    map.flyTo({ center: [lon, lat], zoom: 11.2, essential: true });
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];
    setSelectedStation(null);

    const ringData = buildRadiusRingGeoJson(lon, lat, 5);
    const matched = !snapshot.provenance.isGriddedFallback
      ? snapshot.cityStations.find((s) => s.name === snapshot.provenance.stationName) ?? snapshot.cityStations[0]
      : undefined;
    const lineData = {
      type: "FeatureCollection" as const,
      features: matched
        ? [
            {
              type: "Feature" as const,
              properties: {},
              geometry: { type: "LineString" as const, coordinates: [[lon, lat], [matched.lon, matched.lat]] },
            },
          ]
        : [],
    };

    const ringSrc = map.getSource("pin-ring") as GeoJSONSource | undefined;
    if (ringSrc) {
      ringSrc.setData(ringData);
    } else {
      map.addSource("pin-ring", { type: "geojson", data: ringData });
      map.addLayer({
        id: "pin-ring-line",
        type: "line",
        source: "pin-ring",
        paint: { "line-color": "#1D4ED8", "line-width": 1.5, "line-dasharray": [3, 3] },
      });
    }

    const connSrc = map.getSource("station-link") as GeoJSONSource | undefined;
    if (connSrc) {
      connSrc.setData(lineData);
    } else {
      map.addSource("station-link", { type: "geojson", data: lineData });
      map.addLayer({
        id: "station-link-line",
        type: "line",
        source: "station-link",
        paint: { "line-color": "#0F172A", "line-width": 2, "line-dasharray": [2, 2] },
      });
    }

    const pinEl = document.createElement("button");
    pinEl.type = "button";
    pinEl.setAttribute("aria-label", `Home PIN ${snapshot.pincode}`);
    pinEl.className = "h-4 w-4 rounded-full border-2 border-white bg-[#1D4ED8] shadow";
    markersRef.current.push(new Marker({ element: pinEl }).setLngLat([lon, lat]).addTo(map));

    for (const st of snapshot.cityStations.slice(0, 18)) {
      const styleMeta = CPCB_CATEGORY_STYLES.find((c) => c.key === getCpcbCategory(st.aqiReported ?? 150)) ?? CPCB_CATEGORY_STYLES[2];
      const stEl = document.createElement("button");
      stEl.type = "button";
      stEl.setAttribute("aria-label", `${st.name} AQI ${st.aqiReported ?? "NA"}`);
      stEl.style.backgroundColor = styleMeta.accentHex;
      stEl.className = "flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-white px-1 text-[10px] font-bold text-white";
      stEl.textContent = st.aqiReported !== null ? String(Math.round(st.aqiReported)) : "•";
      stEl.addEventListener("click", () => setSelectedStation(st));
      markersRef.current.push(new Marker({ element: stEl }).setLngLat([st.lon, st.lat]).addTo(map));
    }
  }, [snapshot, mapReady]);

  if (!snapshot) return null;

  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF] p-4" aria-label="Neighborhood station map">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-[#0F172A]">Neighborhood Air Map (5 km Ring)</h2>
        <span className="rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-0.5 text-[11px] font-semibold text-[#334155]">
          {snapshot.provenance.isGriddedFallback
            ? `Live satellite/gridded model for PIN ${snapshot.pincode}`
            : `Matched: ${snapshot.provenance.stationName}`}
        </span>
      </div>

      {webglUnavailable ? (
        <div className="flex h-[260px] flex-col justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 lg:h-[320px]">
          <div>
            <p className="text-xs font-bold text-[#0F172A]">
              Map coordinates: {snapshot.location.lat.toFixed(4)}°N, {snapshot.location.lon.toFixed(4)}°E
            </p>
            <p className="mt-1 text-xs text-[#475569]">
              {snapshot.provenance.isGriddedFallback
                ? `Live satellite/gridded model active for PIN ${snapshot.pincode}.`
                : `Nearest WAQI station: ${snapshot.provenance.stationName} (${snapshot.provenance.stationDistanceKm} km).`}
            </p>
          </div>
          <p className="text-[11px] text-[#475569]">WebGL canvas unavailable in this browser; telemetry remains live.</p>
        </div>
      ) : (
        <div className="relative h-[260px] w-full overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F1F5F9] lg:h-[320px]">
          <div ref={containerRef} className="h-full w-full" />
          <div className="absolute top-2.5 right-2.5 z-10 flex flex-col gap-1">
            <button
              type="button"
              aria-label="Zoom in map"
              onClick={() => mapRef.current?.zoomIn()}
              className="grid h-8 w-8 place-items-center rounded-lg border border-[#CBD5E1] bg-[#FFFFFF] text-[#0F172A] hover:bg-[#F1F5F9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Zoom out map"
              onClick={() => mapRef.current?.zoomOut()}
              className="grid h-8 w-8 place-items-center rounded-lg border border-[#CBD5E1] bg-[#FFFFFF] text-[#0F172A] hover:bg-[#F1F5F9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
            >
              <Minus className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Re-center map on PIN"
              onClick={() => mapRef.current?.flyTo({ center: [snapshot.location.lon, snapshot.location.lat], zoom: 11.2 })}
              className="grid h-8 w-8 place-items-center rounded-lg border border-[#CBD5E1] bg-[#FFFFFF] text-[#0F172A] hover:bg-[#F1F5F9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
            >
              <LocateFixed className="h-4 w-4" />
            </button>
          </div>

          {selectedStation && (
            <div className="absolute bottom-2.5 left-2.5 right-12 z-10 rounded-xl border border-[#CBD5E1] bg-[#FFFFFF] px-3 py-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-bold text-[#0F172A]">{selectedStation.name}</span>
                <button
                  type="button"
                  onClick={() => setSelectedStation(null)}
                  aria-label="Close station details"
                  className="font-bold text-[#475569] hover:text-[#0F172A]"
                >
                  ×
                </button>
              </div>
              <p className="text-[11px] text-[#475569] tabular-nums">
                Reported AQI: {selectedStation.aqiReported ?? "N/A"} · {selectedStation.distanceKm.toFixed(1)} km from PIN
              </p>
            </div>
          )}
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] font-medium text-[#475569]">
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#1D4ED8]" /> PIN Center</span>
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#15803D]" /> Good</span>
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#A16207]" /> Mod</span>
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#C2410C]" /> Poor</span>
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#B91C1C]" /> Severe+</span>
      </div>
    </section>
  );
}
