import { NextRequest, NextResponse } from "next/server";
import { recordApiEvent } from "@/lib/event-log";
import { generateGroundedAdvisory } from "@/lib/gemini-client";
import { checkRateLimit, extractClientIp } from "@/lib/rate-limit";
import { AdvisoryRequestSchema } from "@/lib/schemas";

const MAX_VALIDATION_ISSUES = 3;

export const maxDuration = 60;

/**
 * `POST /api/advisory`
 * Generates schema-enforced, household-personalized routine and indoor mitigation guidance.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const t0 = Date.now();
  const rate = checkRateLimit("/api/advisory", extractClientIp(request));
  if (!rate.allowed) {
    recordApiEvent({
      route: "/api/advisory",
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
      route: "/api/advisory",
      httpStatus: 400,
      durationMs: Date.now() - t0,
      errorCode: "INVALID_JSON",
    });
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = AdvisoryRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    recordApiEvent({
      route: "/api/advisory",
      httpStatus: 400,
      durationMs: Date.now() - t0,
      errorCode: "INVALID_PAYLOAD",
    });
    return NextResponse.json(
      { error: "Invalid advisory request payload.", details: parsed.error.issues.slice(0, MAX_VALIDATION_ISSUES) },
      { status: 400 },
    );
  }

  const advisory = await generateGroundedAdvisory(parsed.data.snapshot, parsed.data.profile);
  recordApiEvent({
    route: "/api/advisory",
    httpStatus: 200,
    durationMs: Date.now() - t0,
    pincode: parsed.data.snapshot.pincode,
    aiMode: advisory.meta.mode,
    model: advisory.meta.model,
    fallbackReason: advisory.meta.fallbackReason ?? null,
    errorCode: advisory.meta.mode === "deterministic_fallback" ? "GEMINI_FALLBACK" : null,
  });
  return NextResponse.json(advisory, { status: 200 });
}
