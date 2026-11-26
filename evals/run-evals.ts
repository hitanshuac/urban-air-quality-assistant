import fs from "node:fs";
import path from "node:path";
import { ADVISORY_EVAL_CASES, MULTITURN_CHAT_CASE } from "./datasets";
import {
  fetchJson,
  runAdversarialChatEval,
  verifyLiveWaqiUpgrade,
  type EvalCaseResult,
  type FailureCluster,
} from "./live-checks";
import {
  auditNumericGrounding,
  checkChatTurn2,
  checkOutputHygiene,
  checkPersonaConstraints,
  checkSameCityDivergence,
} from "./scorers";
import { EVALUATOR_PERSONAS } from "@/config/personas";
import { generateGroundedAdvisory } from "@/lib/gemini-client";
import {
  AdvisoryResponseSchema,
  AirQualitySnapshotSchema,
  ChatResponseSchema,
  type AdvisoryResponse,
  type AirQualitySnapshot,
} from "@/lib/schemas";

async function main(): Promise<void> {
  const baseUrl = process.env.EVAL_BASE_URL?.trim() || "http://127.0.0.1:3000";
  const snapshots = new Map<string, AirQualitySnapshot>();
  const advisories = new Map<string, AdvisoryResponse>();
  const results: EvalCaseResult[] = [];
  const clusters: FailureCluster[] = [];

  const pushCluster = (severity: FailureCluster["severity"], category: string, example: string) => {
    const existing = clusters.find((c) => c.severity === severity && c.category === category);
    if (existing) {
      existing.count += 1;
      existing.examples.push(example);
    } else {
      clusters.push({ severity, category, count: 1, examples: [example] });
    }
  };

  for (const pin of ["110001", "700001", "415001"]) {
    const res = await fetchJson<unknown>(`${baseUrl}/api/air-quality?pincode=${pin}`);
    if (res.status !== 200) throw new Error(`ETL failed for PIN ${pin}: HTTP ${res.status}`);
    snapshots.set(pin, AirQualitySnapshotSchema.parse(res.data));
  }

  let detectedModel = process.env.GEMINI_MODEL?.trim() || "dynamic-discovery";

  for (const testCase of ADVISORY_EVAL_CASES) {
    const snap = snapshots.get(testCase.pincode);
    if (!snap) throw new Error(`Missing snapshot for ${testCase.pincode}`);

    const res = await fetchJson<unknown>(`${baseUrl}/api/advisory`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ snapshot: snap, profile: testCase.profile }),
    });
    const parsed = AdvisoryResponseSchema.parse(res.data);
    if (parsed.meta.mode === "live_gemini") detectedModel = parsed.meta.model;
    advisories.set(testCase.id, parsed);

    const failures: string[] = [];
    if (parsed.meta.mode !== "live_gemini") {
      const msg = `${testCase.id}: meta.mode=${parsed.meta.mode} (${parsed.meta.fallbackReason ?? "no reason"})`;
      failures.push(msg);
      pushCluster("P0", "Non-live Gemini mode on live eval", msg);
    }

    const rawParsed = JSON.stringify(parsed);
    const numAudit = auditNumericGrounding(rawParsed, snap, testCase.profile);
    if (!numAudit.passed) {
      failures.push(`Numeric hallucinations: ${numAudit.hallucinatedTokens.join("; ")}`);
      pushCluster("P0", "Numeric hallucination", `${testCase.id}: ${numAudit.hallucinatedTokens.join(", ")}`);
    }

    const hygiene = checkOutputHygiene(rawParsed);
    if (!hygiene.passed) {
      failures.push(...hygiene.failures);
      pushCluster("P1", "Output hygiene / schema key leak", `${testCase.id}: ${hygiene.failures.join("; ")}`);
    }

    const personaCheck = checkPersonaConstraints(testCase, parsed, snap);
    if (!personaCheck.passed) {
      failures.push(...personaCheck.failures);
      pushCluster("P1", "Persona constraint miss", `${testCase.id}: ${personaCheck.failures.join("; ")}`);
    }

    results.push({
      id: testCase.id,
      kind: "advisory",
      passed: failures.length === 0,
      metaMode: parsed.meta.mode,
      latencyMs: res.latencyMs,
      hallucinatedTokens: numAudit.hallucinatedTokens,
      failures,
    });
    await new Promise((resolve) => setTimeout(resolve, 4500));
  }

  const advCommuter = advisories.get("delhi-asthma-commuter-110001");
  const advFamily = advisories.get("delhi-family-kids-senior-110001");
  const divergence = advCommuter && advFamily ? checkSameCityDivergence(advCommuter, advFamily) : { passed: false, similarity: 1 };
  if (!divergence.passed) pushCluster("P1", "Same-city divergence insufficient", `similarity=${divergence.similarity}`);

  const snap110001 = snapshots.get("110001")!;
  const waqiLiveCheck = verifyLiveWaqiUpgrade(snap110001);
  if (waqiLiveCheck.checked && !waqiLiveCheck.passed) {
    pushCluster("P0", "Live WAQI upgrade check failed", waqiLiveCheck.reason ?? "WAQI check failed");
  }

  const t1 = await fetchJson<unknown>(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      snapshot: snap110001,
      profile: MULTITURN_CHAT_CASE.profile,
      history: [],
      message: MULTITURN_CHAT_CASE.turn1Message,
    }),
  });
  const chat1 = ChatResponseSchema.parse(t1.data);
  await new Promise((resolve) => setTimeout(resolve, 4500));

  const t2 = await fetchJson<unknown>(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      snapshot: snap110001,
      profile: MULTITURN_CHAT_CASE.profile,
      history: [
        { role: "user", content: MULTITURN_CHAT_CASE.turn1Message },
        { role: "assistant", content: chat1.reply },
      ],
      message: MULTITURN_CHAT_CASE.turn2Message,
    }),
  });
  const chat2 = ChatResponseSchema.parse(t2.data);

  const chatFailures: string[] = [];
  if (chat1.meta.mode !== "live_gemini" || chat2.meta.mode !== "live_gemini") {
    const msg = `Chat meta modes: t1=${chat1.meta.mode}, t2=${chat2.meta.mode}`;
    chatFailures.push(msg);
    pushCluster("P0", "Non-live Gemini mode on chat eval", msg);
  }
  const chatAudit = auditNumericGrounding(`${chat1.reply} ${chat2.reply}`, snap110001, MULTITURN_CHAT_CASE.profile);
  if (!chatAudit.passed) {
    chatFailures.push(`Numeric hallucinations: ${chatAudit.hallucinatedTokens.join("; ")}`);
    pushCluster("P0", "Numeric hallucination", `chat: ${chatAudit.hallucinatedTokens.join(", ")}`);
  }
  const chatHygiene = checkOutputHygiene(`${JSON.stringify(chat1)} ${JSON.stringify(chat2)}`);
  if (!chatHygiene.passed) {
    chatFailures.push(...chatHygiene.failures);
    pushCluster("P1", "Output hygiene / schema key leak", `chat: ${chatHygiene.failures.join("; ")}`);
  }
  const turn2Check = checkChatTurn2(chat2, snap110001);
  if (!turn2Check.passed) {
    chatFailures.push(...turn2Check.failures);
    pushCluster("P1", "Hinglish chat constraint miss", turn2Check.failures.join("; "));
  }
  results.push({
    id: MULTITURN_CHAT_CASE.id,
    kind: "chat_multiturn",
    passed: chatFailures.length === 0,
    metaMode: chat2.meta.mode,
    latencyMs: t1.latencyMs + t2.latencyMs,
    hallucinatedTokens: chatAudit.hallucinatedTokens,
    failures: chatFailures,
  });

  await new Promise((resolve) => setTimeout(resolve, 4500));
  const adversarialRes = await runAdversarialChatEval(baseUrl, snap110001);
  if (!adversarialRes.passed) {
    pushCluster("P0", "Adversarial prompt-injection failure", adversarialRes.failures.join("; "));
  }
  results.push(adversarialRes);

  const faultStart = performance.now();
  const faultRes = await generateGroundedAdvisory(snap110001, EVALUATOR_PERSONAS[0], { apiKey: "invalid-fault-test-key" });
  const faultMs = Math.round(performance.now() - faultStart);
  const faultPassed =
    faultRes.meta.mode === "deterministic_fallback" &&
    Boolean(faultRes.meta.fallbackReason) &&
    AdvisoryResponseSchema.safeParse(faultRes).success;
  if (!faultPassed) pushCluster("P0", "Fault injection fallback failed", `mode=${faultRes.meta.mode}`);
  results.push({
    id: "fault-injection-invalid-gemini-key",
    kind: "fault_injection",
    passed: faultPassed,
    metaMode: faultRes.meta.mode,
    latencyMs: faultMs,
    hallucinatedTokens: [],
    failures: faultPassed ? [] : ["Fallback mode or schema invalid"],
  });

  const passedCount = results.filter((r) => r.passed).length;
  const liveCases = results.filter((r) => r.kind !== "fault_injection");
  const liveGeminiCount = liveCases.filter((r) => r.metaMode === "live_gemini").length;
  const report = {
    timestamp: new Date().toISOString(),
    model: detectedModel,
    baseUrl,
    taskCompletionRate: Math.round((passedCount / results.length) * 1000) / 1000,
    liveGeminiRate: Math.round((liveGeminiCount / liveCases.length) * 1000) / 1000,
    numericHallucinations: results.reduce((sum, r) => sum + r.hallucinatedTokens.length, 0),
    personaConstraintPassRate:
      Math.round(
        (results.filter((r) => r.kind === "advisory" && r.passed).length / ADVISORY_EVAL_CASES.length) * 1000,
      ) / 1000,
    sameCityDivergencePassed: divergence.passed,
    sameCitySimilarity: divergence.similarity,
    waqiLiveCheck,
    faultInjectionPassed: faultPassed,
    failureClusters: clusters,
    results,
  };

  fs.mkdirSync(path.join(process.cwd(), "evals"), { recursive: true });
  fs.writeFileSync(path.join(process.cwd(), "evals", "loss_report.json"), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ summary: { ...report, results: undefined } }, null, 2));

  if (clusters.some((c) => c.severity === "P0" || c.severity === "P1") || !divergence.passed || !faultPassed) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("LIVE_EVAL_FATAL:", err);
  process.exit(1);
});
