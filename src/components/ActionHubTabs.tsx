"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import GroundedChatTab from "@/components/GroundedChatTab";
import ImpactSimulatorTab from "@/components/ImpactSimulatorTab";
import IndoorHacksTab from "@/components/IndoorHacksTab";
import RoutineTab from "@/components/RoutineTab";
import type { AdvisoryResponse, AirQualitySnapshot, UserProfile } from "@/lib/schemas";

export type ActionTab = "routine" | "indoor" | "simulator" | "chat";

const TABS: ReadonlyArray<{ id: ActionTab; label: string }> = [
  { id: "routine", label: "Routine Planner" },
  { id: "indoor", label: "Indoor Hacks" },
  { id: "simulator", label: "Swaps & Simulator" },
  { id: "chat", label: "Grounded Chat" },
];

interface ActionHubTabsProps {
  snapshot: AirQualitySnapshot | null;
  profile: UserProfile;
  advisory: AdvisoryResponse | null;
  loadingAdvisory: boolean;
}

/**
 * 4-Tab Personalized Action Hub implementing the full WAI-ARIA Tabs pattern
 * (`ArrowLeft`/`ArrowRight`/`Home`/`End` keyboard navigation, roving `tabIndex`, and `aria-live`).
 */
export default function ActionHubTabs({
  snapshot,
  profile,
  advisory,
  loadingAdvisory,
}: ActionHubTabsProps) {
  const [activeTab, setActiveTab] = useState<ActionTab>("routine");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % TABS.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = TABS.length - 1;

    if (nextIndex === null) return;
    event.preventDefault();
    const target = TABS[nextIndex];
    setActiveTab(target.id);
    tabRefs.current[nextIndex]?.focus();
  };

  return (
    <section
      className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF]"
      aria-label="Personalized Action Hub"
    >
      <div
        className="no-scrollbar flex items-center gap-1 overflow-x-auto border-b border-[#E2E8F0] px-4"
        role="tablist"
        aria-label="Personalized Action Hub views"
      >
        {TABS.map((tab, index) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              className={`relative shrink-0 whitespace-nowrap px-3.5 py-3.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                selected ? "text-[#1D4ED8]" : "text-[#475569] hover:text-[#0F172A]"
              }`}
            >
              {tab.label}
              {selected && <span className="absolute right-0 bottom-0 left-0 h-[3px] rounded-t-full bg-[#1D4ED8]" />}
            </button>
          );
        })}
      </div>

      <div
        id={`panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`tab-${activeTab}`}
        aria-live="polite"
        tabIndex={0}
        className="p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1D4ED8] sm:p-5"
      >
        {activeTab === "routine" && <RoutineTab advisory={advisory} loading={loadingAdvisory} />}
        {activeTab === "indoor" && <IndoorHacksTab advisory={advisory} loading={loadingAdvisory} />}
        {activeTab === "simulator" && (
          <ImpactSimulatorTab snapshot={snapshot} profile={profile} advisory={advisory} />
        )}
        {activeTab === "chat" && <GroundedChatTab snapshot={snapshot} profile={profile} />}
      </div>
    </section>
  );
}
