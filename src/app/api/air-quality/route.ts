import { NextRequest, NextResponse } from "next/server";
import { getAirQualitySnapshot } from "@/lib/aqi-etl";
import { UpstreamAqiError } from "@/lib/etl-clients";
import { recordApiEvent } from "@/lib/event-log";
import { PincodeNotFoundError, UpstreamPincodeError } from "@/lib/pincode-resolver";
import { IndianPincodeSchema } from "@/lib/schemas";

const MAX_VALIDATION_ISSUES = 3;

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * `GET /api/air-quality?pincode=110001[&refresh=true]`
 * Resolves PIN coordinates and returns a Zod-validated live `AirQualitySnapshot`.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const t0 = Date.now();
  const rawPin = request.nextUrl.searchParams.get("pincode") ?? "";
  const parsedPin = IndianPincodeSchema.safeParse(rawPin);
  if (!parsedPin.success) {
    recordApiEvent({
      route: "/api/air-quality",
      httpStatus: 400,
      durationMs: Date.now() - t0,
      errorCode: "INVALID_PINCODE",
    });
    return NextResponse.json(
      {
        error: "Enter a valid 6-digit Indian PIN code (e.g. 110001).",
        details: parsedPin.error.issues.slice(0, MAX_VALIDATION_ISSUES),
      },
      { status: 400 },
    );
  }

  const forceRefresh = request.nextUrl.searchParams.get("refresh") === "true";

  try {
    const snapshot = await getAirQualitySnapshot(parsedPin.data, { forceRefresh });
    recordApiEvent({
      route: "/api/air-quality",
      httpStatus: 200,
      durationMs: Date.now() - t0,
      pincode: parsedPin.data,
    });
    return NextResponse.json(snapshot, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (err instanceof PincodeNotFoundError) {
      recordApiEvent({
        route: "/api/air-quality",
        httpStatus: 404,
        durationMs: Date.now() - t0,
        pincode: parsedPin.data,
        errorCode: "PINCODE_NOT_FOUND",
      });
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof UpstreamPincodeError || err instanceof UpstreamAqiError) {
      recordApiEvent({
        route: "/api/air-quality",
        httpStatus: 502,
        durationMs: Date.now() - t0,
        pincode: parsedPin.data,
        fallbackReason: message,
        errorCode: "UPSTREAM_UNAVAILABLE",
      });
      return NextResponse.json(
        { error: "Live environmental telemetry service is temporarily unavailable." },
        { status: 502 },
      );
    }
    recordApiEvent({
      route: "/api/air-quality",
      httpStatus: 500,
      durationMs: Date.now() - t0,
      pincode: parsedPin.data,
      fallbackReason: message,
      errorCode: "INTERNAL_ERROR",
    });
    return NextResponse.json(
      { error: "Unexpected error retrieving live air quality telemetry." },
      { status: 500 },
    );
  }
}
