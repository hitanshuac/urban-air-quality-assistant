"use client";

import type { UserProfile } from "@/lib/schemas";

const MAX_COMMUTE_KM = 200;

interface ProfileFormGridProps {
  profile: UserProfile;
  workPin: string;
  onChangeProfile: (next: UserProfile) => void;
}

function ToggleRow({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
      <span className="text-xs font-semibold text-[#0F172A]">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={onToggle}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
          checked ? "border-[#1D4ED8] bg-[#1D4ED8]" : "border-[#94A3B8] bg-[#CBD5E1]"
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-[#FFFFFF] transition-transform ${
            checked ? "translate-x-4" : "translate-x-0.5"
          }`}
        />
      </button>
    </div>
  );
}

/** Editable household, commute, work-PIN, and respiratory sensitivity controls. */
export default function ProfileFormGrid({
  profile,
  workPin,
  onChangeProfile,
}: ProfileFormGridProps) {
  return (
    <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[#E2E8F0] pt-4 sm:grid-cols-2">
      <label className="block space-y-1 text-xs font-semibold text-[#334155]">
        Commute Mode
        <select
          value={profile.commuteMode}
          onChange={(e) =>
            onChangeProfile({
              ...profile,
              id: "custom-household",
              label: "Custom Household",
              commuteMode: e.target.value as UserProfile["commuteMode"],
            })
          }
          className="w-full rounded-lg border border-[#CBD5E1] bg-[#FFFFFF] px-2.5 py-2 text-xs font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
        >
          <option value="solo_car">Solo Car (170g CO2/km)</option>
          <option value="two_wheeler">Two-Wheeler (45g CO2/km)</option>
          <option value="metro_bus">Metro / Bus (30g CO2/km)</option>
          <option value="walk_cycle_wfh">Walk / Cycle / WFH</option>
        </select>
      </label>

      <label className="block space-y-1 text-xs font-semibold text-[#334155]">
        Work / School PIN (Optional Compare)
        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={workPin}
          onChange={(e) => {
            const v = e.target.value.replace(/[^0-9]/g, "");
            onChangeProfile({ ...profile, workPincode: v || null });
          }}
          placeholder="e.g. 110020"
          className="w-full rounded-lg border border-[#CBD5E1] bg-[#FFFFFF] px-2.5 py-2 text-xs font-medium text-[#0F172A] tabular-nums focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
        />
      </label>

      <label className="block space-y-1 text-xs font-semibold text-[#334155]">
        Daily Round-Trip Commute (km)
        <input
          type="number"
          min={0}
          max={MAX_COMMUTE_KM}
          value={profile.commuteDistanceKmPerDay}
          onChange={(e) =>
            onChangeProfile({
              ...profile,
              commuteDistanceKmPerDay: Math.min(MAX_COMMUTE_KM, Math.max(0, Number(e.target.value) || 0)),
            })
          }
          className="w-full rounded-lg border border-[#CBD5E1] bg-[#FFFFFF] px-2.5 py-2 text-xs font-medium text-[#0F172A] tabular-nums focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
        />
      </label>

      <label className="block space-y-1 text-xs font-semibold text-[#334155]">
        Outdoor Activity
        <select
          value={profile.outdoorActivity}
          onChange={(e) =>
            onChangeProfile({
              ...profile,
              outdoorActivity: e.target.value as UserProfile["outdoorActivity"],
            })
          }
          className="w-full rounded-lg border border-[#CBD5E1] bg-[#FFFFFF] px-2.5 py-2 text-xs font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
        >
          <option value="none">Mostly Indoors</option>
          <option value="morning_jog">Morning Jog / Run</option>
          <option value="evening_walk">Evening Walk</option>
          <option value="kids_evening_play">Kids Evening Play</option>
          <option value="outdoor_work">Outdoor Work / Errands</option>
        </select>
      </label>

      <ToggleRow
        label="Asthma / Respiratory Care"
        checked={profile.hasAsthmaOrRespiratory}
        onToggle={() => onChangeProfile({ ...profile, hasAsthmaOrRespiratory: !profile.hasAsthmaOrRespiratory })}
      />
      <ToggleRow
        label="Young Children at Home"
        checked={profile.hasYoungChildren}
        onToggle={() => onChangeProfile({ ...profile, hasYoungChildren: !profile.hasYoungChildren })}
      />
      <ToggleRow
        label="Seniors (60+) at Home"
        checked={profile.hasSeniors}
        onToggle={() => onChangeProfile({ ...profile, hasSeniors: !profile.hasSeniors })}
      />
      <ToggleRow
        label="Owns HEPA Air Purifier"
        checked={profile.hasAirPurifier}
        onToggle={() => onChangeProfile({ ...profile, hasAirPurifier: !profile.hasAirPurifier })}
      />
    </div>
  );
}
