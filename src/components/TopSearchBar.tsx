"use client";

import { useState, type FormEvent } from "react";
import { MapPin, RefreshCw, Search, ShieldCheck, Wind } from "lucide-react";
import { EVALUATOR_PERSONAS } from "@/config/personas";
import { IndianPincodeSchema, type AirQualitySnapshot, type UserProfile } from "@/lib/schemas";

interface TopSearchBarProps {
  activePin: string;
  activePersonaId: string | null;
  snapshot: AirQualitySnapshot | null;
  loadingTelemetry: boolean;
  pinError: string | null;
  onSelectPin: (pin: string, forceRefresh?: boolean) => void;
  onSelectPersona: (persona: UserProfile) => void;
}

/**
 * Sticky top navigation bar containing the 6-digit Indian PIN search, live provenance
 * badge (`aria-live="polite"`), and 1-click evaluator persona strip.
 */
export default function TopSearchBar({
  activePin,
  activePersonaId,
  snapshot,
  loadingTelemetry,
  pinError,
  onSelectPin,
  onSelectPersona,
}: TopSearchBarProps) {
  const [draftPin, setDraftPin] = useState(activePin);
  const [localError, setLocalError] = useState<string | null>(null);
  const [syncedPin, setSyncedPin] = useState(activePin);

  if (syncedPin !== activePin) {
    setSyncedPin(activePin);
    setDraftPin(activePin);
    setLocalError(null);
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = draftPin.trim();
    const parsed = IndianPincodeSchema.safeParse(cleaned);
    if (!parsed.success) {
      setLocalError("Enter a valid 6-digit Indian PIN (e.g. 110001).");
      return;
    }
    setLocalError(null);
    onSelectPin(parsed.data, false);
  };

  const displayError = localError ?? pinError;
  const prov = snapshot?.provenance;
  const provenanceLabel = prov
    ? prov.primarySource === "WAQI_STATION" && prov.stationDistanceKm !== null
      ? `${prov.stationName} • ${prov.stationDistanceKm.toFixed(1)} km • ${prov.observedAtIst}`
      : `Open-Meteo Gridded • ${prov.observedAtIst}`
    : "Loading live telemetry...";

  return (
    <header className="sticky top-0 z-40 border-b border-[#E2E8F0] bg-[#FFFFFF]">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 md:h-16 md:flex-nowrap md:py-0">
        <div className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#1D4ED8] text-[#FFFFFF]" aria-hidden="true">
            <Wind className="h-5 w-5" />
          </span>
          <div className="whitespace-nowrap">
            <span className="text-base font-bold tracking-tight text-[#0F172A] sm:text-lg">
              AirWatch India
            </span>
            <span className="ml-2 hidden rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-semibold text-[#1E40AF] xl:inline-block">
              CPCB Live
            </span>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="order-3 flex w-full min-w-0 items-center gap-2 md:order-none md:max-w-md md:flex-1"
          noValidate
        >
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#475569]"
              aria-hidden="true"
            />
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={draftPin}
              onChange={(e) => {
                setDraftPin(e.target.value.replace(/[^0-9]/g, ""));
                if (localError) setLocalError(null);
              }}
              placeholder="Enter 6-digit Indian PIN (e.g. 110001)"
              aria-label="Enter 6-digit Indian PIN code"
              className="w-full rounded-full border border-[#CBD5E1] bg-[#F8FAFC] py-2 pr-4 pl-10 text-sm font-medium text-[#0F172A] tabular-nums placeholder:text-[#64748B] focus:border-[#1D4ED8] focus:bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
            />
          </div>
          <button
            type="submit"
            disabled={loadingTelemetry}
            className="shrink-0 whitespace-nowrap rounded-full bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-[#FFFFFF] transition-colors hover:bg-[#1E40AF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-[#94A3B8]"
          >
            {loadingTelemetry ? "Checking..." : "Check PIN"}
          </button>
          <button
            type="button"
            onClick={() => onSelectPin(activePin, true)}
            disabled={loadingTelemetry}
            aria-label="Refresh live air quality telemetry"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#CBD5E1] bg-[#FFFFFF] text-[#334155] hover:bg-[#F1F5F9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loadingTelemetry ? "animate-spin" : ""}`} />
          </button>
        </form>

        <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
          <span
            aria-live="polite"
            className="inline-flex max-w-[210px] items-center gap-1.5 truncate rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#065F46] tabular-nums sm:max-w-[320px]"
            title={provenanceLabel}
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{provenanceLabel}</span>
          </span>
        </div>
      </div>

      {displayError && (
        <div role="alert" className="border-t border-[#FECACA] bg-[#FEF2F2] px-4 py-1.5 text-center text-xs font-semibold text-[#991B1B]">
          {displayError}
        </div>
      )}

      <div className="border-t border-[#E2E8F0] bg-[#F8FAFC]">
        <div className="no-scrollbar mx-auto flex max-w-7xl items-center gap-2 overflow-x-auto px-4 py-2 sm:px-6">
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#475569] whitespace-nowrap">
            <MapPin className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
            Quick Personas:
          </span>
          {EVALUATOR_PERSONAS.map((persona) => {
            const active = activePersonaId === persona.id;
            return (
              <button
                key={persona.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectPersona(persona)}
                className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-1 ${
                  active
                    ? "border-[#1D4ED8] bg-[#1D4ED8] text-[#FFFFFF]"
                    : "border-[#CBD5E1] bg-[#FFFFFF] text-[#0F172A] hover:bg-[#F1F5F9]"
                }`}
              >
                {persona.label} · {persona.pincode}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}

