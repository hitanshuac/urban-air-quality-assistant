import { getDb, type AirwatchDb, type ApiEventLogRow } from "@/lib/db";
import { logger, redactUrl } from "@/lib/logger";

const MAX_EVENT_TEXT_LENGTH = 240;

/** Zero-PII operational telemetry record stored in `api_event_logs`. */
export interface RecordApiEventInput {
  route: "/api/air-quality" | "/api/advisory" | "/api/chat";
  httpStatus: number;
  durationMs: number;
  pincode?: string | null;
  aiMode?: "live_gemini" | "deterministic_fallback" | null;
  model?: string | null;
  fallbackReason?: string | null;
  errorCode?: string | null;
  db?: AirwatchDb;
}

function sanitizeEventText(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const redacted = redactUrl(raw)
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]")
    .replace(/(?:\+91[\s-]?)?[6-9]\d{9}\b/g, "[REDACTED_PHONE]")
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, "[REDACTED_ID]")
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[REDACTED_IP]");
  return redacted.slice(0, MAX_EVENT_TEXT_LENGTH);
}

function resolveOutcome(httpStatus: number, aiMode?: string | null): "OK" | "FALLBACK" | "RATE_LIMITED" | "CLIENT_ERROR" | "ERROR" {
  if (httpStatus >= 500) return "ERROR";
  if (httpStatus === 429) return "RATE_LIMITED";
  if (httpStatus >= 400) return "CLIENT_ERROR";
  if (aiMode === "deterministic_fallback") return "FALLBACK";
  return "OK";
}

/** Emits structured operational logs and persists redacted API telemetry to SQLite. */
export function recordApiEvent(input: RecordApiEventInput): void {
  const createdAtIso = new Date().toISOString();
  const durationMs = Math.max(0, Math.round(input.durationMs));
  const cleanPin = input.pincode && /^[1-9][0-9]{5}$/.test(input.pincode) ? input.pincode : null;
  const fallbackReason = sanitizeEventText(input.fallbackReason);
  const errorCode = sanitizeEventText(input.errorCode);
  const outcome = resolveOutcome(input.httpStatus, input.aiMode);

  const logMeta = {
    route: input.route,
    httpStatus: input.httpStatus,
    durationMs,
    outcome,
    pincode: cleanPin ?? undefined,
    aiMode: input.aiMode ?? undefined,
    model: input.model ?? undefined,
    fallbackReason: fallbackReason ?? undefined,
    errorCode: errorCode ?? undefined,
  };

  if (outcome === "ERROR") {
    logger.error("api_request", logMeta);
  } else if (outcome !== "OK") {
    logger.warn("api_request", logMeta);
  } else {
    logger.info("api_request", logMeta);
  }

  try {
    const db = input.db ?? getDb();
    db.insertApiEventLog({
      createdAtIso,
      route: input.route,
      httpStatus: input.httpStatus,
      durationMs,
      pincode: cleanPin,
      aiMode: input.aiMode ?? null,
      model: input.model ?? null,
      fallbackReason,
      errorCode,
    });
  } catch (err) {
    logger.warn("api_event_log_write_failed", {
      route: input.route,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/** Queries the most recent Zero-PII API event rows for server-side audit checks. */
export function getRecentApiEvents(limit = 50, db?: AirwatchDb): ApiEventLogRow[] {
  return (db ?? getDb()).getRecentApiEventLogs(limit);
}

