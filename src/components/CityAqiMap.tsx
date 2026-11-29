"use client";

import { useEffect, useRef, useState } from "react";
import { Map as MapLibreMap, Marker, setWorkerUrl } from "maplibre-gl";
import { CityMapControls, CityMapLegend, CityMapWebGlFallback } from "@/components/CityMapOverlay";
import { CPCB_CATEGORY_STYLES } from "@/config/cpcb-breakpoints";
import { getCpcbCategory } from "@/lib/cpcb-math";
import {
  buildRadiusRingGeoJson,
  buildStationConnectorGeoJson,
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  findMatchedStation,
  hasWebGlSupport,
  MAX_VISIBLE_STATIONS,
  NEIGHBORHOOD_RING_KM,
  OPENFREEMAP_POSITRON_STYLE,
  PIN_FOCUS_ZOOM,
  upsertGeoJsonLineLayer,
} from "@/lib/map-layers";
import type { AirQualitySnapshot, CityStationPoint } from "@/lib/schemas";

interface CityAqiMapProps {
  snapshot: AirQualitySnapshot | null;
}

const FALLBACK_STATION_AQI = 150;

/**
 * Interactive client-only MapLibre GL JS neighborhood map using OpenFreeMap `Positron`
 * vector tiles, a 5 km PIN radius ring, station markers, and a WebGL-disabled fallback card.
 */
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
        style: OPENFREEMAP_POSITRON_STYLE,
        center: DEFAULT_MAP_CENTER,
        zoom: DEFAULT_MAP_ZOOM,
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
    map.flyTo({ center: [lon, lat], zoom: PIN_FOCUS_ZOOM, essential: true });
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];
    setSelectedStation(null);

    const ringData = buildRadiusRingGeoJson(lon, lat, NEIGHBORHOOD_RING_KM);
    const lineData = buildStationConnectorGeoJson(lon, lat, findMatchedStation(snapshot));
    upsertGeoJsonLineLayer(map, "pin-ring", "pin-ring-line", ringData, {
      "line-color": "#1D4ED8",
      "line-width": 1.5,
      "line-dasharray": [3, 3],
    });
    upsertGeoJsonLineLayer(map, "station-link", "station-link-line", lineData, {
      "line-color": "#0F172A",
      "line-width": 2,
      "line-dasharray": [2, 2],
    });

    const pinEl = document.createElement("button");
    pinEl.type = "button";
    pinEl.setAttribute("aria-label", `Home PIN ${snapshot.pincode}`);
    pinEl.className = "h-4 w-4 rounded-full border-2 border-white bg-[#1D4ED8] shadow";
    markersRef.current.push(new Marker({ element: pinEl }).setLngLat([lon, lat]).addTo(map));

    for (const st of snapshot.cityStations.slice(0, MAX_VISIBLE_STATIONS)) {
      const styleMeta =
        CPCB_CATEGORY_STYLES.find((c) => c.key === getCpcbCategory(st.aqiReported ?? FALLBACK_STATION_AQI)) ??
        CPCB_CATEGORY_STYLES[2];
      const stEl = document.createElement("button");
      stEl.type = "button";
      stEl.setAttribute("aria-label", `${st.name} AQI ${st.aqiReported ?? "NA"}`);
      stEl.style.backgroundColor = styleMeta.accentHex;
      stEl.className =
        "flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-white px-1 text-[10px] font-bold text-white";
      stEl.textContent = st.aqiReported !== null ? String(Math.round(st.aqiReported)) : "•";
      stEl.addEventListener("click", () => setSelectedStation(st));
      markersRef.current.push(new Marker({ element: stEl }).setLngLat([st.lon, st.lat]).addTo(map));
    }
  }, [snapshot, mapReady]);

  if (!snapshot) return null;

  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF] p-4" aria-label="Neighborhood station map">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-[#0F172A]">Neighborhood Air Map ({NEIGHBORHOOD_RING_KM} km Ring)</h2>
        <span className="rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-0.5 text-[11px] font-semibold text-[#334155]">
          {snapshot.provenance.isGriddedFallback
            ? `Live satellite/gridded model for PIN ${snapshot.pincode}`
            : `Matched: ${snapshot.provenance.stationName}`}
        </span>
      </div>

      {webglUnavailable ? (
        <CityMapWebGlFallback snapshot={snapshot} />
      ) : (
        <div className="relative h-[260px] w-full overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F1F5F9] lg:h-[320px]">
          <div ref={containerRef} className="h-full w-full" />
          <CityMapControls
            selectedStation={selectedStation}
            onZoomIn={() => mapRef.current?.zoomIn()}
            onZoomOut={() => mapRef.current?.zoomOut()}
            onRecenter={() =>
              mapRef.current?.flyTo({ center: [snapshot.location.lon, snapshot.location.lat], zoom: PIN_FOCUS_ZOOM })
            }
            onCloseStation={() => setSelectedStation(null)}
          />
        </div>
      )}

      <CityMapLegend />
    </section>
  );
}
