---
name: gemini-model-discovery
description: Repo rule enforcing zero hardcoded Gemini model IDs. Requires dynamic runtime model discovery via @google/genai ai.models.list(), capability filtering, version/latency ranking, 6h TTL caching, and runtime eviction.
---

# Zero-Hardcoded Dynamic Gemini Model Discovery

## Mandatory Repo Rules
1. **NEVER hardcode Gemini model IDs or static fallback arrays** anywhere in `src/` or `.env.example`.
2. **Optional Override Only:** Leave `GEMINI_MODEL=` blank by default in `.env.example`. If set by an operator, treat it strictly as a first-try preference that still undergoes runtime eviction on `404`/`429`.
3. **Dynamic Catalog Discovery:** Resolve candidates at runtime via `@google/genai` `ai.models.list()` (`config: { pageSize: 50, abortSignal }`), filtering strictly for:
   - `"generateContent"` inside `model.supportedActions`.
   - Versioned general Gemini IDs stripping `models/` prefix (`^gemini-(\d+)(?:\.(\d+))?-([a-z0-9-]+)$`).
   - Exclusion of specialized, non-text, or experimental endpoints: `embedding`, `imagen`, `veo`, `lyria`, `tts`, `audio`, `transcribe`, `robotics`, `computer-use`, `live`, `deep-research`, `decision`, `gemma`, `customtools`, `-exp`, `antigravity`, `nano-banana`, `-image`, `omni`.
4. **Dynamic Version & Latency Ranking:**
   - Rank low-latency interactive tiers (`flash-lite`, `hydrogen`, `flash`, `argon`) ahead of heavier reasoning tiers (`pro`, `neon`, `carbon`), breaking ties by descending `major.minor` version.
   - Promote healthy fast responders dynamically per process; demote transient `503`/timeouts.
5. **Caching, Eviction & Structured Output Compatibility:**
   - Cache discovered lists in memory with a **6-hour TTL**.
   - Runtime-evict (`unavailableModels`) on HTTP `404`, daily `429` (`PerDay` / `limit: 0`), or unsupported model/schema `400` (never evict valid models on `API_KEY_INVALID`).
   - Omit deprecated `temperature`, `topP`, `topK`, `frequencyPenalty`, and `presencePenalty` on `generateContent` JSON schema requests.
   - If `ai.models.list()` fails transiently and no override succeeds, log via `logger.warn` and fall back honestly to `deterministic_fallback` (`meta.mode`).

