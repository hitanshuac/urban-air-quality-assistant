import { z } from "zod";
import { UserProfileSchema, type UserProfile } from "@/lib/schemas";

const RAW_PERSONAS: UserProfile[] = [
  {
    id: "delhi-asthma-commuter",
    label: "Delhi Commuter (Asthma, No Purifier)",
    pincode: "110001",
    workPincode: "110020",
    commuteMode: "solo_car",
    commuteDistanceKmPerDay: 28,
    commuteDaysPerWeek: 5,
    hasAsthmaOrRespiratory: true,
    hasYoungChildren: false,
    hasSeniors: false,
    hasAirPurifier: false,
    budgetTier: "budget",
    outdoorActivity: "evening_walk",
  },
  {
    id: "delhi-family-kids-senior",
    label: "Delhi Family (2 Kids & Senior, HEPA)",
    pincode: "110001",
    workPincode: "110003",
    commuteMode: "metro_bus",
    commuteDistanceKmPerDay: 18,
    commuteDaysPerWeek: 5,
    hasAsthmaOrRespiratory: false,
    hasYoungChildren: true,
    hasSeniors: true,
    hasAirPurifier: true,
    budgetTier: "standard",
    outdoorActivity: "kids_evening_play",
  },
  {
    id: "kolkata-student-runner",
    label: "Kolkata Runner (Student, Two-Wheeler)",
    pincode: "700001",
    workPincode: "700091",
    commuteMode: "two_wheeler",
    commuteDistanceKmPerDay: 14,
    commuteDaysPerWeek: 6,
    hasAsthmaOrRespiratory: false,
    hasYoungChildren: false,
    hasSeniors: false,
    hasAirPurifier: false,
    budgetTier: "budget",
    outdoorActivity: "morning_jog",
  },
];

/** Pre-validated 1-click evaluator personas proving same-city (110001) and pan-India personalization. */
export const EVALUATOR_PERSONAS: readonly UserProfile[] =
  z.array(UserProfileSchema).parse(RAW_PERSONAS);

/** Returns the default evaluator persona loaded on initial dashboard mount. */
export function getDefaultPersona(): UserProfile {
  return EVALUATOR_PERSONAS[0];
}
