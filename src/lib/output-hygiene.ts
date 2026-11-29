import type { AdvisoryPayloadSchema, ChatPayloadSchema } from "@/lib/schemas";
import type { z } from "zod";

type AdvisoryPayload = z.infer<typeof AdvisoryPayloadSchema>;
type ChatPayload = z.infer<typeof ChatPayloadSchema>;

const SCHEMA_KEY_REWRITES: ReadonlyArray<[RegExp, string]> = [
  [/(\d+(?:\.\d+)?)\s*%?\s*reductionVsPeakPct\b/gi, "$1% lower than peak"],
  [/\breductionVsPeakPct\b/gi, "reduction vs peak (%)"],
  [/(\d+(?:\.\d+)?)\s*%?\s*exposureReductionPct\b/gi, "$1% exposure reduction"],
  [/\bexposureReductionPct\b/gi, "exposure reduction (%)"],
  [/\bavoidedCo2KgPerWeek\b/gi, "weekly CO2 avoided (kg)"],
  [/\bavoidedTailpipePm25GramsPerWeek\b/gi, "weekly tailpipe PM2.5 avoided (g)"],
  [/\bperiodAveragesPm25\b/gi, "period PM2.5 averages"],
  [/\bbestVentilationWindow\b/gi, "best ventilation window"],
  [/\bcigaretteEquivalentPerDay\b/gi, "daily cigarette equivalent"],
  [/\bstationDistanceKm\b/gi, "station distance (km)"],
  [/\bhasAirPurifier\b/gi, "home air purifier status"],
];

/** Pattern detecting internal camelCase schema identifiers leaked into prose. */
export const LEAKED_SCHEMA_KEYS_RE =
  /\b(reductionVsPeakPct|exposureReductionPct|periodAveragesPm25|bestVentilationWindow|avoidedCo2KgPerWeek|avoidedTailpipePm25GramsPerWeek|cigaretteEquivalentPerDay)\b/;

/** Strips HTML/script tags and rewrites leaked internal camelCase schema keys to prose. */
export function sanitizeModelText(input: string): string {
  let out = input
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<\/?[a-z][a-z0-9-]*(?:\s+[^>]*)?>/gi, " ");

  for (const [pattern, replacement] of SCHEMA_KEY_REWRITES) {
    out = out.replace(pattern, replacement);
  }

  return out.replace(/\s{2,}/g, " ").trim();
}

/** Sanitizes every user-visible string field inside an {@link AdvisoryPayload}. */
export function sanitizeAdvisoryPayload(payload: AdvisoryPayload): AdvisoryPayload {
  return {
    headline: sanitizeModelText(payload.headline),
    routine: payload.routine.map((slot) => ({
      ...slot,
      windowLabel: sanitizeModelText(slot.windowLabel),
      action: sanitizeModelText(slot.action),
      directImpact: sanitizeModelText(slot.directImpact),
    })),
    indoorHacks: payload.indoorHacks.map((hack) => ({
      ...hack,
      title: sanitizeModelText(hack.title),
      steps: sanitizeModelText(hack.steps),
      estimatedImpact: sanitizeModelText(hack.estimatedImpact),
    })),
    communityRippleNote: sanitizeModelText(payload.communityRippleNote),
  };
}

/** Sanitizes reply text and cited numeric tokens inside a {@link ChatPayload}. */
export function sanitizeChatPayload(payload: ChatPayload): ChatPayload {
  return {
    reply: sanitizeModelText(payload.reply),
    languageDetected: payload.languageDetected,
    citedNumbers: payload.citedNumbers.map((num) => sanitizeModelText(num)).filter(Boolean),
  };
}

