import { GoogleGenAI, type Schema } from "@google/genai";
import { buildDeterministicAdvisory, buildDeterministicChatReply } from "@/lib/deterministic-advisory";
import {
  demoteDiscoveredModel,
  getDynamicCandidateModels,
  markModelUnavailable,
  promoteDiscoveredModel,
  shouldEvictModel,
  type ModelDiscoveryClient,
} from "@/lib/gemini-model-discovery";
import {
  ADVISORY_RESPONSE_SCHEMA,
  buildXmlContext,
  CHAT_RESPONSE_SCHEMA,
  getAdvisoryInstruction,
  getChatInstruction,
} from "@/lib/gemini-prompts";
import { logger } from "@/lib/logger";
import {
  AdvisoryPayloadSchema,
  ChatPayloadSchema,
  type AdvisoryResponse,
  type AirQualitySnapshot,
  type ChatResponse,
  type UserProfile,
} from "@/lib/schemas";

export interface GenAiLike extends ModelDiscoveryClient {
  models: ModelDiscoveryClient["models"] & {
    generateContent: (params: {
      model: string;
      contents: string;
      config: { systemInstruction: string; responseMimeType: string; responseSchema: Schema; abortSignal: AbortSignal };
    }) => Promise<{ text?: string }>;
  };
}

export interface GenAiClientOptions {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  client?: GenAiLike;
}

export function scrubPii(input: string): string {
  return input
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]")
    .replace(/(?:\+91[\s-]?)?[6-9]\d{9}\b/g, "[REDACTED_PHONE]")
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, "[REDACTED_ID]");
}

const getErrorReason = (err: unknown): string =>
  err instanceof Error ? (err.name === "AbortError" ? "Gemini request timed out" : err.message) : String(err);

const getHttpCode = (err: unknown): number | undefined => {
  const status = (err as { status?: number })?.status;
  if (typeof status === "number") return status;
  const m = /"code"\s*:\s*(\d{3})/.exec(getErrorReason(err));
  return m ? Number(m[1]) : undefined;
};

const waitMs = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const resolveConfig = (options?: GenAiClientOptions) => ({
  overrideModel: options?.model?.trim() || process.env.GEMINI_MODEL?.trim() || undefined,
  apiKey: options?.apiKey !== undefined ? options.apiKey : process.env.GEMINI_API_KEY?.trim(),
  timeoutMs: options?.timeoutMs ?? 55000,
});

async function callGeminiJson(
  ai: GenAiLike,
  overrideModel: string | undefined,
  contents: string,
  systemInstruction: string,
  responseSchema: Schema,
  parentSignal: AbortSignal,
  allowCascade: boolean,
): Promise<{ text: string; usedModel: string }> {
  const passes = allowCascade ? 3 : 1;
  let lastErr: unknown = new Error("No eligible Gemini models discovered");

  for (let pass = 0; pass < passes; pass++) {
    const candidates = (
      await getDynamicCandidateModels(ai, overrideModel, { bypassCache: !allowCascade, parentSignal })
    ).slice(0, 8);
    if (candidates.length === 0) break;

    const perAttemptMs = pass === 0 ? 7500 : 12000;
    for (const candidate of candidates) {
      if (parentSignal.aborted) break;
      const attemptCtrl = new AbortController();
      const onParentAbort = () => attemptCtrl.abort();
      parentSignal.addEventListener("abort", onParentAbort, { once: true });
      const attemptTimer = allowCascade ? setTimeout(() => attemptCtrl.abort(), perAttemptMs) : null;

      try {
        const res = await ai.models.generateContent({
          model: candidate,
          contents,
          config: { systemInstruction, responseMimeType: "application/json", responseSchema, abortSignal: attemptCtrl.signal },
        });
        if (allowCascade) promoteDiscoveredModel(candidate);
        return { text: res.text ?? "", usedModel: candidate };
      } catch (err) {
        lastErr = err;
        const reason = getErrorReason(err);
        const code = getHttpCode(err);
        const isTimeout = err instanceof Error && err.name === "AbortError" && !parentSignal.aborted;
        const evict = allowCascade && shouldEvictModel(code, reason);
        if (evict) {
          markModelUnavailable(candidate);
          demoteDiscoveredModel(candidate);
        } else if (allowCascade && (isTimeout || code === 429 || code === 503)) {
          demoteDiscoveredModel(candidate);
        }
        if (!allowCascade || (!isTimeout && !evict && code !== 429 && code !== 503)) throw err;
      } finally {
        if (attemptTimer) clearTimeout(attemptTimer);
        parentSignal.removeEventListener("abort", onParentAbort);
      }
    }
    if (parentSignal.aborted) break;
    if (pass < passes - 1 && allowCascade) await waitMs(1500);
  }
  throw lastErr;
}

export async function generateGroundedAdvisory(
  snapshot: AirQualitySnapshot,
  profile: UserProfile,
  options?: GenAiClientOptions,
): Promise<AdvisoryResponse> {
  const { overrideModel, apiKey, timeoutMs } = resolveConfig(options);
  const fallbackModelLabel = overrideModel ?? "dynamic-discovery";
  if (!apiKey && !options?.client) {
    logger.warn("gemini_advisory_fallback", { pincode: snapshot.pincode, reason: "GEMINI_API_KEY missing" });
    return buildDeterministicAdvisory(snapshot, profile, fallbackModelLabel, "GEMINI_API_KEY missing");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const ai = options?.client ?? (new GoogleGenAI({ apiKey }) as unknown as GenAiLike);
    const { text, usedModel } = await callGeminiJson(
      ai, overrideModel, buildXmlContext(snapshot, profile), getAdvisoryInstruction(profile),
      ADVISORY_RESPONSE_SCHEMA, controller.signal, !options?.client,
    );
    const payload = AdvisoryPayloadSchema.parse(JSON.parse(text));
    if (
      !profile.hasAirPurifier &&
      (/\b(hepa|air purifier)\b/i.test(JSON.stringify(payload)) ||
        payload.indoorHacks.some((h) => h.costTag === "uses_existing_hepa"))
    ) {
      throw new Error("Purifier constraint violated for hasAirPurifier=false profile");
    }
    return { ...payload, meta: { mode: "live_gemini", model: usedModel } };
  } catch (err) {
    const reason = getErrorReason(err);
    logger.warn("gemini_advisory_fallback", { pincode: snapshot.pincode, model: fallbackModelLabel, error: reason });
    return buildDeterministicAdvisory(snapshot, profile, fallbackModelLabel, reason);
  } finally {
    clearTimeout(timer);
  }
}

export async function generateGroundedChat(
  snapshot: AirQualitySnapshot,
  profile: UserProfile,
  history: ReadonlyArray<{ role: "user" | "assistant"; content: string }>,
  message: string,
  options?: GenAiClientOptions,
): Promise<ChatResponse> {
  const { overrideModel, apiKey, timeoutMs } = resolveConfig(options);
  const fallbackModelLabel = overrideModel ?? "dynamic-discovery";
  const cleanMsg = scrubPii(message);
  if (!apiKey && !options?.client) {
    logger.warn("gemini_chat_fallback", { pincode: snapshot.pincode, reason: "GEMINI_API_KEY missing" });
    return buildDeterministicChatReply(snapshot, profile, cleanMsg, fallbackModelLabel, "GEMINI_API_KEY missing");
  }
  const cleanHistory = history.slice(-6).map((t) => `${t.role.toUpperCase()}: ${scrubPii(t.content)}`).join("\n");
  const contents = [
    buildXmlContext(snapshot, profile),
    cleanHistory ? `<chat_history>\n${cleanHistory}\n</chat_history>` : "",
    `<user_question>${cleanMsg}</user_question>`,
  ].filter(Boolean).join("\n");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const ai = options?.client ?? (new GoogleGenAI({ apiKey }) as unknown as GenAiLike);
    const { text, usedModel } = await callGeminiJson(
      ai, overrideModel, contents, getChatInstruction(profile), CHAT_RESPONSE_SCHEMA, controller.signal, !options?.client,
    );
    const payload = ChatPayloadSchema.parse(JSON.parse(text));
    return { ...payload, meta: { mode: "live_gemini", model: usedModel } };
  } catch (err) {
    const reason = getErrorReason(err);
    logger.warn("gemini_chat_fallback", { pincode: snapshot.pincode, model: fallbackModelLabel, error: reason });
    return buildDeterministicChatReply(snapshot, profile, cleanMsg, fallbackModelLabel, reason);
  } finally {
    clearTimeout(timer);
  }
}
