const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
process.loadEnvFile(resolve(__dirname, "../.env"));
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 960 },
    });
    const errors = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.message);
    });
    page.setDefaultTimeout(45000);
    await page.goto("http://127.0.0.1:8000/");
    await page.fill("[name=username]", "analyst");
    await page.fill("[name=password]", process.env.ANALYST_PASSWORD);
    await page.click("button.primary");
    const globe = page.locator(".cosmic canvas").first();
    await globe.waitFor();
    await page.waitForFunction(
      () => document.querySelector(".cosmic canvas").width !== 300,
    );
    const shot = async (name) =>
      page.screenshot({ path: resolve(__dirname, "../docs/" + name + ".png") });
    await shot("overview");
    const effects = page.locator(".cosmic canvas").last();
    await page.getByRole("button", { name: "Toggle routes" }).click();
    assert.equal(
      await page
        .locator('[aria-label="Toggle routes"]')
        .getAttribute("aria-pressed"),
      "false",
    );
    await page.getByRole("button", { name: "Toggle routes" }).click();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForSelector('[aria-label="Auto rotate"]:disabled');
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await effects.scrollIntoViewIfNeeded();
    await effects.focus();
    const snapshot = () => globe.evaluate((c) => c.toDataURL());
    const before = await snapshot();
    await effects.press("ArrowRight");
    await page.waitForTimeout(250);
    assert.notEqual(await snapshot(), before);
    await page.getByRole("button", { name: "Reset world view" }).click();
    await page.waitForTimeout(250);
    assert.equal(await snapshot(), before);
    const box = await globe.boundingBox();
    await page.mouse.move(box.x + 80, box.y + 110);
    await page.mouse.down();
    await page.mouse.move(box.x + 170, box.y + 120, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    assert.notEqual(await snapshot(), before);
    await page.getByRole("button", { name: "Flat map" }).click();
    await page.waitForSelector(".leaflet-marker-icon");
    await page.waitForTimeout(700);
    assert(
      await page.evaluate(() =>
        [
          ...document.querySelectorAll(".leaflet-overlay-pane path:not(.arc)"),
        ].every((p) =>
          p
            .getAttribute("d")
            .split("M")
            .every((part) => {
              const xs = part
                .split("L")
                .map((pair) => parseFloat(pair))
                .filter(Number.isFinite);
              return (
                Math.max(...xs) - Math.min(...xs) <
                  document.querySelector(".world").clientWidth * 0.94 ||
                p.getBBox().y >
                  document.querySelector(".world").clientHeight * 0.8
              );
            }),
        ),
      ),
    );
    await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
    assert.equal(
      await page.locator(".records tbody tr").count(),
      Number(
        (await page.locator(".metrics b").first().innerText()).replaceAll(
          ",",
          "",
        ),
      ),
    );
    await page.evaluate(() => dispatchEvent(new Event("afterprint")));
    await page.locator(".pulse").first().click();
    await page.locator(".leaflet-popup-content button").first().click();
    await page.waitForSelector("select[name=status]");
    await page.keyboard.press("Escape");
    await page.getByText("Filters", { exact: true }).click();
    await page.selectOption("[aria-label=severity]", "Critical");
    await page.selectOption('[aria-label="Radius centre"]', "2");
    await page.waitForFunction(() =>
      document.querySelector(".health").textContent.includes("connected"),
    );
    await page.waitForTimeout(600);
    await page.getByText("Reset", { exact: true }).click();
    await page.getByText("Filters", { exact: true }).click();
    await page.waitForTimeout(900);
    await page.getByRole("button", { name: "3D globe" }).click();
    for (const width of [1280, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 850 });
      await page.waitForTimeout(400);
      if (width === 390) await shot("mobile");
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        String(width),
      );
    }
    await page.setViewportSize({ width: 1440, height: 960 });
    for (const btn of await page.locator("nav button").all()) {
      await btn.click();
      await page.waitForTimeout(450);
      assert.equal(await page.locator("[role=alert]").count(), 0);
    }
    assert.deepEqual(errors, []);
    console.log("Chrome checks passed");
  } finally {
    await browser.close();
  }
})();
