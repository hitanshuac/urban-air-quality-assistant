"use client";

import { AlertTriangle, Cigarette, Clock, Droplets, Thermometer, Wind } from "lucide-react";
import { CPCB_CATEGORY_STYLES, CPCB_POLLUTANT_CONFIG } from "@/config/cpcb-breakpoints";
import { getCpcbCategory } from "@/lib/cpcb-math";
import type { AirQualitySnapshot, CpcbCategory } from "@/lib/schemas";

interface TelemetryPanelProps {
  snapshot: AirQualitySnapshot | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

function getStyleForCategory(category: CpcbCategory) {
  return CPCB_CATEGORY_STYLES.find((c) => c.key === category) ?? CPCB_CATEGORY_STYLES[2];
}

export default function TelemetryPanel({ snapshot, loading, error, onRetry }: TelemetryPanelProps) {
  if (loading && !snapshot) {
    return (
      <section aria-busy="true" aria-label="Loading live telemetry" className="space-y-4">
        <div className="h-64 animate-pulse rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF] p-5" />
        <div className="h-56 animate-pulse rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF] p-5" />
      </section>
    );
  }

  if (error && !snapshot) {
    return (
      <section className="rounded-2xl border border-[#FECACA] bg-[#FFFFFF] p-6 text-center">
        <p className="text-sm font-bold text-[#991B1B]">Unable to load live air quality telemetry</p>
        <p className="mt-1 text-xs text-[#475569]">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 rounded-full bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#1E40AF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
        >
          Try again
        </button>
      </section>
    );
  }

  if (!snapshot) return null;

  const heroStyle = getStyleForCategory(snapshot.naqi.category);
  const dominantLabel = CPCB_POLLUTANT_CONFIG[snapshot.naqi.dominantPollutant].label;
  const win = snapshot.bestVentilationWindow;
  const inversionColor =
    snapshot.naqi.inversionRisk === "HIGH"
      ? "border-[#FCA5A5] bg-[#FEE2E2] text-[#7F1D1D]"
      : snapshot.naqi.inversionRisk === "MODERATE"
        ? "border-[#FDE047] bg-[#FEF9C3] text-[#713F12]"
        : "border-[#86EFAC] bg-[#DCFCE7] text-[#14532D]";

  return (
    <section className="space-y-4" aria-label="Measured air quality telemetry">
      <div className="rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#475569]">
              PIN {snapshot.pincode} · {snapshot.location.district ?? snapshot.location.state}
            </p>
            <h1 className="mt-0.5 truncate text-xl font-bold text-[#0F172A]">
              {snapshot.location.locality}, {snapshot.location.state}
            </h1>
            <p className="mt-0.5 text-xs font-medium text-[#475569] tabular-nums">
              {snapshot.provenance.stationName}
              {snapshot.provenance.stationDistanceKm !== null
                ? ` (${snapshot.provenance.stationDistanceKm.toFixed(1)} km away)`
                : ""}
              {" · "}
              {snapshot.provenance.observedAtIst}
            </p>
          </div>

          <span
            className="inline-flex shrink-0 items-center rounded-full border px-3 py-1 text-xs font-bold"
            style={{ color: heroStyle.textHex, backgroundColor: heroStyle.bgHex, borderColor: heroStyle.borderHex }}
          >
            {snapshot.naqi.category}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="col-span-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 sm:col-span-1">
            <span className="text-xs font-semibold text-[#475569]">Indian CPCB NAQI</span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-4xl font-extrabold tracking-tight text-[#0F172A] tabular-nums">
                {snapshot.naqi.value}
              </span>
              <span className="text-xs font-medium text-[#475569]">/ 500</span>
            </div>
            <p className="mt-1 text-xs font-semibold text-[#334155]">Dominant: {dominantLabel}</p>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#475569]">
              <Cigarette className="h-3.5 w-3.5 text-[#334155]" aria-hidden="true" />
              Cigarette Eq.
            </span>
            <div className="mt-1 text-2xl font-bold text-[#0F172A] tabular-nums">
              {snapshot.naqi.cigaretteEquivalentPerDay.toFixed(1)}
            </div>
            <p className="mt-1 text-[11px] font-medium text-[#475569]">cig / day (PM2.5 ÷ 22)</p>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#475569]">
              <AlertTriangle className="h-3.5 w-3.5 text-[#334155]" aria-hidden="true" />
              Inversion Risk
            </span>
            <div className="mt-1.5">
              <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-bold ${inversionColor}`}>
                {snapshot.naqi.inversionRisk}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-medium text-[#475569] tabular-nums">
              <span className="inline-flex items-center gap-0.5">
                <Thermometer className="h-3 w-3" aria-hidden="true" />
                {snapshot.weather.temperatureC.toFixed(0)}°C
              </span>
              <span className="inline-flex items-center gap-0.5">
                <Droplets className="h-3 w-3" aria-hidden="true" />
                {snapshot.weather.humidityPct.toFixed(0)}%
              </span>
              <span className="inline-flex items-center gap-0.5">
                <Wind className="h-3 w-3" aria-hidden="true" />
                {snapshot.weather.windSpeedKmh.toFixed(1)} km/h
              </span>
            </div>
          </div>
        </div>

        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 shrink-0 text-[#065F46]" aria-hidden="true" />
            <div>
              <p className="text-xs font-bold text-[#065F46]">
                Best 2-Hr Ventilation Window: <span className="tabular-nums">{win.startHour}–{win.endHour} IST</span>
              </p>
              <p className="text-[11px] font-medium text-[#065F46] tabular-nums">
                Avg PM2.5 {win.avgPm25} µg/m³ ({win.reductionVsPeakPct}% lower than today&apos;s {win.peakPm25} µg/m³ peak)
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF] p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#0F172A]">6-Pollutant Breakdown vs CPCB Safe Limits</h2>
          <span className="text-[11px] font-medium text-[#475569]">Tick = CPCB safe limit</span>
        </div>
        <div className="space-y-3">
          {snapshot.pollutants.map((p) => {
            const pStyle = getStyleForCategory(getCpcbCategory(p.subIndex));
            const maxScale = Math.max(p.safeLimit * 2.5, p.concentration * 1.15);
            const fillPct = Math.min(100, Math.round((p.concentration / maxScale) * 100));
            const limitPct = Math.min(96, Math.round((p.safeLimit / maxScale) * 100));
            const unitLabel = p.unit === "ug/m3" ? "µg/m³" : "mg/m³";
            return (
              <div key={p.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#0F172A]">
                    {p.label}
                    {p.exceedsLimit && (
                      <span className="ml-1.5 rounded border border-[#FCA5A5] bg-[#FEE2E2] px-1.5 py-0.5 text-[10px] font-bold text-[#7F1D1D]">
                        Above Limit
                      </span>
                    )}
                  </span>
                  <span className="font-semibold text-[#334155] tabular-nums">
                    {p.concentration} {unitLabel} · AQI {p.subIndex}
                  </span>
                </div>
                <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${fillPct}%`, backgroundColor: pStyle.accentHex }}
                  />
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-[#0F172A]"
                    style={{ left: `${limitPct}%` }}
                    title={`CPCB Safe Limit: ${p.safeLimit} ${unitLabel}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

