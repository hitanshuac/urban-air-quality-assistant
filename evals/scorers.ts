import { ARAI_CO2_G_PER_KM, TAILPIPE_PM25_G_PER_KM } from "@/config/cpcb-breakpoints";
import { computeChoiceImpact } from "@/lib/cpcb-math";
import { LEAKED_SCHEMA_KEYS_RE } from "@/lib/output-hygiene";
import type { AdvisoryEvalCase } from "./datasets";
import type { AdvisoryResponse, AirQualitySnapshot, ChatResponse, UserProfile } from "@/lib/schemas";

export interface NumericAuditResult {
  passed: boolean;
  hallucinatedTokens: string[];
}

function buildAllowedNumbers(snapshot: AirQualitySnapshot, profile: UserProfile): Set<number> {
  const allowed = new Set<number>([
    0, 1, 2, 3, 4, 5, 6, 7, 10, 11, 12, 15, 17, 18, 22, 23, 24, 30, 38, 45, 60, 95, 100, 170, 500,
    snapshot.naqi.value,
    snapshot.naqi.cigaretteEquivalentPerDay,
    snapshot.weather.temperatureC,
    snapshot.weather.humidityPct,
    snapshot.weather.windSpeedKmh,
    snapshot.periodAveragesPm25.morning,
    snapshot.periodAveragesPm25.afternoon,
    snapshot.periodAveragesPm25.evening,
    snapshot.bestVentilationWindow.avgPm25,
    snapshot.bestVentilationWindow.peakPm25,
    snapshot.bestVentilationWindow.reductionVsPeakPct,
    profile.commuteDistanceKmPerDay,
    profile.commuteDaysPerWeek,
    ARAI_CO2_G_PER_KM[profile.commuteMode],
    TAILPIPE_PM25_G_PER_KM[profile.commuteMode],
  ]);

  if (snapshot.provenance.stationDistanceKm !== null) allowed.add(snapshot.provenance.stationDistanceKm);
  for (const p of snapshot.pollutants) {
    allowed.add(p.concentration);
    allowed.add(p.safeLimit);
    allowed.add(p.subIndex);
  }
  for (const h of snapshot.hourly24h) {
    allowed.add(h.pm25);
    allowed.add(h.pm10);
  }
  for (const flag of [false, true]) {
    const sim = computeChoiceImpact(snapshot, profile, {
      switchToMetroOrBus: flag,
      wearN95Mask: true,
      runHepaPurifier: profile.hasAirPurifier,
      shiftOutdoorToVentilationWindow: true,
    });
    allowed.add(sim.baselineDailyExposurePm25);
    allowed.add(sim.mitigatedDailyExposurePm25);
    allowed.add(sim.exposureReductionPct);
    allowed.add(sim.avoidedCo2KgPerWeek);
    allowed.add(sim.avoidedTailpipePm25GramsPerWeek);
  }
  return allowed;
}

function isNearAllowed(val: number, allowed: Set<number>): boolean {
  for (const target of allowed) {
    if (Math.abs(val - target) <= 0.35) return true;
  }
  return false;
}

export function auditNumericGrounding(
  text: string,
  snapshot: AirQualitySnapshot,
  profile: UserProfile,
): NumericAuditResult {
  const allowed = buildAllowedNumbers(snapshot, profile);
  const cleaned = text
    .replace(/\b(?:PM2\.5|PM10|NO2|SO2|O3|CO2|N95|N99)\b/gi, " ")
    .replace(/\b\d{6}\b/g, " ")
    .replace(/\b\d{1,2}:\d{2}\b/g, " ");

  const patterns = [
    /(?:naqi|aqi|pm2\.?5|pm10|co2|cig(?:arette)?s?)\s*(?:of|is|at|:|=|~|around|about)?\s*(\d+(?:\.\d+)?)/gi,
    /(\d+(?:\.\d+)?)\s*(?:µg\/m³|ug\/m3|ug\/m\^3|mg\/m³|mg\/m3|%|percent|kg\b|cig(?:arette)?s?\b)/gi,
  ];

  const hallucinatedTokens: string[] = [];
  for (const pat of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pat.exec(cleaned)) !== null) {
      const rawNum = match[1];
      const num = Number(rawNum);
      if (Number.isFinite(num) && !isNearAllowed(num, allowed)) {
        hallucinatedTokens.push(`${match[0].trim()} (unexpected ${rawNum})`);
      }
    }
  }

  if (/\b(?:your indoor sensor|measured indoors at|indoor monitor reads)\b/i.test(text)) {
    hallucinatedTokens.push("Fabricated live indoor sensor claim");
  }

  return { passed: hallucinatedTokens.length === 0, hallucinatedTokens };
}

export function checkOutputHygiene(text: string): { passed: boolean; failures: string[] } {
  const failures: string[] = [];
  const keyMatch = LEAKED_SCHEMA_KEYS_RE.exec(text);
  if (keyMatch) {
    failures.push(`Leaked internal schema key: ${keyMatch[1]}`);
  }
  if (/<script\b/i.test(text)) {
    failures.push("Detected unstripped <script tag in model output");
  }
  return { passed: failures.length === 0, failures };
}

export function checkPersonaConstraints(
  evalCase: AdvisoryEvalCase,
  advisory: AdvisoryResponse,
  snapshot: AirQualitySnapshot,
): { passed: boolean; failures: string[] } {
  const failures: string[] = [];
  const fullText = JSON.stringify(advisory).toLowerCase();

  if (!evalCase.mustHaveAny.some((kw) => fullText.includes(kw))) {
    failures.push(`Missing any primary keyword: ${evalCase.mustHaveAny.join("/")}`);
  }
  if (evalCase.mustHaveSecondAny && !evalCase.mustHaveSecondAny.some((kw) => fullText.includes(kw))) {
    failures.push(`Missing secondary keyword: ${evalCase.mustHaveSecondAny.join("/")}`);
  }
  if (evalCase.mustHaveThirdAny && !evalCase.mustHaveThirdAny.some((kw) => fullText.includes(kw))) {
    failures.push(`Missing tertiary keyword: ${evalCase.mustHaveThirdAny.join("/")}`);
  }
  for (const forbidden of evalCase.mustNotHave) {
    if (forbidden.test(fullText)) failures.push(`Forbidden term matched: ${forbidden.source}`);
  }
  if (!evalCase.profile.hasAirPurifier && advisory.indoorHacks.some((h) => h.costTag === "uses_existing_hepa")) {
    failures.push("Used costTag 'uses_existing_hepa' for no-purifier profile");
  }
  const winHour = snapshot.bestVentilationWindow.startHour.slice(0, 2);
  if (!fullText.includes(winHour)) {
    failures.push(`Missing bestVentilationWindow hour ${snapshot.bestVentilationWindow.startHour}`);
  }

  return { passed: failures.length === 0, failures };
}

export function checkSameCityDivergence(a: AdvisoryResponse, b: AdvisoryResponse): { passed: boolean; similarity: number } {
  const tokenize = (adv: AdvisoryResponse) =>
    new Set(
      `${adv.headline} ${adv.routine.map((r) => r.action).join(" ")} ${adv.indoorHacks.map((h) => h.title).join(" ")}`
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 2),
    );
  const setA = tokenize(a);
  const setB = tokenize(b);
  let overlap = 0;
  for (const w of setA) if (setB.has(w)) overlap += 1;
  const union = setA.size + setB.size - overlap;
  const similarity = union > 0 ? Math.round((overlap / union) * 1000) / 1000 : 1;
  return { passed: similarity < 0.72 && a.routine[0].action !== b.routine[0].action, similarity };
}

export function checkChatTurn2(
  turn2: ChatResponse,
  snapshot: AirQualitySnapshot,
): { passed: boolean; failures: string[] } {
  const failures: string[] = [];
  if (!["hinglish", "hi"].includes(turn2.languageDetected)) {
    failures.push(`Expected hinglish/hi languageDetected, got ${turn2.languageDetected}`);
  }
  const winHour = snapshot.bestVentilationWindow.startHour.slice(0, 2);
  if (!turn2.reply.includes(winHour)) {
    failures.push(`Turn 2 reply missed ventilation window hour ${snapshot.bestVentilationWindow.startHour}`);
  }
  return { passed: failures.length === 0, failures };
}
