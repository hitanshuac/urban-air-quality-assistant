import { NextRequest, NextResponse } from "next/server";
import { generateGroundedChat, scrubPii } from "@/lib/gemini-client";
import { ChatRequestSchema } from "@/lib/schemas";

export const maxDuration = 60;

export async function POST(request: NextRequest): Promise<NextResponse> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = ChatRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid chat request payload.", details: parsed.error.issues.slice(0, 3) },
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
  return NextResponse.json(response, { status: 200 });
}

