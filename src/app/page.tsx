"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import ActionHubTabs from "@/components/ActionHubTabs";
import ProfileDrawer from "@/components/ProfileDrawer";
import SmogForecastChart from "@/components/SmogForecastChart";
import TelemetryPanel from "@/components/TelemetryPanel";
import TopSearchBar from "@/components/TopSearchBar";
import { getDefaultPersona } from "@/config/personas";
import type { AdvisoryResponse, AirQualitySnapshot, UserProfile } from "@/lib/schemas";

const CityAqiMap = dynamic(() => import("@/components/CityAqiMap"), {
  ssr: false,
  loading: () => (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading neighborhood air map"
      className="h-[260px] animate-pulse rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 lg:h-[320px]"
    />
  ),
});

/**
 * Progressive-rendering main dashboard orchestrating non-blocking live PIN telemetry,
 * dynamic MapLibre neighborhood map, 24h smog curve, and the 4-tab GenAI Action Hub.
 */
export default function HomePage() {
  const [profile, setProfile] = useState<UserProfile>(() => getDefaultPersona());
  const [activePersonaId, setActivePersonaId] = useState<string | null>(() => getDefaultPersona().id);
  const [snapshot, setSnapshot] = useState<AirQualitySnapshot | null>(null);
  const [advisory, setAdvisory] = useState<AdvisoryResponse | null>(null);
  const [loadingTelemetry, setLoadingTelemetry] = useState(true);
  const [loadingAdvisory, setLoadingAdvisory] = useState(true);
  const [pinError, setPinError] = useState<string | null>(null);

  const aqiAbortRef = useRef<AbortController | null>(null);
  const advAbortRef = useRef<AbortController | null>(null);
  const advSeqRef = useRef(0);

  const fetchAdvisory = useCallback(async (snap: AirQualitySnapshot, targetProfile: UserProfile) => {
    advAbortRef.current?.abort();
    const controller = new AbortController();
    advAbortRef.current = controller;
    const seq = ++advSeqRef.current;
    setLoadingAdvisory(true);
    try {
      const res = await fetch("/api/advisory", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ snapshot: snap, profile: targetProfile }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error("Advisory request failed");
      const data = (await res.json()) as AdvisoryResponse;
      if (seq === advSeqRef.current) setAdvisory(data);
    } catch (err) {
      if ((err as Error).name !== "AbortError" && seq === advSeqRef.current) {
        setAdvisory(null);
      }
    } finally {
      if (seq === advSeqRef.current) setLoadingAdvisory(false);
    }
  }, []);

  const loadPinAndAdvisory = useCallback(
    async (targetPin: string, targetProfile: UserProfile, forceRefresh = false) => {
      aqiAbortRef.current?.abort();
      const controller = new AbortController();
      aqiAbortRef.current = controller;
      setLoadingTelemetry(true);
      setPinError(null);
      setAdvisory(null);
      setLoadingAdvisory(true);

      try {
        const qs = forceRefresh ? `?pincode=${targetPin}&refresh=true` : `?pincode=${targetPin}`;
        const res = await fetch(`/api/air-quality${qs}`, { signal: controller.signal });
        const body = (await res.json()) as AirQualitySnapshot & { error?: string };
        if (!res.ok) throw new Error(body.error ?? `Unable to fetch PIN ${targetPin}`);
        setSnapshot(body);
        setLoadingTelemetry(false);
        void fetchAdvisory(body, targetProfile);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setPinError(err instanceof Error ? err.message : "Failed to load air quality data.");
        setLoadingTelemetry(false);
        setLoadingAdvisory(false);
      }
    },
    [fetchAdvisory],
  );

  useEffect(() => {
    const initial = getDefaultPersona();
    void loadPinAndAdvisory(initial.pincode, initial);
    return () => {
      aqiAbortRef.current?.abort();
      advAbortRef.current?.abort();
    };
  }, [loadPinAndAdvisory]);

  const handleSelectPin = (pin: string, forceRefresh = false) => {
    const nextProfile: UserProfile = { ...profile, pincode: pin };
    setProfile(nextProfile);
    if (pin !== profile.pincode) setActivePersonaId(null);
    void loadPinAndAdvisory(pin, nextProfile, forceRefresh);
  };

  const handleSelectPersona = (persona: UserProfile) => {
    setActivePersonaId(persona.id);
    setProfile(persona);
    if (snapshot && snapshot.pincode === persona.pincode) {
      setAdvisory(null);
      void fetchAdvisory(snapshot, persona);
      return;
    }
    void loadPinAndAdvisory(persona.pincode, persona);
  };

  const handleUpdateProfile = (next: UserProfile) => {
    setActivePersonaId(null);
    setProfile(next);
    if (snapshot) {
      void fetchAdvisory(snapshot, next);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <TopSearchBar
        activePin={profile.pincode}
        activePersonaId={activePersonaId}
        snapshot={snapshot}
        loadingTelemetry={loadingTelemetry}
        pinError={pinError}
        onSelectPin={handleSelectPin}
        onSelectPersona={handleSelectPersona}
      />

      <main id="main-content" className="mx-auto max-w-7xl px-4 py-5 sm:px-6">
        <div className="grid grid-cols-12 items-start gap-5">
          <div className="col-span-12 space-y-5 lg:col-span-5">
            <TelemetryPanel
              snapshot={snapshot}
              loading={loadingTelemetry}
              error={pinError}
              onRetry={() => handleSelectPin(profile.pincode, true)}
            />
            <CityAqiMap snapshot={snapshot} />
            <SmogForecastChart snapshot={snapshot} />
          </div>

          <div className="col-span-12 space-y-4 lg:col-span-7">
            <ProfileDrawer profile={profile} homeSnapshot={snapshot} onChangeProfile={handleUpdateProfile} />
            <ActionHubTabs
              snapshot={snapshot}
              profile={profile}
              advisory={advisory}
              loadingAdvisory={loadingAdvisory}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
