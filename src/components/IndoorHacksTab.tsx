"use client";

import { CheckCircle2, Home } from "lucide-react";
import type { AdvisoryResponse } from "@/lib/schemas";

interface IndoorHacksTabProps {
  advisory: AdvisoryResponse | null;
  loading: boolean;
}

const COST_LABELS = {
  free: { label: "Zero Cost", cls: "border-[#86EFAC] bg-[#DCFCE7] text-[#14532D]" },
  low_cost: { label: "Low Cost", cls: "border-[#FDE047] bg-[#FEF9C3] text-[#713F12]" },
  uses_existing_hepa: { label: "Uses Your HEPA", cls: "border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF]" },
} as const;

/** Setup-aware indoor mitigation cards with explicit outdoor-model estimation framing. */
export default function IndoorHacksTab({ advisory, loading }: IndoorHacksTabProps) {
  if (loading && !advisory) {
    return (
      <div aria-busy="true" aria-label="Loading indoor air quality hacks" className="space-y-3">
        <div className="h-12 animate-pulse rounded-xl bg-[#F1F5F9]" />
        <div className="h-28 animate-pulse rounded-xl bg-[#F1F5F9]" />
        <div className="h-28 animate-pulse rounded-xl bg-[#F1F5F9]" />
      </div>
    );
  }

  if (!advisory) return null;

  return (
    <div className="space-y-3.5">
      <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-4 py-2.5 text-xs font-semibold text-[#334155]">
        Estimated from live outdoor PM2.5 and your household setup (no live indoor sensor data fabricated).
      </div>

      <div className="space-y-3">
        {advisory.indoorHacks.map((hack) => {
          const badge = COST_LABELS[hack.costTag];
          return (
            <article key={hack.title} className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Home className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                  <h3 className="text-sm font-bold text-[#0F172A]">{hack.title}</h3>
                </div>
                <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badge.cls}`}>
                  {badge.label}
                </span>
              </div>

              <p className="mt-2 text-sm leading-relaxed text-[#334155]">{hack.steps}</p>

              <div className="mt-3 flex items-start gap-1.5 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-xs font-semibold text-[#065F46]">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Estimated Impact: {hack.estimatedImpact}</span>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

