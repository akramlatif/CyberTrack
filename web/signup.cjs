// Each run registers one randomly named account in the chosen lab.
const { chromium } = require("playwright-core");
const { randomBytes } = require("node:crypto");
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const url = process.env.CYBERTRACK_TEST_URL || "http://127.0.0.1:8000/";
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const username = "test_" + randomBytes(8).toString("hex");
    const password = randomBytes(24).toString("hex");
    await page.goto(url);
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Sign up").click();
    await page.locator("[name=confirm]").waitFor();
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (!process.env.CYBERTRACK_TEST_URL)
      await page.screenshot({ path: resolve(__dirname, "../docs/signup.png") });
    await page.fill("[name=username]", username);
    await page.fill("[name=password]", password);
    await page.fill("[name=confirm]", password + "x");
    await button("Create account").click();
    await page.getByText(/Passwords do not match/).waitFor();
    await page.fill("[name=confirm]", password);
    await button("Create account").click();
    await page.getByText(/Account created/).waitFor();
    assert.equal(await page.inputValue("[name=username]"), username);
    assert.equal(await page.inputValue("[name=password]"), "");
    await page.fill("[name=password]", password);
    await page.locator("form .primary").click();
    await page.locator(".leaflet-marker-icon").first().waitFor();
    await page.setViewportSize({ width: 1366, height: 850 });
    assert.equal(
      await page.locator(".profile small").innerText(),
      "Dashboard Viewer",
    );
    assert.equal(await button("New incident").count(), 0);
    assert.equal(await button("Evidence vault").count(), 0);
    await page.locator(".records tbody tr button").first().click();
    await page.getByText("Simulated training event").waitFor();
    await page.keyboard.press("Escape");
    await page.locator(".profile").click();
    await button("Sign out").click();
    await button("Sign up").waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "Registration, sign-in, dashboard, sample details and logout passed",
    );
  } finally {
    await browser.close();
  }
})();
