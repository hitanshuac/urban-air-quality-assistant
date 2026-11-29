"use client";

import { Info, ShieldAlert, Sun, Sunrise, Sunset } from "lucide-react";
import type { AdvisoryResponse } from "@/lib/schemas";

interface RoutineTabProps {
  advisory: AdvisoryResponse | null;
  loading: boolean;
}

const RISK_STYLES = {
  low: "border-[#86EFAC] bg-[#DCFCE7] text-[#14532D]",
  moderate: "border-[#FDE047] bg-[#FEF9C3] text-[#713F12]",
  high: "border-[#FDBA74] bg-[#FFEDD5] text-[#7C2D12]",
  critical: "border-[#FCA5A5] bg-[#FEE2E2] text-[#7F1D1D]",
} as const;

const PERIOD_META = {
  morning: { label: "Morning", Icon: Sunrise },
  afternoon: { label: "Afternoon", Icon: Sun },
  evening: { label: "Evening", Icon: Sunset },
} as const;

/** Morning, Afternoon, and Evening exposure cards personalized to household setup. */
export default function RoutineTab({ advisory, loading }: RoutineTabProps) {
  if (loading && !advisory) {
    return (
      <div aria-busy="true" aria-label="Loading tailored routine" className="space-y-3">
        <div className="h-12 animate-pulse rounded-xl bg-[#F1F5F9]" />
        <div className="h-28 animate-pulse rounded-xl bg-[#F1F5F9]" />
        <div className="h-28 animate-pulse rounded-xl bg-[#F1F5F9]" />
        <div className="h-28 animate-pulse rounded-xl bg-[#F1F5F9]" />
      </div>
    );
  }

  if (!advisory) {
    return (
      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center text-xs text-[#475569]">
        Select a PIN or persona to generate your daily exposure routine.
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {advisory.meta.mode === "deterministic_fallback" && (
        <div className="flex items-center gap-2 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2 text-xs font-medium text-[#1E40AF]">
          <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Showing verified CPCB &amp; household guidance while live AI narrator is temporarily busy.</span>
        </div>
      )}

      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
        <p className="text-sm font-bold text-[#0F172A]">{advisory.headline}</p>
      </div>

      <div className="space-y-3">
        {advisory.routine.map((slot) => {
          const { label, Icon } = PERIOD_META[slot.period];
          return (
            <article key={slot.period} className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                  <h3 className="text-sm font-bold text-[#0F172A]">{label}</h3>
                  <span className="text-xs font-medium text-[#475569] tabular-nums">({slot.windowLabel})</span>
                </div>
                <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${RISK_STYLES[slot.riskLevel]}`}>
                  {slot.riskLevel} risk
                </span>
              </div>

              <p className="mt-2 text-sm leading-relaxed text-[#0F172A]">{slot.action}</p>

              <div className="mt-3 flex items-start gap-1.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2 text-xs font-semibold text-[#1E40AF]">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Direct Impact: {slot.directImpact}</span>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

