import { createHash, randomBytes } from "node:crypto";

/** Default sliding-window GenAI request quota per client IP per minute. */
export const DEFAULT_GENAI_LIMIT = 30;
/** Default sliding-window duration in milliseconds (1 minute). */
export const DEFAULT_GENAI_WINDOW_MS = 60_000;
const MAX_TRACKED_KEYS = 2000;
const MIN_WINDOW_MS = 1000;
const MS_PER_SECOND = 1000;
const SALT_BYTES = 16;
const HASH_PREFIX_LEN = 32;
const PROCESS_SALT = randomBytes(SALT_BYTES).toString("hex");
const windowHits = new Map<string, number[]>();

/** Sliding-window rate-limiter decision returned to API routes. */
export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

/** Extracts the caller IP header for transient salted hashing (never stored in SQLite/logs). */
export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function hashClientKey(route: string, clientIp: string): string {
  const digest = createHash("sha256")
    .update(`${clientIp}:${PROCESS_SALT}`)
    .digest("hex")
    .slice(0, HASH_PREFIX_LEN);
  return `${route}:${digest}`;
}

function pruneExpiredKeys(cutoffMs: number): void {
  for (const [key, timestamps] of windowHits.entries()) {
    const active = timestamps.filter((t) => t > cutoffMs);
    if (active.length === 0) windowHits.delete(key);
    else if (active.length !== timestamps.length) windowHits.set(key, active);
  }
  while (windowHits.size >= MAX_TRACKED_KEYS) {
    const oldestKey = windowHits.keys().next().value;
    if (!oldestKey) break;
    windowHits.delete(oldestKey);
  }
}

/** Evaluates and records a sliding-window rate-limit hit using a process-salted IP hash. */
export function checkRateLimit(
  route: string,
  clientIp: string,
  options?: { limit?: number; windowMs?: number; nowMs?: number },
): RateLimitDecision {
  const limit = Math.max(1, options?.limit ?? DEFAULT_GENAI_LIMIT);
  const windowMs = Math.max(MIN_WINDOW_MS, options?.windowMs ?? DEFAULT_GENAI_WINDOW_MS);
  const nowMs = options?.nowMs ?? Date.now();
  const cutoff = nowMs - windowMs;
  const key = hashClientKey(route, clientIp);

  if (windowHits.size >= MAX_TRACKED_KEYS && !windowHits.has(key)) pruneExpiredKeys(cutoff);

  const active = (windowHits.get(key) ?? []).filter((ts) => ts > cutoff);
  if (active.length >= limit) {
    windowHits.set(key, active);
    const retryAfterMs = Math.max(MIN_WINDOW_MS, active[0] + windowMs - nowMs);
    return { allowed: false, remaining: 0, retryAfterSec: Math.ceil(retryAfterMs / MS_PER_SECOND) };
  }

  active.push(nowMs);
  windowHits.delete(key);
  windowHits.set(key, active);
  return { allowed: true, remaining: Math.max(0, limit - active.length), retryAfterSec: 0 };
}

/** Clears the in-memory sliding-window store (for unit tests only). */
export function resetRateLimitStore(): void {
  windowHits.clear();
}
