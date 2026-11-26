import { NextRequest, NextResponse } from "next/server";
import { getAirQualitySnapshot } from "@/lib/aqi-etl";
import { UpstreamAqiError } from "@/lib/etl-clients";
import { PincodeNotFoundError, UpstreamPincodeError } from "@/lib/pincode-resolver";
import { IndianPincodeSchema } from "@/lib/schemas";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const rawPin = request.nextUrl.searchParams.get("pincode") ?? "";
  const parsedPin = IndianPincodeSchema.safeParse(rawPin);
  if (!parsedPin.success) {
    return NextResponse.json(
      { error: "Enter a valid 6-digit Indian PIN code (e.g. 110001)." },
      { status: 400 },
    );
  }

  const forceRefresh = request.nextUrl.searchParams.get("refresh") === "true";

  try {
    const snapshot = await getAirQualitySnapshot(parsedPin.data, { forceRefresh });
    return NextResponse.json(snapshot, { status: 200 });
  } catch (err) {
    if (err instanceof PincodeNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof UpstreamPincodeError || err instanceof UpstreamAqiError) {
      return NextResponse.json(
        { error: "Live environmental telemetry service is temporarily unavailable." },
        { status: 502 },
      );
    }
    return NextResponse.json(
      { error: "Unexpected error retrieving live air quality telemetry." },
      { status: 500 },
    );
  }
}

