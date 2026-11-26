import { NextRequest, NextResponse } from "next/server";
import { generateGroundedAdvisory } from "@/lib/gemini-client";
import { AdvisoryRequestSchema } from "@/lib/schemas";

export const maxDuration = 60;

export async function POST(request: NextRequest): Promise<NextResponse> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = AdvisoryRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid advisory request payload.", details: parsed.error.issues.slice(0, 3) },
      { status: 400 },
    );
  }

  const advisory = await generateGroundedAdvisory(parsed.data.snapshot, parsed.data.profile);
  return NextResponse.json(advisory, { status: 200 });
}

