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
  await page.route("**/status", async route=>{
    const response = await route.fetch()
    await route.fulfill({response,json:{...await response.json(),fish:true}})
  })
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", (e) => console.log(e.message) || errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  await page.goto("http://127.0.0.1:4186/");
  const click = (t) =>
    page.getByRole("button", { name: t, exact: true }).first().click();
  await click("Sign in");
  await page.selectOption("select[name=action]", "Create account");
  await page.fill("[name=name]", "smokeuser");
  await page.fill("[name=password]", "test-only-passphrase");
  await click("Save");
  await page.waitForSelector('#account:has-text("smokeuser")');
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
  await page.click("#search button");
  await page.waitForSelector("#search button:enabled", { timeout: 65000 });
  console.log(
    await page.locator("#logs").innerText(),
    await page.locator("article").count(),
  );
  await click("Save");
  await click("Tracker");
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
  await click("Tracker");
  assert.equal(await page.inputValue("[name=status0]"), "Applied");
  assert.ok(
    (await page.locator("article").innerText()).includes("Check eligibility"),
  );
  await click("Insights");
  assert.match(await page.locator(".big").first().innerText(), /1/);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const tab of ["Sources", "Tracker", "Insights", "Discover"]) {
    await click(tab);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      tab,
    );
  }
  console.log(errors);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.close();
}
