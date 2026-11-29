import type { Schema } from "@google/genai";
import {
  demoteDiscoveredModel,
  getDynamicCandidateModels,
  hasPromotedModel,
  isModelAvailable,
  markModelUnavailable,
  promoteDiscoveredModel,
  shouldEvictModel,
  type ModelDiscoveryClient,
} from "@/lib/gemini-model-discovery";
import { logger } from "@/lib/logger";

const MAX_CASCADE_CANDIDATES = 10;
const FAST_CANDIDATE_TIMEOUT_MS = 14_000;
const RACE_BATCH_SIZE = 8;
const RACE_BATCH_TIMEOUT_MS = 9500;

/** Minimal `@google/genai` client subset required for discovery and JSON generation. */
export interface GenAiLike extends ModelDiscoveryClient {
  models: ModelDiscoveryClient["models"] & {
    generateContent: (params: {
      model: string;
      contents: string;
      config: { systemInstruction: string; responseMimeType: string; responseSchema: Schema; abortSignal: AbortSignal };
    }) => Promise<{ text?: string }>;
  };
}

/** Extracts a concise, human-readable failure reason from an upstream Gemini error. */
export const getGeminiErrorReason = (err: unknown): string =>
  err instanceof Error ? (err.name === "AbortError" ? "Gemini request timed out" : err.message) : String(err);

const getHttpCode = (err: unknown): number | undefined => {
  const status = (err as { status?: number })?.status;
  if (typeof status === "number") return status;
  const m = /"code"\s*:\s*(\d{3})/.exec(getGeminiErrorReason(err));
  return m ? Number(m[1]) : undefined;
};

function handleCandidateFailure(candidate: string, err: unknown, parentAborted: boolean, allowCascade: boolean): boolean {
  const reason = getGeminiErrorReason(err);
  const code = getHttpCode(err);
  const isTimeout = err instanceof Error && err.name === "AbortError" && !parentAborted;
  const evict = allowCascade && shouldEvictModel(code, reason);
  if (evict) {
    markModelUnavailable(candidate);
    demoteDiscoveredModel(candidate);
    logger.warn("gemini_model_evicted", { model: candidate, code: code ?? null });
  } else if (allowCascade && (isTimeout || code === 429 || code === 503)) {
    demoteDiscoveredModel(candidate);
  }
  return Boolean(allowCascade && (isTimeout || evict || code === 429 || code === 503));
}

async function attemptSingle(
  ai: GenAiLike,
  model: string,
  contents: string,
  systemInstruction: string,
  responseSchema: Schema,
  parentSignal: AbortSignal,
  timeoutMs: number | null,
): Promise<{ text: string; usedModel: string }> {
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  parentSignal.addEventListener("abort", onAbort, { once: true });
  const timer = timeoutMs ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await ai.models.generateContent({
      model,
      contents,
      config: { systemInstruction, responseMimeType: "application/json", responseSchema, abortSignal: ctrl.signal },
    });
    const text = res.text ?? "";
    if (!text.trim()) throw new Error("Empty Gemini response");
    return { text, usedModel: model };
  } finally {
    if (timer) clearTimeout(timer);
    parentSignal.removeEventListener("abort", onAbort);
  }
}

async function raceBatch(
  ai: GenAiLike,
  batch: string[],
  contents: string,
  systemInstruction: string,
  responseSchema: Schema,
  parentSignal: AbortSignal,
  timeoutMs: number,
): Promise<{ text: string; usedModel: string }> {
  const batchCtrl = new AbortController();
  const onParentAbort = () => batchCtrl.abort();
  parentSignal.addEventListener("abort", onParentAbort, { once: true });
  let won = false;
  try {
    return await Promise.any(
      batch.map(async (model) => {
        try {
          const result = await attemptSingle(ai, model, contents, systemInstruction, responseSchema, batchCtrl.signal, timeoutMs);
          won = true;
          batchCtrl.abort();
          promoteDiscoveredModel(model);
          return result;
        } catch (err) {
          if (!won) handleCandidateFailure(model, err, parentSignal.aborted, true);
          throw err;
        }
      }),
    );
  } finally {
    parentSignal.removeEventListener("abort", onParentAbort);
  }
}

/**
 * Executes a schema-enforced Gemini JSON call using dynamically discovered candidates,
 * prioritizing promoted healthy models and racing batches on transient 429/503/timeout faults.
 */
export async function callGeminiJson(
  ai: GenAiLike,
  overrideModel: string | undefined,
  contents: string,
  systemInstruction: string,
  responseSchema: Schema,
  parentSignal: AbortSignal,
  allowCascade: boolean,
): Promise<{ text: string; usedModel: string }> {
  const candidates = (
    await getDynamicCandidateModels(ai, overrideModel, { bypassCache: !allowCascade, parentSignal })
  ).slice(0, MAX_CASCADE_CANDIDATES);
  if (candidates.length === 0) throw new Error("No eligible Gemini models discovered");

  if (!allowCascade) {
    return attemptSingle(ai, candidates[0], contents, systemInstruction, responseSchema, parentSignal, null);
  }

  let idx = 0;
  if ((overrideModel && isModelAvailable(overrideModel) && candidates[0] === overrideModel) || hasPromotedModel()) {
    const fastCandidate = candidates[0];
    idx = 1;
    try {
      const hit = await attemptSingle(ai, fastCandidate, contents, systemInstruction, responseSchema, parentSignal, FAST_CANDIDATE_TIMEOUT_MS);
      promoteDiscoveredModel(fastCandidate);
      return hit;
    } catch (err) {
      if (!handleCandidateFailure(fastCandidate, err, parentSignal.aborted, true)) throw err;
    }
  }

  const remaining = candidates.slice(idx);
  let lastErr: unknown = new Error("All Gemini candidates failed");
  for (let i = 0; i < remaining.length && !parentSignal.aborted; i += RACE_BATCH_SIZE) {
    const batch = remaining.slice(i, i + RACE_BATCH_SIZE);
    try {
      return await raceBatch(ai, batch, contents, systemInstruction, responseSchema, parentSignal, RACE_BATCH_TIMEOUT_MS);
    } catch (err) {
      lastErr = err instanceof AggregateError ? (err.errors[0] ?? err) : err;
      const code = getHttpCode(lastErr);
      if (code === 401 || getGeminiErrorReason(lastErr).includes("API_KEY_INVALID")) throw lastErr;
    }
  }
  throw lastErr;
}

