import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as advisoryPost } from "@/app/api/advisory/route";
import { GET as airQualityGet } from "@/app/api/air-quality/route";
import { POST as chatPost } from "@/app/api/chat/route";
import { EVALUATOR_PERSONAS } from "@/config/personas";
import { getDb, resetDbForTests } from "@/lib/db";
import { getRecentApiEvents, recordApiEvent } from "@/lib/event-log";
import { generateGroundedAdvisory, generateGroundedChat, scrubPii } from "@/lib/gemini-client";
import { sanitizeAdvisoryPayload, sanitizeChatPayload, sanitizeModelText } from "@/lib/output-hygiene";
import { checkRateLimit, DEFAULT_GENAI_LIMIT, resetRateLimitStore } from "@/lib/rate-limit";
import { makeTestSnapshot110001 } from "./fixtures";

describe("Production Hardening: Rate Limiter, Event Logging, Outage & Hygiene", () => {
  let tmpDir = "";
  let prevDbPath: string | undefined;
  let prevGeminiKey: string | undefined;

  beforeEach(() => {
    resetRateLimitStore();
    resetDbForTests();
    prevDbPath = process.env.SQLITE_DB_PATH;
    prevGeminiKey = process.env.GEMINI_API_KEY;
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "airwatch-hardening-"));
    process.env.SQLITE_DB_PATH = path.join(tmpDir, "test.sqlite");
    process.env.GEMINI_API_KEY = "";
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    resetDbForTests();
    if (prevDbPath === undefined) delete process.env.SQLITE_DB_PATH;
    else process.env.SQLITE_DB_PATH = prevDbPath;
    if (prevGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGeminiKey;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("enforces sliding-window rate limits and returns 429 + Retry-After on route burst without storing raw IPs", async () => {
    expect(checkRateLimit("/api/advisory", "198.51.100.10", { limit: 2, windowMs: 10000, nowMs: 1000 }).allowed).toBe(true);
    expect(checkRateLimit("/api/advisory", "198.51.100.10", { limit: 2, windowMs: 10000, nowMs: 2000 }).allowed).toBe(true);
    const rejected = checkRateLimit("/api/advisory", "198.51.100.10", { limit: 2, windowMs: 10000, nowMs: 3000 });
    expect(rejected.allowed).toBe(false);
    expect(rejected.retryAfterSec).toBeGreaterThanOrEqual(1);
    expect(checkRateLimit("/api/advisory", "198.51.100.10", { limit: 2, windowMs: 10000, nowMs: 12001 }).allowed).toBe(true);

    const snapshot = makeTestSnapshot110001();
    const rawIp = "203.0.113.42";
    for (let i = 0; i < DEFAULT_GENAI_LIMIT; i += 1) {
      const res = await advisoryPost(
        new NextRequest("http://localhost/api/advisory", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": rawIp },
          body: JSON.stringify({ snapshot, profile: EVALUATOR_PERSONAS[0] }),
        }),
      );
      expect(res.status).toBe(200);
    }

    const blocked = await advisoryPost(
      new NextRequest("http://localhost/api/advisory", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": rawIp },
        body: JSON.stringify({ snapshot, profile: EVALUATOR_PERSONAS[0] }),
      }),
    );
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);

    const events = getRecentApiEvents(50);
    expect(events[0].http_status).toBe(429);
    expect(events[0].error_code).toBe("RATE_LIMITED");
    expect(JSON.stringify(events)).not.toContain(rawIp);
  });

  it("writes Zero-PII operational logs to api_event_logs across 200/400/fallback/502 and never logs fallback as OK", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const snapshot = makeTestSnapshot110001();

    const badPin = await airQualityGet(new NextRequest("http://localhost/api/air-quality?pincode=011001"));
    expect(badPin.status).toBe(400);
    const badJson = (await badPin.json()) as { error: string; details: unknown[] };
    expect(badJson.error).toBeTruthy();
    expect(Array.isArray(badJson.details)).toBe(true);

    const badAdvisory = await advisoryPost(
      new NextRequest("http://localhost/api/advisory", { method: "POST", body: JSON.stringify({ bad: true }) }),
    );
    expect(badAdvisory.status).toBe(400);

    const chatRes = await chatPost(
      new NextRequest("http://localhost/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.99" },
        body: JSON.stringify({
          snapshot,
          profile: EVALUATOR_PERSONAS[0],
          history: [],
          message: "Secret chat message leaked@example.com 9876543210 AIzaTestSecretKey1234567890123",
        }),
      }),
    );
    expect(chatRes.status).toBe(200);

    recordApiEvent({
      route: "/api/air-quality",
      httpStatus: 502,
      durationMs: 120,
      pincode: "110001",
      fallbackReason: "https://api.waqi.info/feed/@1/?token=WAQI_SECRET_TOK ip=203.0.113.99",
      errorCode: "UPSTREAM_UNAVAILABLE",
    });

    const allEvents = getRecentApiEvents(20);
    expect(allEvents.some((e) => e.route === "/api/air-quality" && e.http_status === 400)).toBe(true);
    expect(allEvents.some((e) => e.route === "/api/advisory" && e.http_status === 400)).toBe(true);
    expect(allEvents.some((e) => e.route === "/api/chat" && e.ai_mode === "deterministic_fallback")).toBe(true);

    const serialized = JSON.stringify(allEvents);
    for (const forbidden of ["Secret chat message", "leaked@example.com", "9876543210", "203.0.113.99", "AIzaTestSecretKey", "WAQI_SECRET_TOK"]) {
      expect(serialized).not.toContain(forbidden);
    }
    for (const line of infoSpy.mock.calls.map((c) => String(c[0]))) {
      expect(line).not.toContain("deterministic_fallback");
      expect(line).not.toContain('"httpStatus":400');
      expect(line).not.toContain('"httpStatus":502');
    }
    expect(warnSpy).toHaveBeenCalled();
    expect(errSpy).toHaveBeenCalled();
  });

  it("returns HTTP 502 with zero fake AQI and ERROR telemetry on total upstream outage", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL | Request) => {
        if (String(url).includes("india-pincode-api")) {
          return new Response(
            JSON.stringify({ state: "DELHI", district: "NEW DELHI", offices: [{ officeName: "CP", latitude: 28.61, longitude: 77.22 }] }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response("Service Unavailable", { status: 503 });
      }),
    );

    const res = await airQualityGet(new NextRequest("http://localhost/api/air-quality?pincode=110001"));
    expect(res.status).toBe(502);
    const body = (await res.json()) as { error: string; naqi?: unknown };
    expect(body.error).toContain("unavailable");
    expect(body.naqi).toBeUndefined();

    const db = getDb();
    expect(db.getRecentEtlLogs("110001")[0].status).toBe("ERROR");
    const apiEvents = db.getRecentApiEventLogs(5);
    expect(apiEvents[0].http_status).toBe(502);
    expect(apiEvents[0].error_code).toBe("UPSTREAM_UNAVAILABLE");
  });

  it("strips script/HTML tags, rewrites leaked camelCase schema keys, scrubs PII, and blocks purifier leaks", async () => {
    expect(sanitizeModelText("Achieves 69.1 reductionVsPeakPct and <script>alert(1)</script><b>safe</b>")).toBe(
      "Achieves 69.1% lower than peak and safe",
    );
    expect(sanitizeModelText("Maintains 65.9 exposureReductionPct today")).toBe("Maintains 65.9% exposure reduction today");
    expect(scrubPii("Call +91 9876543210 or mail user@test.in id 1234 5678 9012")).not.toMatch(/9876543210|user@test\.in|9012/);

    const sanitizedAdv = sanitizeAdvisoryPayload({
      headline: "<b>Advisory</b>",
      routine: [
        { period: "morning", riskLevel: "high", windowLabel: "07:00", action: "Wear N95", directImpact: "69.1 reductionVsPeakPct" },
        { period: "afternoon", riskLevel: "moderate", windowLabel: "14:00", action: "Open windows", directImpact: "Safe window" },
        { period: "evening", riskLevel: "high", windowLabel: "19:00", action: "Stay in", directImpact: "65.9 exposureReductionPct" },
      ],
      indoorHacks: [
        { title: "Vent", steps: "Open at 14:00", estimatedImpact: "54.4 reductionVsPeakPct", costTag: "free" },
        { title: "Mop", steps: "Damp mop", estimatedImpact: "<script>alert(1)</script>Zero dust", costTag: "low_cost" },
      ],
      communityRippleNote: "Use Metro",
    });
    expect(JSON.stringify(sanitizedAdv)).not.toMatch(/reductionVsPeakPct|exposureReductionPct|<script>|<b>/);

    const sanitizedChat = sanitizeChatPayload({
      reply: "NAQI 140 <script>alert(1)</script> with 54.4 reductionVsPeakPct",
      languageDetected: "en",
      citedNumbers: ["140"],
    });
    expect(sanitizedChat.reply).toBe("NAQI 140 with 54.4% lower than peak");

    const snapshot = makeTestSnapshot110001();
    const list = async () => ({ async *[Symbol.asyncIterator]() { yield { name: "models/gemini-4-hydrogen", supportedActions: ["generateContent"] }; } });
    const advFallback = await generateGroundedAdvisory(snapshot, EVALUATOR_PERSONAS[0], {
      apiKey: "fake",
      client: {
        models: {
          list,
          generateContent: vi.fn(async () => ({
            text: JSON.stringify({
              headline: "Test",
              routine: [
                { period: "morning", riskLevel: "high", windowLabel: "07:00", action: "Buy a Dyson HEPA air purifier", directImpact: "Test" },
                { period: "afternoon", riskLevel: "moderate", windowLabel: "14:00", action: "Vent", directImpact: "Test" },
                { period: "evening", riskLevel: "high", windowLabel: "19:00", action: "Stay indoors", directImpact: "Test" },
              ],
              indoorHacks: [
                { title: "Run HEPA", steps: "Turn on purifier", estimatedImpact: "Lower dust", costTag: "uses_existing_hepa" },
                { title: "Mop", steps: "Damp mop", estimatedImpact: "Less dust", costTag: "free" },
              ],
              communityRippleNote: "Use Metro",
            }),
          })),
        },
      },
    });
    expect(advFallback.meta.mode).toBe("deterministic_fallback");
    expect(JSON.stringify(advFallback).toLowerCase()).not.toMatch(/\b(hepa|air purifier)\b/);

    const chatSanitized = await generateGroundedChat(snapshot, EVALUATOR_PERSONAS[0], [], "Walk?", {
      apiKey: "fake",
      client: {
        models: {
          list,
          generateContent: vi.fn(async () => ({
            text: JSON.stringify({
              reply: "Best window 14:00-15:00 <script>alert(1)</script> (54.4 reductionVsPeakPct).",
              languageDetected: "en",
              citedNumbers: ["14:00", "15:00", "54.4"],
            }),
          })),
        },
      },
    });
    expect(chatSanitized.meta.mode).toBe("live_gemini");
    expect(chatSanitized.reply).not.toContain("<script>");
    expect(chatSanitized.reply).not.toContain("reductionVsPeakPct");
  });
});
