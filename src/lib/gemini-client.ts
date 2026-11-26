import { GoogleGenAI, type Schema } from "@google/genai";
import { buildDeterministicAdvisory, buildDeterministicChatReply } from "@/lib/deterministic-advisory";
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

type GenAiLike = {
  models: {
    generateContent: (params: {
      model: string;
      contents: string;
      config: { systemInstruction: string; temperature: number; responseMimeType: string; responseSchema: Schema; abortSignal: AbortSignal };
    }) => Promise<{ text?: string }>;
  };
};

export interface GenAiClientOptions {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  client?: GenAiLike;
}

const LIVE_FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.7-flash",
  "gemini-3.8-flash",
] as const;
const unavailableModels = new Set<string>();
const modelOrder: string[] = [...LIVE_FALLBACK_MODELS];

const promoteModel = (model: string): void => {
  const idx = modelOrder.indexOf(model);
  if (idx > 0) {
    modelOrder.splice(idx, 1);
    modelOrder.unshift(model);
  }
};

const demoteModel = (model: string): void => {
  const idx = modelOrder.indexOf(model);
  if (idx >= 0 && idx < modelOrder.length - 1) {
    modelOrder.splice(idx, 1);
    modelOrder.push(model);
  }
};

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

const isDailyQuotaExhausted = (err: unknown): boolean => {
  const msg = getErrorReason(err);
  return msg.includes("PerDay") || /"quotaValue"\s*:\s*"0"/.test(msg);
};

const waitMs = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const resolveConfig = (options?: GenAiClientOptions) => ({
  model: options?.model || process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
  apiKey: options?.apiKey !== undefined ? options.apiKey : process.env.GEMINI_API_KEY?.trim(),
  timeoutMs: options?.timeoutMs ?? 60000,
});

async function callWithModelCascade(
  ai: GenAiLike, primaryModel: string, contents: string,
  systemInstruction: string, responseSchema: Schema, parentSignal: AbortSignal, allowCascade: boolean,
): Promise<{ text: string; usedModel: string }> {
  const passes = allowCascade ? 5 : 1;
  let lastErr: unknown;
  for (let pass = 0; pass < passes; pass++) {
    const ordered = allowCascade
      ? [primaryModel, ...modelOrder.filter((m) => m !== primaryModel)].filter((m) => !unavailableModels.has(m))
      : [primaryModel];
    const candidates = ordered.length > 0 ? ordered : [LIVE_FALLBACK_MODELS[0]];
    for (const candidate of candidates) {
      if (parentSignal.aborted) break;
      const attemptCtrl = new AbortController();
      const onParentAbort = () => attemptCtrl.abort();
      parentSignal.addEventListener("abort", onParentAbort, { once: true });
      const attemptTimer = allowCascade ? setTimeout(() => attemptCtrl.abort(), 11000) : null;
      try {
        const res = await ai.models.generateContent({
          model: candidate, contents,
          config: { systemInstruction, temperature: 0.2, responseMimeType: "application/json", responseSchema, abortSignal: attemptCtrl.signal },
        });
        if (allowCascade) promoteModel(candidate);
        return { text: res.text ?? "", usedModel: candidate };
      } catch (err) {
        lastErr = err;
        const code = getHttpCode(err);
        const isTimeout = err instanceof Error && err.name === "AbortError" && !parentSignal.aborted;
        if (allowCascade && (code === 404 || (code === 429 && isDailyQuotaExhausted(err)))) {
          unavailableModels.add(candidate);
        } else if (allowCascade && (isTimeout || code === 429 || code === 503)) {
          demoteModel(candidate);
        }
        if (!allowCascade || (!isTimeout && code !== 404 && code !== 429 && code !== 503)) throw err;
        if (!parentSignal.aborted && (code === 429 || code === 503)) await waitMs(Math.min(2500, 900 * (pass + 1)));
      } finally {
        if (attemptTimer) clearTimeout(attemptTimer);
        parentSignal.removeEventListener("abort", onParentAbort);
      }
    }
    if (parentSignal.aborted) break;
    if (pass < passes - 1 && allowCascade) await waitMs(2000);
  }
  throw lastErr;
}

export async function generateGroundedAdvisory(
  snapshot: AirQualitySnapshot, profile: UserProfile, options?: GenAiClientOptions,
): Promise<AdvisoryResponse> {
  const { model, apiKey, timeoutMs } = resolveConfig(options);
  if (!apiKey && !options?.client) {
    logger.warn("gemini_advisory_fallback", { pincode: snapshot.pincode, reason: "GEMINI_API_KEY missing" });
    return buildDeterministicAdvisory(snapshot, profile, model, "GEMINI_API_KEY missing");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const ai = options?.client ?? new GoogleGenAI({ apiKey });
    const { text, usedModel } = await callWithModelCascade(
      ai, model, buildXmlContext(snapshot, profile), getAdvisoryInstruction(profile),
      ADVISORY_RESPONSE_SCHEMA, controller.signal, !options?.client,
    );
    const payload = AdvisoryPayloadSchema.parse(JSON.parse(text));
    if (!profile.hasAirPurifier && (/\b(hepa|air purifier)\b/i.test(JSON.stringify(payload)) || payload.indoorHacks.some((h) => h.costTag === "uses_existing_hepa"))) {
      throw new Error("Purifier constraint violated for hasAirPurifier=false profile");
    }
    return { ...payload, meta: { mode: "live_gemini", model: usedModel } };
  } catch (err) {
    const reason = getErrorReason(err);
    logger.warn("gemini_advisory_fallback", { pincode: snapshot.pincode, model, error: reason });
    return buildDeterministicAdvisory(snapshot, profile, model, reason);
  } finally {
    clearTimeout(timer);
  }
}

export async function generateGroundedChat(
  snapshot: AirQualitySnapshot, profile: UserProfile,
  history: ReadonlyArray<{ role: "user" | "assistant"; content: string }>,
  message: string, options?: GenAiClientOptions,
): Promise<ChatResponse> {
  const { model, apiKey, timeoutMs } = resolveConfig(options);
  const cleanMsg = scrubPii(message);
  if (!apiKey && !options?.client) {
    logger.warn("gemini_chat_fallback", { pincode: snapshot.pincode, reason: "GEMINI_API_KEY missing" });
    return buildDeterministicChatReply(snapshot, profile, cleanMsg, model, "GEMINI_API_KEY missing");
  }
  const cleanHistory = history.slice(-6).map((t) => `${t.role.toUpperCase()}: ${scrubPii(t.content)}`).join("\n");
  const contents = [buildXmlContext(snapshot, profile), cleanHistory ? `<chat_history>\n${cleanHistory}\n</chat_history>` : "", `<user_question>${cleanMsg}</user_question>`].filter(Boolean).join("\n");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const ai = options?.client ?? new GoogleGenAI({ apiKey });
    const { text, usedModel } = await callWithModelCascade(
      ai, model, contents, getChatInstruction(profile), CHAT_RESPONSE_SCHEMA, controller.signal, !options?.client,
    );
    const payload = ChatPayloadSchema.parse(JSON.parse(text));
    return { ...payload, meta: { mode: "live_gemini", model: usedModel } };
  } catch (err) {
    const reason = getErrorReason(err);
    logger.warn("gemini_chat_fallback", { pincode: snapshot.pincode, model, error: reason });
    return buildDeterministicChatReply(snapshot, profile, cleanMsg, model, reason);
  } finally {
    clearTimeout(timer);
  }
}
