type LogLevel = "info" | "warn" | "error";
type LogMetaValue = string | number | boolean | null | undefined | readonly string[];

const SENSITIVE_KEY_PATTERN = /(token|key|secret|authorization)/i;
const GOOGLE_KEY_PATTERN = /AIza[0-9A-Za-z_-]{20,}/g;

/** Masks query tokens, API keys, and Google AI credentials inside URLs before logging. */
export function redactUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    for (const param of Array.from(parsed.searchParams.keys())) {
      if (SENSITIVE_KEY_PATTERN.test(param)) {
        parsed.searchParams.set(param, "[REDACTED]");
      }
    }
    return parsed.toString();
  } catch {
    return rawUrl
      .replace(/([?&](?:token|key|api_key)=)[^&\s]+/gi, "$1[REDACTED]")
      .replace(GOOGLE_KEY_PATTERN, "[REDACTED]");
  }
}

function sanitizeString(value: string): string {
  return value
    .replace(/([?&](?:token|key|api_key)=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(GOOGLE_KEY_PATTERN, "[REDACTED]");
}

function sanitizeMeta(meta?: Record<string, LogMetaValue>): Record<string, unknown> {
  if (!meta) return {};
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (v === undefined) continue;
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      cleaned[k] = "[REDACTED]";
    } else if (typeof v === "string") {
      cleaned[k] = sanitizeString(v);
    } else {
      cleaned[k] = v;
    }
  }
  return cleaned;
}

function emit(level: LogLevel, event: string, meta?: Record<string, LogMetaValue>): void {
  const payload = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...sanitizeMeta(meta),
  });
  if (level === "error") {
    console.error(payload);
  } else if (level === "warn") {
    console.warn(payload);
  } else {
    console.info(payload);
  }
}

/** Structured JSON server logger that redacts secret keys, tokens, and URLs. */
export const logger = {
  info: (event: string, meta?: Record<string, LogMetaValue>) => emit("info", event, meta),
  warn: (event: string, meta?: Record<string, LogMetaValue>) => emit("warn", event, meta),
  error: (event: string, meta?: Record<string, LogMetaValue>) => emit("error", event, meta),
};

