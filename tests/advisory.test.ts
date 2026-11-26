import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { POST as advisoryPost } from "@/app/api/advisory/route";
import { POST as chatPost } from "@/app/api/chat/route";
import { EVALUATOR_PERSONAS } from "@/config/personas";
import { computeCigaretteEquivalent, computeCpcbNaqi } from "@/lib/cpcb-math";
import { buildDeterministicAdvisory, buildDeterministicChatReply } from "@/lib/deterministic-advisory";
import { generateGroundedAdvisory, generateGroundedChat, scrubPii } from "@/lib/gemini-client";
import { type AirQualitySnapshot } from "@/lib/schemas";

function makeSnapshot110001(): AirQualitySnapshot {
  const naqi = computeCpcbNaqi({ pm25: 165, pm10: 240, no2: 65, so2: 24, o3: 75, co: 1.8 });
  return {
    pincode: "110001",
    location: {
      pincode: "110001",
      locality: "New Delhi GPO",
      district: "NEW DELHI",
      state: "DELHI",
      lat: 28.61,
      lon: 77.22,
      resolvedSource: "india_pincode_api",
    },
    provenance: {
      primarySource: "OPEN_METEO_CAMS",
      isGriddedFallback: true,
      stationName: "Open-Meteo Gridded (ECMWF CAMS)",
      stationDistanceKm: null,
      observedAtIso: "2026-11-25T16:00",
      observedAtIst: "25 Nov, 16:00 IST",
    },
    naqi: {
      value: naqi.value,
      category: naqi.category,
      dominantPollutant: naqi.dominantPollutant,
      cigaretteEquivalentPerDay: computeCigaretteEquivalent(165),
      inversionRisk: "HIGH",
    },
    pollutants: naqi.readings,
    weather: { temperatureC: 18, humidityPct: 78, windSpeedKmh: 3.5 },
    hourly24h: [
      { timeIso: "2026-11-25T14:00", hourLabel: "14:00", pm25: 92, pm10: 140 },
      { timeIso: "2026-11-25T15:00", hourLabel: "15:00", pm25: 96, pm10: 145 },
    ],
    periodAveragesPm25: { morning: 185, afternoon: 94, evening: 210 },
    bestVentilationWindow: {
      startHour: "14:00",
      endHour: "15:00",
      avgPm25: 94,
      peakPm25: 210,
      reductionVsPeakPct: 55.2,
    },
    cityStations: [],
  };
}

describe("API Route Validation (400 Bad Request)", () => {
  it("returns 400 on malformed JSON or invalid schema for /api/advisory and /api/chat", async () => {
    const badAdvisory = await advisoryPost(
      new NextRequest("http://localhost/api/advisory", { method: "POST", body: JSON.stringify({ bad: true }) }),
    );
    expect(badAdvisory.status).toBe(400);

    const badChat = await chatPost(
      new NextRequest("http://localhost/api/chat", { method: "POST", body: "{broken-json" }),
    );
    expect(badChat.status).toBe(400);
  });
});

describe("Deterministic Fallback, Resilience & Same-City Personalization", () => {
  const snapshot = makeSnapshot110001();
  const commuter = EVALUATOR_PERSONAS[0];
  const family = EVALUATOR_PERSONAS[1];

  it("enforces same-city 110001 personalization without leaking HEPA/purifier to no-purifier commuter", () => {
    const commuterAdv = buildDeterministicAdvisory(snapshot, commuter, "auto-discovered", "Missing key");
    const familyAdv = buildDeterministicAdvisory(snapshot, family, "auto-discovered", "Missing key");

    expect(commuterAdv.meta.mode).toBe("deterministic_fallback");
    const commuterText = JSON.stringify(commuterAdv).toLowerCase();
    expect(commuterText).not.toMatch(/\b(hepa|air purifier)\b/);
    expect(commuterText).toMatch(/asthma|inhaler/);
    expect(commuterText).toContain("n95");

    const familyText = JSON.stringify(familyAdv).toLowerCase();
    expect(familyText).toMatch(/kid|children|senior/);
    expect(familyText).toContain("hepa");
    expect(familyAdv.indoorHacks.some((h) => h.costTag === "uses_existing_hepa")).toBe(true);
  });

  it("falls back honestly when GEMINI_API_KEY is missing, 429 occurs, or Gemini returns invalid JSON", async () => {
    const noKey = await generateGroundedAdvisory(snapshot, commuter, { apiKey: "" });
    expect(noKey.meta.mode).toBe("deterministic_fallback");
    expect(noKey.meta.fallbackReason).toContain("GEMINI_API_KEY");

    const mockList = async () => ({
      async *[Symbol.asyncIterator]() {
        yield { name: "models/gemini-4-hydrogen", supportedActions: ["generateContent"] };
      },
    });

    const rateLimited = await generateGroundedAdvisory(snapshot, commuter, {
      apiKey: "fake",
      client: {
        models: {
          list: mockList,
          generateContent: vi.fn(async () => {
            throw new Error("429 RESOURCE_EXHAUSTED");
          }),
        },
      },
    });
    expect(rateLimited.meta.mode).toBe("deterministic_fallback");
    expect(rateLimited.meta.fallbackReason).toContain("429");

    const invalidJson = await generateGroundedChat(snapshot, family, [], "When should I open windows?", {
      apiKey: "fake",
      client: {
        models: {
          list: mockList,
          generateContent: vi.fn(async () => ({ text: "not-valid-json" })),
        },
      },
    });
    expect(invalidJson.meta.mode).toBe("deterministic_fallback");
    expect(invalidJson.reply).toContain("14:00-15:00");
  });

  it("scrubs PII (emails & Indian mobile numbers) before calling Gemini and grounds Hinglish replies", async () => {
    const cleaned = scrubPii("Email me at test.user@example.com or call +91 9876543210");
    expect(cleaned).not.toContain("test.user@example.com");
    expect(cleaned).not.toContain("9876543210");

    let capturedContents = "";
    await generateGroundedChat(
      snapshot,
      commuter,
      [],
      "Aaj bahar morning walk kab karu aur khidki kab kholu? Call 9876543210",
      {
        apiKey: "fake",
        client: {
          models: {
            list: async () => ({
              async *[Symbol.asyncIterator]() {
                yield { name: "models/gemini-4-hydrogen", supportedActions: ["generateContent"] };
              },
            }),
            generateContent: vi.fn(async (params) => {
              capturedContents = params.contents;
              return {
                text: JSON.stringify({
                  reply: `Aaj 110001 ka NAQI ${snapshot.naqi.value} hai; 14:00-15:00 best khidki window hai.`,
                  languageDetected: "hinglish",
                  citedNumbers: [String(snapshot.naqi.value), "14:00", "15:00"],
                }),
              };
            }),
          },
        },
      },
    );
    expect(capturedContents).not.toContain("9876543210");
    expect(capturedContents).toContain("<air_quality_snapshot>");
    expect(capturedContents).toContain("<user_profile>");

    const detHinglish = buildDeterministicChatReply(
      snapshot,
      commuter,
      "Aaj bahar morning walk kab karu aur khidki kab kholu?",
      "auto-discovered",
      "Rate limit",
    );
    expect(detHinglish.languageDetected).toBe("hinglish");
    expect(detHinglish.reply).toContain(String(snapshot.naqi.value));
    expect(detHinglish.reply).toContain("14:00-15:00");
  });
});

