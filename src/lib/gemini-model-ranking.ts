/** Raw model metadata entry returned by `@google/genai` `ai.models.list()`. */
export interface DiscoveredModelInfo {
  name?: string;
  supportedActions?: string[];
  displayName?: string;
}

const EXCLUDED_MODEL_RE =
  /(embedding|imagen|veo|lyria|tts|audio|transcribe|robotics|computer-use|live|deep-research|decision|gemma|customtools|-exp|-thinking|antigravity|nano-banana|-image|omni)/i;
const PREVIEW_MODEL_RE = /(-preview|-latest)\b/i;
const VERSIONED_GEMINI_RE = /^gemini-(\d+)(?:\.(\d+))?-([a-z0-9-]+)$/i;
const VERSION_MAJOR_MULTIPLIER = 1000;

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
    versionScore: major * VERSION_MAJOR_MULTIPLIER + minor,
    subTierWeight,
  };
}

/**
 * Filters discovered models to text `generateContent` candidates and ranks them by
 * low-latency Flash tier first, GA stability over preview, newest version, and variant weight.
 */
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
