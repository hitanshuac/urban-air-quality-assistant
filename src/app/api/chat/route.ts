import { NextRequest, NextResponse } from "next/server";
import { recordApiEvent } from "@/lib/event-log";
import { generateGroundedChat, scrubPii } from "@/lib/gemini-client";
import { checkRateLimit, extractClientIp } from "@/lib/rate-limit";
import { ChatRequestSchema } from "@/lib/schemas";

const MAX_VALIDATION_ISSUES = 3;

export const maxDuration = 60;

/**
 * `POST /api/chat`
 * Answers English, Hinglish, and Hindi follow-ups strictly grounded in the active snapshot.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const t0 = Date.now();
  const rate = checkRateLimit("/api/chat", extractClientIp(request));
  if (!rate.allowed) {
    recordApiEvent({
      route: "/api/chat",
      httpStatus: 429,
      durationMs: Date.now() - t0,
      errorCode: "RATE_LIMITED",
    });
    return NextResponse.json(
      { error: "Too many requests. Please wait before retrying.", retryAfterSec: rate.retryAfterSec },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    recordApiEvent({
      route: "/api/chat",
      httpStatus: 400,
      durationMs: Date.now() - t0,
      errorCode: "INVALID_JSON",
    });
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = ChatRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    recordApiEvent({
      route: "/api/chat",
      httpStatus: 400,
      durationMs: Date.now() - t0,
      errorCode: "INVALID_PAYLOAD",
    });
    return NextResponse.json(
      { error: "Invalid chat request payload.", details: parsed.error.issues.slice(0, MAX_VALIDATION_ISSUES) },
      { status: 400 },
    );
  }

  const cleanHistory = parsed.data.history.map((turn) => ({
    role: turn.role,
    content: scrubPii(turn.content),
  }));
  const cleanMessage = scrubPii(parsed.data.message);

  const response = await generateGroundedChat(
    parsed.data.snapshot,
    parsed.data.profile,
    cleanHistory,
    cleanMessage,
  );
  recordApiEvent({
    route: "/api/chat",
    httpStatus: 200,
    durationMs: Date.now() - t0,
    pincode: parsed.data.snapshot.pincode,
    aiMode: response.meta.mode,
    model: response.meta.model,
    fallbackReason: response.meta.fallbackReason ?? null,
    errorCode: response.meta.mode === "deterministic_fallback" ? "GEMINI_FALLBACK" : null,
  });
  return NextResponse.json(response, { status: 200 });
}
