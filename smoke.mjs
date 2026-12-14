import { chromium } from "playwright-core";
import assert from "node:assert/strict";
process.env.RADAR_TEST = "1";
delete process.env.TINYFISH_API_KEY;
process.env.PORT = "4186";
const { server } = await import("./server.mjs");
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  server.listen(4186, "127.0.0.1");
  const page = await browser.newPage();
  // Exercise the paid-feature UI with no API credential in this process.
  await page.route("**/status", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), fish: true },
    });
  });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", (e) => console.log(e.message) || errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });

  await page.goto("http://127.0.0.1:4186/");
  const click = (t) =>
    page.getByRole("button", { name: t, exact: true }).first().click();
  const nav = (t) =>
    page.locator(".topnav .links").getByRole("link", { name: t, exact: true }).click();

  // Verify Overview preview & theme toggle persistence across pages
  await page.waitForSelector("#list .row-item");
  await click("Python");
  await click("Remote");
  await page.click("#theme");
  assert.equal(
    await page.evaluate(() => document.documentElement.getAttribute("data-theme")),
    "dark",
  );

  // Sign in / create account
  await click("Sign in");
  await page.selectOption("select[name=action]", "Create account");
  await page.fill("[name=name]", "smokeuser");
  await page.fill("[name=password]", "test-only-passphrase");
  await click("Save");
  await page.waitForSelector('#account:has-text("smokeuser")');

  // Travel to Discover page while retaining theme & account
  await nav("Discover");
  await page.waitForSelector("#search");
  assert.equal(
    await page.evaluate(() => document.documentElement.getAttribute("data-theme")),
    "dark",
  );
  await click("Data science");
  if (await page.locator("#agentEnabled").count()) {
    await click("6-hour digest");
    await page.waitForSelector("[name=topic]");
    assert.match(await page.inputValue("[name=topic]"), /Data science/);
    assert.match(await page.locator("dialog").innerText(), /6 AM/);
    await click("Close");
    await page.uncheck("#agentEnabled");
  }
  assert.equal(await page.inputValue("#search [name=role]"), "Data science");
  await page.fill("#search [name=role]", "");
  await click("My profile");
  await page.fill("[name=skills]", "JavaScript,SQL");
  await click("Save");
  await page.selectOption("#search [name=type]", "Internship");
  if (await page.locator("#agentEnabled").count()) {
    assert.equal(await page.isChecked("#agentEnabled"), false);
  }
  await page.click("#search button[type=submit]");
  await page.waitForSelector("#search button[type=submit]:enabled", {
    timeout: 65000,
  });
  console.log(
    await page.locator("#logs").innerText(),
    await page.locator("article.job-card").count(),
  );
  await click("Save");

  // Travel to Tracker page, verify persistence across reload
  await nav("Tracker");
  await page.waitForSelector("article.job-card");
  await click("Add note");
  await page.fill("[name=note]", "Check eligibility");
  await click("Save");
  const saved = page.waitForResponse(
    (r) =>
      r.url().endsWith("/save") &&
      r.request().postData()?.includes('"stage":"Applied"'),
  );
  await page.selectOption("[name=status0]", "Applied");
  await saved;
  await page.reload();
  assert.ok(page.url().endsWith("/tracker"));
  assert.equal(await page.inputValue("[name=status0]"), "Applied");
  assert.ok(
    (await page.locator("article.job-card").innerText()).includes("Check eligibility"),
  );

  // Travel to Insights page and verify stats + cached Discover skills
  await nav("Insights");
  await page.waitForSelector(".big");
  assert.match(await page.locator(".big").first().innerText(), /1/);

  // Travel to Sources & Profile pages
  await nav("Sources");
  await page.waitForSelector("h1:has-text('Source directory')");
  await click("Search employers in Discover");
  await page.waitForURL("**/discover?focus=targets");
  await page.waitForSelector("#search [name=targets]:visible");
  await nav("Profile");
  await page.waitForSelector("#profileForm");
  await page.fill("#profileForm [name=role]", "Frontend intern");
  await click("React");
  assert.equal(await page.inputValue("#profileForm [name=role]"), "Frontend intern");
  await page.click("#theme");
  assert.equal(
    await page.evaluate(() => document.documentElement.getAttribute("data-theme")),
    "light",
  );
  assert.equal(await page.inputValue("#profileForm [name=role]"), "Frontend intern");

  // Verify mobile layout across every page
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/", "/discover", "/tracker", "/insights", "/sources", "/profile"]) {
    await page.goto("http://127.0.0.1:4186" + path);
    await page.waitForSelector("main h1");
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      path,
    );
  }
  console.log(errors);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.closeAllConnections?.();
  server.close();
}
