import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("Urban Air Quality Assistant — Live E2E & WCAG 2.1 AA", () => {
  test("renders live telemetry, same-city personas, custom PIN, 4 tabs, simulator, Hinglish chat, and passes Axe", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const cspErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.addInitScript(() => {
      const violations: string[] = [];
      (window as unknown as { __cspViolations: string[] }).__cspViolations = violations;
      document.addEventListener("securitypolicyviolation", (ev) => {
        violations.push(`${ev.violatedDirective}: ${ev.blockedURI}`);
      });
    });

    await page.goto("/", { waitUntil: "domcontentloaded" });

    await expect(page.getByText("Indian CPCB NAQI")).toBeVisible({ timeout: 25000 });
    await expect(page.getByText(/PIN 110001/i).first()).toBeVisible({ timeout: 25000 });
    await expect(page.getByText(/IST/).first()).toBeVisible();
    await expect(page.getByText("6-Pollutant Breakdown vs CPCB Safe Limits")).toBeVisible();
    await expect(page.getByText("24-Hour Smog Forecast (IST)")).toBeVisible();
    await expect(page.getByText("Neighborhood Air Map (5 km Ring)")).toBeVisible();

    await expect(page.getByRole("heading", { name: "Morning" })).toBeVisible({ timeout: 45000 });
    const commuterRoutine = await page.locator('[role="tabpanel"]').innerText();

    // Switch to Indoor Hacks on no-purifier commuter and confirm zero purifier instructions
    await page.getByRole("tab", { name: "Indoor Hacks" }).click();
    await expect(page.getByText(/Estimated from live outdoor PM2\.5/i)).toBeVisible();
    const commuterHacks = (await page.locator('[role="tabpanel"]').innerText()).toLowerCase();
    expect(commuterHacks).not.toMatch(/\b(hepa|air purifier)\b/);

    // Switch to Persona 2 on the exact same city (110001)
    await page.getByRole("tab", { name: "Routine Planner" }).click();
    await page.getByRole("button", { name: /Delhi Family \(2 Kids & Senior, HEPA\)/i }).click();
    await expect
      .poll(async () => await page.locator('[role="tabpanel"]').innerText(), { timeout: 45000 })
      .not.toBe(commuterRoutine);
    await expect(page.getByRole("heading", { name: "Morning" })).toBeVisible({ timeout: 45000 });

    await page.getByRole("tab", { name: "Indoor Hacks" }).click();
    await expect(page.getByText("Uses Your HEPA")).toBeVisible({ timeout: 15000 });

    // Custom PIN 400001 (Mumbai)
    const pinInput = page.getByLabel("Enter 6-digit Indian PIN code");
    await pinInput.fill("400001");
    await page.getByRole("button", { name: "Check PIN" }).click();
    await expect(page.getByText(/PIN 400001/i).first()).toBeVisible({ timeout: 25000 });
    await expect(page.getByText(/MAHARASHTRA/i).first()).toBeVisible({ timeout: 25000 });

    // Open ProfileDrawer and toggle a switch
    await page.getByRole("button", { name: /Customize Household/i }).click();
    const asthmaSwitch = page.getByRole("switch", { name: "Asthma / Respiratory Care" });
    const beforeAsthma = await asthmaSwitch.getAttribute("aria-checked");
    await asthmaSwitch.click();
    const afterAsthma = await asthmaSwitch.getAttribute("aria-checked");
    expect(afterAsthma).not.toBe(beforeAsthma);

    // Test WAI-ARIA Tabs keyboard navigation (ArrowRight -> End -> Home)
    const routineTab = page.getByRole("tab", { name: "Routine Planner" });
    await routineTab.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: "Indoor Hacks" })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("End");
    await expect(page.getByRole("tab", { name: "Grounded Chat" })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Home");
    await expect(routineTab).toHaveAttribute("aria-selected", "true");

    // Test Impact Simulator toggles
    await page.getByRole("tab", { name: "Swaps & Simulator" }).click();
    const dropLocator = page.locator("text=/^-\\d+(\\.\\d+)?%$/").first();
    await expect(dropLocator).toBeVisible();
    const dropBefore = await dropLocator.innerText();
    await page.getByRole("switch", { name: "Wear Fitted N95 Outdoors" }).click();
    const dropAfter = await dropLocator.innerText();
    expect(dropAfter).not.toBe(dropBefore);

    // Test Grounded Chat with Hinglish prompt
    await page.getByRole("tab", { name: "Grounded Chat" }).click();
    const chatInput = page.getByLabel("Ask a question about local air quality");
    await chatInput.fill("Aaj bahar walk kab karu aur khidki kab kholu?");
    await page.getByRole("button", { name: "Send chat question" }).click();
    await expect(page.locator('[role="tabpanel"] p.whitespace-pre-wrap').nth(1)).toBeVisible({ timeout: 45000 });

    // Horizontal overflow check
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

    // Check CSP violations captured on page
    const observedCsp = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    cspErrors.push(...observedCsp);

    // WCAG 2.1 AA Axe audit (0 critical, 0 serious)
    const axeResults = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    const severeViolations = axeResults.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    expect(severeViolations).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(cspErrors).toEqual([]);
  });
});

