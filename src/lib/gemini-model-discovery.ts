import {
  rankDiscoveredGeminiModels,
  type DiscoveredModelInfo,
} from "@/lib/gemini-model-ranking";
import { logger } from "@/lib/logger";

export { rankDiscoveredGeminiModels, type DiscoveredModelInfo };

/** Minimal client contract required to list available Gemini models at runtime. */
export interface ModelDiscoveryClient {
  models: {
    list?: (params?: {
      config?: { pageSize?: number; abortSignal?: AbortSignal };
    }) => Promise<AsyncIterable<DiscoveredModelInfo>>;
  };
}

const MODEL_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const DEMOTION_TTL_MS = 2 * 60 * 1000;
const DISCOVERY_TIMEOUT_MS = 4000;
const MAX_CATALOG_SCAN = 200;
const CATALOG_PAGE_SIZE = 100;

let cachedModels: string[] | null = null;
let cacheExpiresAt = 0;
const unavailableModels = new Set<string>();
const runtimeBoostScore = new Map<string, number>();
const demotedUntil = new Map<string, number>();

/** Returns true if any discovered model has succeeded and remains available. */
export function hasPromotedModel(): boolean {
  for (const id of runtimeBoostScore.keys()) {
    if (!unavailableModels.has(id)) return true;
  }
  return false;
}

/** Returns true when `modelId` has not been permanently evicted for this process. */
export function isModelAvailable(modelId: string): boolean {
  return !unavailableModels.has(modelId);
}

/** Evicts `modelId` from future discovery candidate lists (e.g., on 404 or zero daily quota). */
export function markModelUnavailable(modelId: string): void {
  unavailableModels.add(modelId);
  demotedUntil.delete(modelId);
}

/** Records a successful response from `modelId` so subsequent requests prioritize it. */
export function promoteDiscoveredModel(modelId: string): void {
  demotedUntil.delete(modelId);
  runtimeBoostScore.set(modelId, Date.now());
}

/** Temporarily demotes `modelId` for 2 minutes after a transient 429/503/timeout. */
export function demoteDiscoveredModel(modelId: string): void {
  runtimeBoostScore.delete(modelId);
  demotedUntil.set(modelId, Date.now() + DEMOTION_TTL_MS);
}

/** Determines whether an upstream HTTP error justifies permanent model eviction. */
export function shouldEvictModel(httpCode: number | undefined, errorMsg: string): boolean {
  if (httpCode === 404) return true;
  if (httpCode === 429) {
    return errorMsg.includes("PerDay") || /"quotaValue"\s*:\s*"0"/.test(errorMsg);
  }
  if (httpCode === 400 && !errorMsg.includes("API_KEY_INVALID")) {
    return /(unsupported|schema|responseSchema|temperature|not supported for this model|unknown model)/i.test(errorMsg);
  }
  return false;
}

/** Clears cached model lists and runtime health state (for unit tests only). */
export function resetModelDiscoveryForTests(): void {
  cachedModels = null;
  cacheExpiresAt = 0;
  unavailableModels.clear();
  runtimeBoostScore.clear();
  demotedUntil.clear();
}

/**
 * Discovers, caches (6h TTL), and orders runtime Gemini candidate models using
 * `ai.models.list()`, honoring optional `GEMINI_MODEL` overrides and runtime health.
 */
export async function getDynamicCandidateModels(
  ai: ModelDiscoveryClient,
  optionalOverrideModel?: string,
  options?: { bypassCache?: boolean; parentSignal?: AbortSignal },
): Promise<string[]> {
  const override = optionalOverrideModel?.trim();
  const now = Date.now();
  let discovered: string[] = [];

  if (!options?.bypassCache && cachedModels && now < cacheExpiresAt) {
    discovered = cachedModels;
  } else if (typeof ai.models.list === "function") {
    const ac = new AbortController();
    const onAbort = () => ac.abort();
    options?.parentSignal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => ac.abort(), DISCOVERY_TIMEOUT_MS);
    try {
      const pager = await ai.models.list({ config: { pageSize: CATALOG_PAGE_SIZE, abortSignal: ac.signal } });
      const raw: DiscoveredModelInfo[] = [];
      for await (const m of pager) {
        raw.push(m);
        if (raw.length >= MAX_CATALOG_SCAN) break;
      }
      discovered = rankDiscoveredGeminiModels(raw);
      if (!options?.bypassCache && discovered.length > 0) {
        cachedModels = discovered;
        cacheExpiresAt = Date.now() + MODEL_CACHE_TTL_MS;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn("gemini_model_discovery_failed", { error: msg });
      discovered = [];
    } finally {
      clearTimeout(timer);
      options?.parentSignal?.removeEventListener("abort", onAbort);
    }
  }

  const ordered: string[] = [];
  if (override && !unavailableModels.has(override)) ordered.push(override);

  const promoted: string[] = [];
  const healthy: string[] = [];
  const demoted: string[] = [];
  for (const id of discovered) {
    if (unavailableModels.has(id) || id === override) continue;
    if (runtimeBoostScore.has(id)) {
      promoted.push(id);
    } else if ((demotedUntil.get(id) ?? 0) > now) {
      demoted.push(id);
    } else {
      healthy.push(id);
    }
  }
  promoted.sort((a, b) => (runtimeBoostScore.get(b) ?? 0) - (runtimeBoostScore.get(a) ?? 0));
  ordered.push(...promoted, ...healthy, ...demoted);

  return ordered;
}
