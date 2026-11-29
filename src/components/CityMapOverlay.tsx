"use client";

import { LocateFixed, Minus, Plus } from "lucide-react";
import type { AirQualitySnapshot, CityStationPoint } from "@/lib/schemas";

interface CityMapControlsProps {
  snapshot: AirQualitySnapshot;
  selectedStation: CityStationPoint | null;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onRecenter: () => void;
  onCloseStation: () => void;
}

/** Zoom controls, recenter button, selected-station popup, and CPCB color legend for the map. */
export function CityMapControls({
  selectedStation,
  onZoomIn,
  onZoomOut,
  onRecenter,
  onCloseStation,
}: Omit<CityMapControlsProps, "snapshot">) {
  const btnCls =
    "grid h-8 w-8 place-items-center rounded-lg border border-[#CBD5E1] bg-[#FFFFFF] text-[#0F172A] hover:bg-[#F1F5F9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]";

  return (
    <>
      <div className="absolute top-2.5 right-2.5 z-10 flex flex-col gap-1">
        <button type="button" aria-label="Zoom in map" onClick={onZoomIn} className={btnCls}>
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" aria-label="Zoom out map" onClick={onZoomOut} className={btnCls}>
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" aria-label="Re-center map on PIN" onClick={onRecenter} className={btnCls}>
          <LocateFixed className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {selectedStation && (
        <div className="absolute bottom-2.5 left-2.5 right-12 z-10 rounded-xl border border-[#CBD5E1] bg-[#FFFFFF] px-3 py-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-bold text-[#0F172A]">{selectedStation.name}</span>
            <button
              type="button"
              onClick={onCloseStation}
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
    </>
  );
}

/** Graceful coordinate & provenance fallback card when WebGL is disabled in the browser. */
export function CityMapWebGlFallback({ snapshot }: { snapshot: AirQualitySnapshot }) {
  return (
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
  );
}

/** Compact CPCB station-severity dot legend rendered beneath the map canvas. */
export function CityMapLegend() {
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] font-medium text-[#475569]">
      <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#1D4ED8]" /> PIN Center</span>
      <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#15803D]" /> Good</span>
      <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#A16207]" /> Mod</span>
      <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#C2410C]" /> Poor</span>
      <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#B91C1C]" /> Severe+</span>
    </div>
  );
}
