"use client";

import { CPCB_CATEGORY_STYLES } from "@/config/cpcb-breakpoints";
import { getCpcbCategory } from "@/lib/cpcb-math";
import type { PollutantReading } from "@/lib/schemas";

const SAFE_LIMIT_BAR_MAX_PCT = 96;
const BAR_SCALE_MULTIPLIER = 2.5;
const BAR_HEADROOM_MULTIPLIER = 1.15;
const PERCENT_SCALE = 100;

interface PollutantBreakdownCardProps {
  pollutants: readonly PollutantReading[];
}

/** Horizontal bullet bars comparing all 6 criteria pollutants against CPCB 24h safe limits. */
export default function PollutantBreakdownCard({ pollutants }: PollutantBreakdownCardProps) {
  return (
    <div className="rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF] p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-[#0F172A]">6-Pollutant Breakdown vs CPCB Safe Limits</h2>
        <span className="text-[11px] font-medium text-[#475569]">Tick = CPCB safe limit</span>
      </div>
      <div className="space-y-3">
        {pollutants.map((p) => {
          const pStyle =
            CPCB_CATEGORY_STYLES.find((c) => c.key === getCpcbCategory(p.subIndex)) ?? CPCB_CATEGORY_STYLES[2];
          const maxScale = Math.max(p.safeLimit * BAR_SCALE_MULTIPLIER, p.concentration * BAR_HEADROOM_MULTIPLIER);
          const fillPct = Math.min(PERCENT_SCALE, Math.round((p.concentration / maxScale) * PERCENT_SCALE));
          const limitPct = Math.min(SAFE_LIMIT_BAR_MAX_PCT, Math.round((p.safeLimit / maxScale) * PERCENT_SCALE));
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
  );
}
