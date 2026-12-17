import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await b.newPage({ viewport: { width: 375, height: 750 } });
  p.setDefaultTimeout(3000);
  p.on("pageerror", console.error);
  p.on("dialog", (d) => d.accept());
  await p.goto("http://localhost:4384");
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const folder = async (name) => {
    await click("New folder");
    await p.fill("[name=folderName]", name);
    await click("Save folder");
    await click("Edit folder");
    await click("Close");
  };
  await click("Notes");
  await folder("Trips");
  await folder("Coast");
  await click("Add note");
  await p.fill("[name=title]", "Pack");
  for (const name of ["Boots", "Maps", "Hat"]) {
    await click("Add task");
    await p.locator("[placeholder=Task]").last().fill(name);
  }
  await p.getByText("Saved", { exact: true }).waitFor();
  await p.reload();
  await click("Notes");
  await click("Pin");
  assert.equal(
    await p
      .locator(".titleRows")
      .innerText()
      .then((s) => s.includes("Boots")),
    false,
  );
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 375);
  await click("Pack");
  await p.getByLabel("Complete task 1", { exact: true }).click();
  await p.getByText(/Completed/).click();
  assert(await p.locator(".tasks input[type=checkbox]").last().isChecked());
  await click("Delete task Maps");

  await p.selectOption("[name=folder]", { label: "Trips" });
  await click("Save note");
  await p.getByRole("button", { name: /Trips 1/ }).click();
  await click("Edit folder");
  await p.getByLabel("Share with household").check();
  await click("Save folder");
  await p.getByText(/Trips · Shared/).waitFor();
  await click("Trash note");
  await p.getByRole("button", { name: "Trash 1" }).click();
  await click("Restore");
  await p.getByRole("button", { name: /Trips \/ Coast 0/ }).click();
  await click("Edit folder");
  await click("Delete folder");
  await p.getByRole("button", { name: /Trips 1/ }).click();
  await click("Edit folder");
  await p.fill("[name=folderName]", "Travel");
  await click("Save folder");
  await p.reload();
  await click("Notes");
  await p.getByRole("button", { name: "Travel 1" }).click();
  await p.getByText("Pack", { exact: true }).waitFor();
  assert(await p.getByRole("button", { name: "Unpin" }).isVisible());
  await click("Pack");
  assert.equal(await p.inputValue("[placeholder=Task]"), "Hat");
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 375);
  console.log("passed");
} finally {
  await b.close();
}
