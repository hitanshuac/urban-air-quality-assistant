import { createHash, randomBytes } from "node:crypto";

export const DEFAULT_GENAI_LIMIT = 30;
export const DEFAULT_GENAI_WINDOW_MS = 60_000;
const MAX_TRACKED_KEYS = 2000;
const PROCESS_SALT = randomBytes(16).toString("hex");
const windowHits = new Map<string, number[]>();

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function hashClientKey(route: string, clientIp: string): string {
  const digest = createHash("sha256").update(`${clientIp}:${PROCESS_SALT}`).digest("hex").slice(0, 32);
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

export function checkRateLimit(
  route: string,
  clientIp: string,
  options?: { limit?: number; windowMs?: number; nowMs?: number },
): RateLimitDecision {
  const limit = Math.max(1, options?.limit ?? DEFAULT_GENAI_LIMIT);
  const windowMs = Math.max(1000, options?.windowMs ?? DEFAULT_GENAI_WINDOW_MS);
  const nowMs = options?.nowMs ?? Date.now();
  const cutoff = nowMs - windowMs;
  const key = hashClientKey(route, clientIp);

  if (windowHits.size >= MAX_TRACKED_KEYS && !windowHits.has(key)) pruneExpiredKeys(cutoff);

  const active = (windowHits.get(key) ?? []).filter((ts) => ts > cutoff);
  if (active.length >= limit) {
    windowHits.set(key, active);
    const retryAfterMs = Math.max(1000, active[0] + windowMs - nowMs);
    return { allowed: false, remaining: 0, retryAfterSec: Math.ceil(retryAfterMs / 1000) };
  }

  active.push(nowMs);
  windowHits.delete(key);
  windowHits.set(key, active);
  return { allowed: true, remaining: Math.max(0, limit - active.length), retryAfterSec: 0 };
}

export function resetRateLimitStore(): void {
  windowHits.clear();
}
