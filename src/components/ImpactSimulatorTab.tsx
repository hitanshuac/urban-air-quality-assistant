"use client";

import { useState } from "react";
import { Leaf, Sparkles } from "lucide-react";
import { computeChoiceImpact } from "@/lib/cpcb-math";
import type { AdvisoryResponse, AirQualitySnapshot, ChoiceSimulatorInput, UserProfile } from "@/lib/schemas";

interface ImpactSimulatorTabProps {
  snapshot: AirQualitySnapshot | null;
  profile: UserProfile;
  advisory: AdvisoryResponse | null;
}

const SWITCH_ITEMS: Array<{ key: keyof ChoiceSimulatorInput; label: string; sub: string }> = [
  { key: "switchToMetroOrBus", label: "Shift Commute to Metro / Bus", sub: "ARAI factor: 30 g CO2/km vs 170 g car" },
  { key: "wearN95Mask", label: "Wear Fitted N95 Outdoors", sub: "Cuts inhaled outdoor PM2.5 during peak travel" },
  { key: "shiftOutdoorToVentilationWindow", label: "Shift Airing/Exercise to Best 2h Window", sub: "Uses lowest daily PM2.5 hours" },
  { key: "runHepaPurifier", label: "Run Sealed-Room HEPA Purifier", sub: "Applies when HEPA unit is operated indoors" },
];

/** Interactive personal exposure & weekly avoided CO2 simulator backed by ARAI/IPCC math. */
export default function ImpactSimulatorTab({ snapshot, profile, advisory }: ImpactSimulatorTabProps) {
  const [toggles, setToggles] = useState<ChoiceSimulatorInput>({
    switchToMetroOrBus: profile.commuteMode === "solo_car" || profile.commuteMode === "two_wheeler",
    wearN95Mask: true,
    runHepaPurifier: profile.hasAirPurifier,
    shiftOutdoorToVentilationWindow: true,
  });
  const [syncedId, setSyncedId] = useState(profile.id);

  if (syncedId !== profile.id) {
    setSyncedId(profile.id);
    setToggles({
      switchToMetroOrBus: profile.commuteMode === "solo_car" || profile.commuteMode === "two_wheeler",
      wearN95Mask: true,
      runHepaPurifier: profile.hasAirPurifier,
      shiftOutdoorToVentilationWindow: true,
    });
  }

  if (!snapshot) return null;

  const impact = computeChoiceImpact(snapshot, profile, toggles);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-4 py-2.5 text-xs font-semibold text-[#334155]">
        <span>{impact.disclaimer}</span>
        <span className="shrink-0 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-bold text-[#1E40AF]">
          Estimated
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3.5">
          <span className="text-xs font-semibold text-[#065F46]">Estimated Exposure Drop</span>
          <div className="mt-1 text-2xl font-extrabold text-[#065F46] tabular-nums">
            -{impact.exposureReductionPct}%
          </div>
          <p className="mt-0.5 text-[11px] font-medium text-[#065F46] tabular-nums">
            {impact.mitigatedDailyExposurePm25} vs {impact.baselineDailyExposurePm25} µg/m³
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-3.5">
          <span className="text-xs font-semibold text-[#475569]">Estimated Avoided CO2</span>
          <div className="mt-1 text-2xl font-extrabold text-[#0F172A] tabular-nums">
            {impact.avoidedCo2KgPerWeek} kg
          </div>
          <p className="mt-0.5 text-[11px] font-medium text-[#475569]">per week ({profile.commuteDaysPerWeek} days)</p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-3.5">
          <span className="text-xs font-semibold text-[#475569]">Avoided Tailpipe PM2.5</span>
          <div className="mt-1 text-2xl font-extrabold text-[#0F172A] tabular-nums">
            {impact.avoidedTailpipePm25GramsPerWeek} g
          </div>
          <p className="mt-0.5 text-[11px] font-medium text-[#475569]">direct urban emission/wk</p>
        </div>
      </div>

      <div className="space-y-2">
        {SWITCH_ITEMS.map((item) => {
          const active = toggles[item.key];
          return (
            <div key={item.key} className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-4 py-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#0F172A]">{item.label}</p>
                <p className="text-[11px] text-[#475569]">{item.sub}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={active}
                aria-label={item.label}
                onClick={() => setToggles((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                  active ? "border-[#1D4ED8] bg-[#1D4ED8]" : "border-[#94A3B8] bg-[#CBD5E1]"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-[#FFFFFF] transition-transform ${
                    active ? "translate-x-5" : "translate-x-1"
                  }`}
                />
              </button>
            </div>
          );
        })}
      </div>

      {advisory && (
        <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3.5 text-xs text-[#065F46]">
          <div className="flex items-center gap-1.5 font-bold">
            <Leaf className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Community Ripple &amp; Sustainable Swap</span>
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-1 leading-relaxed font-medium">{advisory.communityRippleNote}</p>
        </div>
      )}
    </div>
  );
}

