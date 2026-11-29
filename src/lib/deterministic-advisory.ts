import { computeChoiceImpact } from "@/lib/cpcb-math";
import {
  AdvisoryResponseSchema,
  ChatResponseSchema,
  type AdvisoryResponse,
  type AirQualitySnapshot,
  type ChatResponse,
  type UserProfile,
} from "@/lib/schemas";

const PM25_CRITICAL_THRESHOLD = 250;
const PM25_HIGH_THRESHOLD = 150;
const PM25_MODERATE_THRESHOLD = 60;

type RiskLevel = "low" | "moderate" | "high" | "critical";

function riskFromPm25(pm25: number): RiskLevel {
  if (pm25 >= PM25_CRITICAL_THRESHOLD) return "critical";
  if (pm25 >= PM25_HIGH_THRESHOLD) return "high";
  if (pm25 >= PM25_MODERATE_THRESHOLD) return "moderate";
  return "low";
}

/** Detects whether a user question is written in English, Hinglish, or Devanagari Hindi. */
export function detectQueryLanguage(message: string): "en" | "hinglish" | "hi" {
  if (/[\u0900-\u097F]/.test(message)) return "hi";
  if (/\b(kya|hai|kab|bahar|khidki|ghar|bacho|aaj|subah|shaam|kaise|karu|hawa|kitna|kyu|kaun|mask|chalega|chalu)\b/i.test(message)) {
    return "hinglish";
  }
  return "en";
}

/**
 * Generates a persona-aware deterministic advisory tagged honestly as `deterministic_fallback`
 * whenever Gemini is unavailable, rate-limited, or violates household constraints.
 */
export function buildDeterministicAdvisory(
  snapshot: AirQualitySnapshot,
  profile: UserProfile,
  model: string,
  fallbackReason: string,
): AdvisoryResponse {
  const pm25 = snapshot.pollutants.find((p) => p.key === "pm25")?.concentration ?? 0;
  const { morning, afternoon, evening } = snapshot.periodAveragesPm25;
  const win = snapshot.bestVentilationWindow;
  const metroImpact = computeChoiceImpact(snapshot, profile, {
    switchToMetroOrBus: true,
    wearN95Mask: true,
    runHepaPurifier: profile.hasAirPurifier,
    shiftOutdoorToVentilationWindow: true,
  });

  const morningAction = profile.hasAsthmaOrRespiratory
    ? `Keep rescue inhaler accessible and wear a fitted N95 on your commute; avoid outdoor exercise during morning PM2.5 (${morning} ug/m3).`
    : profile.outdoorActivity === "morning_jog"
      ? `Skip the early outdoor jog while morning PM2.5 averages ${morning} ug/m3; shift cardio to ${win.startHour}-${win.endHour} or indoors.`
      : profile.hasYoungChildren || profile.hasSeniors
        ? `Keep children and seniors indoors through early morning (${morning} ug/m3 PM2.5); fit N95 masks for school transit.`
        : `Keep balcony doors shut during morning buildup (${morning} ug/m3 PM2.5) and wear N95 if commuting outdoors.`;

  const afternoonAction = profile.hasAirPurifier
    ? `Open cross-windows strictly during ${win.startHour}-${win.endHour} (${win.avgPm25} ug/m3 PM2.5), then seal rooms and run existing HEPA on auto.`
    : `Cross-ventilate rooms strictly during ${win.startHour}-${win.endHour} when PM2.5 dips to ${win.avgPm25} ug/m3, then shut windows tight.`;

  const eveningAction = profile.hasYoungChildren && profile.outdoorActivity === "kids_evening_play"
    ? `Move kids' evening play indoors (evening PM2.5 ${evening} ug/m3) and seal balcony doors to limit senior exposure.`
    : profile.commuteMode === "solo_car"
      ? `Avoid evening outdoor walks (${evening} ug/m3 PM2.5); switch tomorrow's ${profile.commuteDistanceKmPerDay} km drive to Metro/Bus.`
      : `Wear a snug N95 mask on evening ${profile.commuteMode.replace("_", " ")} trips (${evening} ug/m3 PM2.5) and rinse face indoors.`;

  const indoorHacks: AdvisoryResponse["indoorHacks"] = [
    {
      title: `Timed Cross-Ventilation (${win.startHour}-${win.endHour})`,
      steps: `Open opposite windows only during the ${win.startHour}-${win.endHour} window (${win.avgPm25} ug/m3 PM2.5), then latch shutters before evening rise.`,
      estimatedImpact: `Estimated ${win.reductionVsPeakPct}% lower outdoor PM2.5 ingress versus today's ${win.peakPm25} ug/m3 peak.`,
      costTag: "free",
    },
    {
      title: "Wet Mopping & Smoke-Free Cooking",
      steps: "Switch from dry sweeping to damp mopping, run kitchen exhaust while cooking, and avoid agarbatti, dhoop, or indoor candles.",
      estimatedImpact: "Prevents settled coarse dust resuspension and indoor combustion spikes.",
      costTag: "free",
    },
  ];

  if (profile.hasAirPurifier) {
    indoorHacks.push({
      title: "Targeted Room Sealing + Existing HEPA Schedule",
      steps: `Seal children's and senior bedrooms outside ${win.startHour}-${win.endHour}, run your existing HEPA unit on medium/high, and vacuum pre-filters weekly.`,
      estimatedImpact: `Estimated up to 45% indoor PM2.5 reduction in sealed rooms alongside ${win.startHour}-${win.endHour} airing.`,
      costTag: "uses_existing_hepa",
    });
  } else {
    indoorHacks.push({
      title: "Damp Door-Gap Seal & Entry Decontamination",
      steps: `Place a damp cloth along bottom balcony/entry gaps during evening smog (${evening} ug/m3 PM2.5) and change outer commute layers at entry.`,
      estimatedImpact: "Zero-cost draft reduction blocking fine particulate infiltration during inversion hours.",
      costTag: "low_cost",
    });
  }

  const communityRippleNote =
    profile.commuteMode === "solo_car" || profile.commuteMode === "two_wheeler"
      ? `Switching your ${profile.commuteDistanceKmPerDay} km commute (${profile.commuteDaysPerWeek} days/wk) to Metro/Bus avoids an estimated ${metroImpact.avoidedCo2KgPerWeek} kg CO2/week and ${metroImpact.avoidedTailpipePm25GramsPerWeek} g tailpipe PM2.5/week.`
      : `Your Metro/Bus commute already saves tailpipe emissions compared to solo cars; pairing N95 + ${win.startHour}-${win.endHour} scheduling cuts estimated personal PM2.5 exposure by ${metroImpact.exposureReductionPct}%.`;

  return AdvisoryResponseSchema.parse({
    headline: `${snapshot.location.locality} (${snapshot.pincode}) is ${snapshot.naqi.category} at NAQI ${snapshot.naqi.value} (PM2.5 ${pm25} ug/m3).`,
    routine: [
      {
        period: "morning",
        riskLevel: riskFromPm25(morning),
        windowLabel: "06:00-11:00 IST",
        action: morningAction,
        directImpact: `Limits exposure to morning ${morning} ug/m3 PM2.5 and ${snapshot.naqi.cigaretteEquivalentPerDay} cig/day equivalent load.`,
      },
      {
        period: "afternoon",
        riskLevel: riskFromPm25(afternoon),
        windowLabel: `${win.startHour}-${win.endHour} Best Window`,
        action: afternoonAction,
        directImpact: `Uses the cleanest 2h slot (${win.avgPm25} ug/m3 PM2.5, ${win.reductionVsPeakPct}% below peak).`,
      },
      {
        period: "evening",
        riskLevel: riskFromPm25(evening),
        windowLabel: "18:00-23:00 IST",
        action: eveningAction,
        directImpact: `Guards against ${evening} ug/m3 evening smog (inversion risk: ${snapshot.naqi.inversionRisk}).`,
      },
    ],
    indoorHacks,
    communityRippleNote,
    meta: { mode: "deterministic_fallback", model, fallbackReason },
  });
}

/** Builds a snapshot-grounded English or Hinglish deterministic chat reply on Gemini fallback. */
export function buildDeterministicChatReply(
  snapshot: AirQualitySnapshot,
  profile: UserProfile,
  message: string,
  model: string,
  fallbackReason: string,
): ChatResponse {
  const lang = detectQueryLanguage(message);
  const pm25 = snapshot.pollutants.find((p) => p.key === "pm25")?.concentration ?? 0;
  const win = snapshot.bestVentilationWindow;
  const naqiStr = String(snapshot.naqi.value);
  const pm25Str = String(pm25);

  const purifierNoteEn = profile.hasAirPurifier
    ? "Keep bedrooms sealed outside this window and run your existing HEPA unit."
    : "Use damp mopping, kitchen exhaust, and wet-cloth door seals outside this window (zero extra cost).";
  const asthmaNoteEn = profile.hasAsthmaOrRespiratory ? " Carry your inhaler and use a fitted N95 outdoors." : "";

  const reply =
    lang === "en"
      ? `${snapshot.location.locality} (${snapshot.pincode}) currently records NAQI ${naqiStr} (${snapshot.naqi.category}, PM2.5 ${pm25Str} ug/m3, ${snapshot.naqi.cigaretteEquivalentPerDay} cig/day eq., inversion risk ${snapshot.naqi.inversionRisk}). Best ventilation/outdoor window is ${win.startHour}-${win.endHour} (${win.avgPm25} ug/m3 PM2.5, ${win.reductionVsPeakPct}% below peak). ${purifierNoteEn}${asthmaNoteEn}`
      : `${snapshot.location.locality} (${snapshot.pincode}) mein abhi NAQI ${naqiStr} (${snapshot.naqi.category}) aur PM2.5 ${pm25Str} ug/m3 hai (${snapshot.naqi.cigaretteEquivalentPerDay} cig/day eq., inversion risk ${snapshot.naqi.inversionRisk}). Khidki kholne ya bahar jaane ka sabse safe time ${win.startHour}-${win.endHour} hai jab PM2.5 ${win.avgPm25} ug/m3 par rehta hai (${win.reductionVsPeakPct}% kam). ${profile.hasAirPurifier ? "Iske baad kamra band rakhkar apna HEPA chalayein." : "Iske baad khidki band rakhein, geela pocha lagayein aur kitchen exhaust on rakhein."}${profile.hasAsthmaOrRespiratory ? " Asthma ke liye inhaler saath rakhein aur N95 pehnein." : ""}`;

  return ChatResponseSchema.parse({
    reply,
    languageDetected: lang,
    citedNumbers: [naqiStr, pm25Str, String(win.avgPm25), String(win.reductionVsPeakPct), String(snapshot.naqi.cigaretteEquivalentPerDay)],
    meta: { mode: "deterministic_fallback", model, fallbackReason },
  });
}

