"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, SlidersHorizontal } from "lucide-react";
import ProfileFormGrid from "@/components/ProfileFormGrid";
import { IndianPincodeSchema, type AirQualitySnapshot, type UserProfile } from "@/lib/schemas";

interface ProfileDrawerProps {
  profile: UserProfile;
  homeSnapshot: AirQualitySnapshot | null;
  onChangeProfile: (next: UserProfile) => void;
}

const COMMUTE_LABELS: Record<UserProfile["commuteMode"], string> = {
  solo_car: "Solo Car",
  two_wheeler: "Two-Wheeler",
  metro_bus: "Metro / Bus",
  walk_cycle_wfh: "Walk / Cycle / WFH",
};

/**
 * Collapsible household and commute profile summary card with live work-PIN NAQI
 * comparison and instant profile updates without manual save plumbing.
 */
export default function ProfileDrawer({ profile, homeSnapshot, onChangeProfile }: ProfileDrawerProps) {
  const [open, setOpen] = useState(false);
  const [workSnapshot, setWorkSnapshot] = useState<AirQualitySnapshot | null>(null);

  const workPin = profile.workPincode ?? "";
  useEffect(() => {
    const parsed = IndianPincodeSchema.safeParse(workPin);
    if (!parsed.success || parsed.data === profile.pincode) {
      setWorkSnapshot(null);
      return;
    }
    const controller = new AbortController();
    fetch(`/api/air-quality?pincode=${parsed.data}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AirQualitySnapshot | null) => {
        if (data?.naqi) setWorkSnapshot(data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [workPin, profile.pincode]);

  const tags = [
    `PIN ${profile.pincode}`,
    `${COMMUTE_LABELS[profile.commuteMode]} (${profile.commuteDistanceKmPerDay} km/d)`,
    profile.hasAsthmaOrRespiratory ? "Asthma Care" : null,
    profile.hasYoungChildren ? "Kids" : null,
    profile.hasSeniors ? "Seniors" : null,
    profile.hasAirPurifier ? "HEPA Purifier" : "No Purifier",
  ].filter(Boolean);

  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF] p-4" aria-label="Household profile">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
            <h2 className="text-sm font-bold text-[#0F172A]">{profile.label}</h2>
          </div>
          <p className="mt-1 text-xs font-medium text-[#475569] tabular-nums">{tags.join(" · ")}</p>
          {workSnapshot && homeSnapshot && (
            <p className="mt-1 text-xs font-semibold text-[#1E40AF] tabular-nums" aria-live="polite">
              Commute Compare — Work PIN {workSnapshot.pincode}: NAQI {workSnapshot.naqi.value} ({workSnapshot.naqi.category}) vs Home {homeSnapshot.naqi.value}
            </p>
          )}
        </div>

        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-[#F1F5F9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
        >
          Customize Household
          {open ? <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
        </button>
      </div>

      {open && (
        <ProfileFormGrid
          profile={profile}
          workPin={workPin}
          onChangeProfile={onChangeProfile}
        />
      )}
    </section>
  );
}
