import { GoogleGenAI } from "@google/genai";
import { buildDeterministicAdvisory, buildDeterministicChatReply } from "@/lib/deterministic-advisory";
import { callGeminiJson, getGeminiErrorReason, type GenAiLike } from "@/lib/gemini-cascade";
import {
  ADVISORY_RESPONSE_SCHEMA,
  buildXmlContext,
  CHAT_RESPONSE_SCHEMA,
  getAdvisoryInstruction,
  getChatInstruction,
} from "@/lib/gemini-prompts";
import { logger } from "@/lib/logger";
import { sanitizeAdvisoryPayload, sanitizeChatPayload } from "@/lib/output-hygiene";
import {
  AdvisoryPayloadSchema,
  ChatPayloadSchema,
  type AdvisoryResponse,
  type AirQualitySnapshot,
  type ChatResponse,
  type UserProfile,
} from "@/lib/schemas";

const DEFAULT_GEMINI_TIMEOUT_MS = 30_000;
const MAX_CHAT_HISTORY_TURNS = 6;

export type { GenAiLike };

/** Optional overrides for server-side Gemini advisory and chat generation. */
export interface GenAiClientOptions {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  client?: GenAiLike;
}

/** Redacts email addresses, Indian phone numbers, and 12-digit ID numbers before LLM/log use. */
export function scrubPii(input: string): string {
  return input
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]")
    .replace(/(?:\+91[\s-]?)?[6-9]\d{9}\b/g, "[REDACTED_PHONE]")
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, "[REDACTED_ID]");
}

const resolveConfig = (options?: GenAiClientOptions) => ({
  overrideModel: options?.model?.trim() || process.env.GEMINI_MODEL?.trim() || undefined,
  apiKey: options?.apiKey !== undefined ? options.apiKey : process.env.GEMINI_API_KEY?.trim(),
  timeoutMs: options?.timeoutMs ?? DEFAULT_GEMINI_TIMEOUT_MS,
});

/**
 * Generates schema-enforced daily routine and indoor mitigation guidance grounded strictly
 * in `snapshot` and `profile`, falling back honestly to deterministic CPCB guidance on failure.
 */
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
    const parsed = AdvisoryPayloadSchema.parse(JSON.parse(text));
    const payload = AdvisoryPayloadSchema.parse(sanitizeAdvisoryPayload(parsed));
    if (
      !profile.hasAirPurifier &&
      (/\b(hepa|air purifier)\b/i.test(JSON.stringify(payload)) ||
        payload.indoorHacks.some((h) => h.costTag === "uses_existing_hepa"))
    ) {
      throw new Error("Purifier constraint violated for hasAirPurifier=false profile");
    }
    return { ...payload, meta: { mode: "live_gemini", model: usedModel } };
  } catch (err) {
    const reason = getGeminiErrorReason(err);
    logger.warn("gemini_advisory_fallback", { pincode: snapshot.pincode, model: fallbackModelLabel, error: reason });
    return buildDeterministicAdvisory(snapshot, profile, fallbackModelLabel, reason);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Generates a grounded English/Hinglish/Hindi chat answer strictly citing numbers present
 * inside `snapshot`, `profile`, and deterministic simulator baselines.
 */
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
  const cleanHistory = history.slice(-MAX_CHAT_HISTORY_TURNS).map((t) => `${t.role.toUpperCase()}: ${scrubPii(t.content)}`).join("\n");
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
    const parsed = ChatPayloadSchema.parse(JSON.parse(text));
    const payload = ChatPayloadSchema.parse(sanitizeChatPayload(parsed));
    return { ...payload, meta: { mode: "live_gemini", model: usedModel } };
  } catch (err) {
    const reason = getGeminiErrorReason(err);
    logger.warn("gemini_chat_fallback", { pincode: snapshot.pincode, model: fallbackModelLabel, error: reason });
    return buildDeterministicChatReply(snapshot, profile, cleanMsg, fallbackModelLabel, reason);
  } finally {
    clearTimeout(timer);
  }
}
