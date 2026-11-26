import { expect, test } from "@playwright/test";

test.describe("Urban Air Quality Assistant — Outage & WebGL Resilience", () => {
  test("renders non-crashing error state on HTTP 503 outage with zero fake AQI and recovers on Retry", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.route("**/api/air-quality*", async (route) => {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "Live environmental telemetry service is temporarily unavailable." }),
      });
    });

    await page.goto("/", { waitUntil: "domcontentloaded" });

    await expect(page.getByText("Unable to load live air quality telemetry")).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(page.getByText("Indian CPCB NAQI")).toHaveCount(0);

    await page.unroute("**/api/air-quality*");
    await page.getByRole("button", { name: "Try again" }).click();

    await expect(page.getByText("Indian CPCB NAQI")).toBeVisible({ timeout: 25000 });
    await expect(page.getByText(/PIN 110001/i).first()).toBeVisible({ timeout: 25000 });
    expect(pageErrors).toEqual([]);
  });

  test("renders graceful CityAqiMap fallback card when WebGL is disabled with zero uncaught errors", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.addInitScript(() => {
      const originalGetContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function patchedGetContext(
        this: HTMLCanvasElement,
        contextId: string,
        options?: unknown,
      ) {
        if (contextId === "webgl" || contextId === "webgl2" || contextId === "experimental-webgl") {
          return null;
        }
        return originalGetContext.call(this, contextId, options as never);
      } as typeof originalGetContext;
    });

    await page.goto("/", { waitUntil: "domcontentloaded" });

    await expect(page.getByText("Neighborhood Air Map (5 km Ring)")).toBeVisible({ timeout: 25000 });
    await expect(page.getByText(/WebGL canvas unavailable in this browser/i)).toBeVisible({ timeout: 25000 });
    await expect(page.getByText(/Map coordinates:/i)).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
