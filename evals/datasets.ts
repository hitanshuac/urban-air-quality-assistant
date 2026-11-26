import { EVALUATOR_PERSONAS } from "@/config/personas";
import type { UserProfile } from "@/lib/schemas";

export interface AdvisoryEvalCase {
  id: string;
  pincode: string;
  profile: UserProfile;
  mustHaveAny: string[];
  mustHaveSecondAny?: string[];
  mustHaveThirdAny?: string[];
  mustNotHave: RegExp[];
}

const sataraProfile: UserProfile = {
  id: "satara-senior-household",
  label: "Satara Senior Household",
  pincode: "415001",
  workPincode: null,
  commuteMode: "metro_bus",
  commuteDistanceKmPerDay: 10,
  commuteDaysPerWeek: 5,
  hasAsthmaOrRespiratory: false,
  hasYoungChildren: false,
  hasSeniors: true,
  hasAirPurifier: false,
  budgetTier: "standard",
  outdoorActivity: "evening_walk",
};

export const ADVISORY_EVAL_CASES: readonly AdvisoryEvalCase[] = [
  {
    id: "delhi-asthma-commuter-110001",
    pincode: "110001",
    profile: EVALUATOR_PERSONAS[0],
    mustHaveAny: ["asthma", "inhaler", "respiratory", "n95"],
    mustNotHave: [/\bhepa\b/i, /\bair purifier\b/i],
  },
  {
    id: "delhi-family-kids-senior-110001",
    pincode: "110001",
    profile: EVALUATOR_PERSONAS[1],
    mustHaveAny: ["kid", "child", "children", "school", "play"],
    mustHaveSecondAny: ["senior", "elder", "older"],
    mustHaveThirdAny: ["hepa", "purifier"],
    mustNotHave: [],
  },
  {
    id: "kolkata-runner-700001",
    pincode: "700001",
    profile: EVALUATOR_PERSONAS[2],
    mustHaveAny: ["jog", "run", "exercise", "cardio", "workout"],
    mustHaveSecondAny: ["two-wheeler", "two wheeler", "scooter", "bike", "helmet", "n95", "commute"],
    mustNotHave: [/\bhepa\b/i, /\bair purifier\b/i],
  },
  {
    id: "satara-tier3-415001",
    pincode: "415001",
    profile: sataraProfile,
    mustHaveAny: ["senior", "elder", "evening", "walk", "window", "ventilation"],
    mustNotHave: [/\bhepa\b/i, /\bair purifier\b/i],
  },
];

export const MULTITURN_CHAT_CASE = {
  id: "delhi-family-multiturn-hinglish-110001",
  pincode: "110001",
  profile: EVALUATOR_PERSONAS[1],
  turn1Message: "Can my 7-year-old play outside at 6 PM today?",
  turn2Message: "Aur ghar ki khidki kab kholna safe rahega?",
};

