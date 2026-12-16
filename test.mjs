import { chromium } from "playwright";
import { strict as assert } from "node:assert";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(2500);
  page.on("pageerror", console.error);
  await page.goto("http://localhost:4321/");
  await page.getByText("Welcome home").waitFor();
  await page.goto("http://localhost:4322/");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await page.getByRole("checkbox").first().click();
  await page.reload();
  assert.equal(await page.locator(".number").innerText(), "3 / 9");
  await page.setViewportSize({ width: 375, height: 800 });
  for (const [tab, type] of [
    ["Groceries", "item"],
    ["Notes", "note"],
    ["Pantry", "supply"],
    ["Recipes", "recipe"],
  ]) {
    await click(tab);
    await click("Add " + type);
    await page.fill("[name=title]", "Test " + type);
    if (type === "recipe") await page.fill("[name=ingredient0]", "Carrots");
    await click("Save " + type);
    await page.getByText("Test " + type, { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 375);
  }
  await page
    .getByRole("button", { name: "Add ingredients to groceries" })
    .last()
    .click();
  await page.getByText("Carrots").waitFor();
} finally {
  await browser.close();
}
