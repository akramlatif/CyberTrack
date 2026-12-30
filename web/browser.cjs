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
    page.setDefaultTimeout(15000);
    await page.goto("http://127.0.0.1:8000/");
    await page.fill("[name=username]", "analyst");
    await page.fill("[name=password]", process.env.ANALYST_PASSWORD);
    await page.click("button.primary");
    await page.waitForSelector(".leaflet-marker-icon");
    await page.waitForTimeout(700);
    const shot = async (name) =>
      page.screenshot({ path: resolve(__dirname, "../docs/" + name + ".png") });
    await shot("overview");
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
