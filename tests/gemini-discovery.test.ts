import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  demoteDiscoveredModel,
  getDynamicCandidateModels,
  hasPromotedModel,
  isModelAvailable,
  markModelUnavailable,
  promoteDiscoveredModel,
  rankDiscoveredGeminiModels,
  resetModelDiscoveryForTests,
  shouldEvictModel,
  type DiscoveredModelInfo,
} from "@/lib/gemini-model-discovery";

describe("Dynamic Gemini Model Discovery", () => {
  beforeEach(() => {
    resetModelDiscoveryForTests();
  });

  it("excludes specialized non-JSON models and ranks newest low-latency Flash/Hydrogen tiers ahead dynamically", () => {
    const catalog: DiscoveredModelInfo[] = [
      { name: "models/gemini-embedding-001", supportedActions: ["embedContent"] },
      { name: "models/gemini-3.8-flash-tts", supportedActions: ["generateContent"] },
      { name: "models/gemini-robotics-er-1.5", supportedActions: ["generateContent"] },
      { name: "models/gemini-2.5-flash", supportedActions: ["generateContent"] },
      { name: "models/gemini-4-carbon", supportedActions: ["generateContent"] },
      { name: "models/gemini-3.5-flash-lite", supportedActions: ["generateContent"] },
      { name: "models/gemini-3.8-flash", supportedActions: ["generateContent"] },
      { name: "models/gemini-4-hydrogen", supportedActions: ["generateContent"] },
      { name: "models/gemini-nano-banana-2.1", supportedActions: ["generateContent"] },
      { name: "models/antigravity-preview-09-2026", supportedActions: ["generateContent"] },
    ];

    const ranked = rankDiscoveredGeminiModels(catalog);
    expect(ranked).toEqual([
      "gemini-4-hydrogen",
      "gemini-3.8-flash",
      "gemini-3.5-flash-lite",
      "gemini-2.5-flash",
      "gemini-4-carbon",
    ]);
  });

  it("caches models.list() for 6h and evicts runtime 404 / daily-429 models while preserving valid overrides", async () => {
    const listSpy = vi.fn(async () => ({
      async *[Symbol.asyncIterator]() {
        yield { name: "models/gemini-4-hydrogen", supportedActions: ["generateContent"] };
        yield { name: "models/gemini-3.5-flash-lite", supportedActions: ["generateContent"] };
        yield { name: "models/gemini-4-carbon", supportedActions: ["generateContent"] };
      },
    }));

    const first = await getDynamicCandidateModels({ models: { list: listSpy } }, "gemini-4-argon");
    expect(first).toEqual(["gemini-4-argon", "gemini-4-hydrogen", "gemini-3.5-flash-lite", "gemini-4-carbon"]);
    expect(listSpy).toHaveBeenCalledTimes(1);

    // 2nd call hits 6h in-memory TTL cache
    const cached = await getDynamicCandidateModels({ models: { list: listSpy } });
    expect(listSpy).toHaveBeenCalledTimes(1);
    expect(cached).toEqual(["gemini-4-hydrogen", "gemini-3.5-flash-lite", "gemini-4-carbon"]);

    // Runtime eviction on 404 and daily 429 (while API_KEY_INVALID 400 does NOT evict)
    expect(shouldEvictModel(404, "NOT_FOUND")).toBe(true);
    expect(shouldEvictModel(429, "GenerateRequestsPerDayPerProjectPerModel")).toBe(true);
    expect(shouldEvictModel(400, "API_KEY_INVALID")).toBe(false);

    markModelUnavailable("gemini-4-argon");
    markModelUnavailable("gemini-4-hydrogen");
    promoteDiscoveredModel("gemini-3.5-flash-lite");

    const afterEvict = await getDynamicCandidateModels({ models: { list: listSpy } }, "gemini-4-argon");
    expect(afterEvict).toEqual(["gemini-3.5-flash-lite", "gemini-4-carbon"]);
  });

  it("handles models.list() transient failure honestly by returning [] without hardcoded fallback IDs", async () => {
    const failingList = vi.fn(async () => {
      throw new Error("Upstream discovery unreachable");
    });
    const candidates = await getDynamicCandidateModels({ models: { list: failingList } });
    expect(candidates).toEqual([]);
  });

  it("contains zero hardcoded gemini-2.*/3.*/4.* model IDs inside src/lib/", () => {
    const libDir = path.join(process.cwd(), "src", "lib");
    const files = fs.readdirSync(libDir).filter((f) => f.endsWith(".ts"));
    const matches: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(path.join(libDir, file), "utf8");
      const found = content.match(/\bgemini-[234](?:\.\d+)?-[a-z0-9-]+/gi);
      if (found) matches.push(`${file}: ${found.join(", ")}`);
    }
    expect(matches).toEqual([]);
  });

  it("ranks stable GA models ahead of preview models and pushes demoted models behind healthy ones", async () => {
    const ranked = rankDiscoveredGeminiModels([
      { name: "models/gemini-3.8-flash-preview", supportedActions: ["generateContent"] },
      { name: "models/gemini-3.5-flash-thinking", supportedActions: ["generateContent"] },
      { name: "models/gemini-3.1-flash-lite", supportedActions: ["generateContent"] },
    ]);
    expect(ranked).toEqual(["gemini-3.1-flash-lite", "gemini-3.8-flash-preview"]);

    const listSpy = vi.fn(async () => ({
      async *[Symbol.asyncIterator]() {
        yield { name: "models/gemini-4-hydrogen", supportedActions: ["generateContent"] };
        yield { name: "models/gemini-3.5-flash-lite", supportedActions: ["generateContent"] };
      },
    }));

    const initial = await getDynamicCandidateModels({ models: { list: listSpy } });
    expect(initial).toEqual(["gemini-4-hydrogen", "gemini-3.5-flash-lite"]);

    demoteDiscoveredModel("gemini-4-hydrogen");
    const afterDemote = await getDynamicCandidateModels({ models: { list: listSpy } });
    expect(afterDemote).toEqual(["gemini-3.5-flash-lite", "gemini-4-hydrogen"]);

    expect(hasPromotedModel()).toBe(false);
    promoteDiscoveredModel("gemini-3.5-flash-lite");
    expect(hasPromotedModel()).toBe(true);
    expect(isModelAvailable("gemini-3.5-flash-lite")).toBe(true);
    markModelUnavailable("gemini-3.5-flash-lite");
    expect(isModelAvailable("gemini-3.5-flash-lite")).toBe(false);
  });
});

