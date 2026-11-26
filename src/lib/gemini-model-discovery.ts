import { logger } from "@/lib/logger";

export interface DiscoveredModelInfo {
  name?: string;
  supportedActions?: string[];
  displayName?: string;
}

export interface ModelDiscoveryClient {
  models: {
    list?: (params?: {
      config?: { pageSize?: number; abortSignal?: AbortSignal };
    }) => Promise<AsyncIterable<DiscoveredModelInfo>>;
  };
}

const EXCLUDED_MODEL_RE =
  /(embedding|imagen|veo|lyria|tts|audio|transcribe|robotics|computer-use|live|deep-research|decision|gemma|customtools|-exp|-thinking|antigravity|nano-banana|-image|omni)/i;
const PREVIEW_MODEL_RE = /(-preview|-latest)\b/i;
const VERSIONED_GEMINI_RE = /^gemini-(\d+)(?:\.(\d+))?-([a-z0-9-]+)$/i;
const MODEL_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const DEMOTION_TTL_MS = 2 * 60 * 1000;
const DISCOVERY_TIMEOUT_MS = 4000;
const MAX_CATALOG_SCAN = 200;

let cachedModels: string[] | null = null;
let cacheExpiresAt = 0;
const unavailableModels = new Set<string>();
const runtimeBoostScore = new Map<string, number>();
const demotedUntil = new Map<string, number>();

interface ParsedCandidate {
  id: string;
  tierGroup: number;
  isPreview: number;
  versionScore: number;
  subTierWeight: number;
}

function parseCandidate(rawName: string): ParsedCandidate | null {
  const id = rawName.replace(/^models\//, "").trim();
  if (!id || EXCLUDED_MODEL_RE.test(id)) return null;
  const match = VERSIONED_GEMINI_RE.exec(id);
  if (!match) return null;

  const major = Number(match[1]);
  const minor = match[2] ? Number(match[2]) : 0;
  const variant = match[3].toLowerCase();

  let tierGroup = 2;
  let subTierWeight = 0;
  if (variant.includes("flash-lite")) {
    tierGroup = 1;
    subTierWeight = 4;
  } else if (variant.includes("hydrogen")) {
    tierGroup = 1;
    subTierWeight = 3;
  } else if (variant.includes("flash")) {
    tierGroup = 1;
    subTierWeight = 2;
  } else if (variant.includes("argon")) {
    tierGroup = 1;
    subTierWeight = 1;
  } else if (variant.includes("pro") || variant.includes("neon") || variant.includes("carbon")) {
    tierGroup = 2;
  }

  return {
    id,
    tierGroup,
    isPreview: PREVIEW_MODEL_RE.test(id) ? 1 : 0,
    versionScore: major * 1000 + minor,
    subTierWeight,
  };
}

export function rankDiscoveredGeminiModels(models: readonly DiscoveredModelInfo[]): string[] {
  const parsed: ParsedCandidate[] = [];
  const seen = new Set<string>();

  for (const model of models) {
    if (!model.name) continue;
    if (Array.isArray(model.supportedActions) && !model.supportedActions.includes("generateContent")) {
      continue;
    }
    const candidate = parseCandidate(model.name);
    if (!candidate || seen.has(candidate.id)) continue;
    seen.add(candidate.id);
    parsed.push(candidate);
  }

  parsed.sort((a, b) => {
    if (a.tierGroup !== b.tierGroup) return a.tierGroup - b.tierGroup;
    if (a.isPreview !== b.isPreview) return a.isPreview - b.isPreview;
    if (b.versionScore !== a.versionScore) return b.versionScore - a.versionScore;
    return b.subTierWeight - a.subTierWeight;
  });

  return parsed.map((p) => p.id);
}

export function hasPromotedModel(): boolean {
  for (const id of runtimeBoostScore.keys()) {
    if (!unavailableModels.has(id)) return true;
  }
  return false;
}

export function isModelAvailable(modelId: string): boolean {
  return !unavailableModels.has(modelId);
}

export function markModelUnavailable(modelId: string): void {
  unavailableModels.add(modelId);
  demotedUntil.delete(modelId);
}

export function promoteDiscoveredModel(modelId: string): void {
  demotedUntil.delete(modelId);
  runtimeBoostScore.set(modelId, Date.now());
}

export function demoteDiscoveredModel(modelId: string): void {
  runtimeBoostScore.delete(modelId);
  demotedUntil.set(modelId, Date.now() + DEMOTION_TTL_MS);
}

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

export function resetModelDiscoveryForTests(): void {
  cachedModels = null;
  cacheExpiresAt = 0;
  unavailableModels.clear();
  runtimeBoostScore.clear();
  demotedUntil.clear();
}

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
      const pager = await ai.models.list({ config: { pageSize: 100, abortSignal: ac.signal } });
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
