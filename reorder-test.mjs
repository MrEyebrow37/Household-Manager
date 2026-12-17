import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await b.newPage({
    viewport: { width: 375, height: 750 },
    hasTouch: true,
  });
  p.setDefaultTimeout(3000);
  p.on("pageerror", console.error);
  await p.goto("http://localhost:4384/");
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await click("Notes");
  await click("Add note");
  await p.fill("[name=title]", "Pack");
  for (const name of ["Socks", "Shirt", "Boots"]) {
    await click("Add task");
    await p.locator("[placeholder=Task]").last().fill(name);
  }
  await p
    .locator("dialog .grip")
    .first()
    .dragTo(p.locator("dialog .grip").last(), {
      targetPosition: { x: 14, y: 36 },
    });
  assert.deepEqual(
    await p
      .locator("[placeholder=Task]")
      .evaluateAll((ns) => ns.map((n) => n.value)),
    ["Shirt", "Boots", "Socks"],
  );
  await click("Save note");
  await click("Pack");
  const labels = p.locator("[placeholder=Task]");
  assert.deepEqual(await labels.evaluateAll((ns) => ns.map((n) => n.value)), [
    "Shirt",
    "Boots",
    "Socks",
  ]);
  await p.locator(".grip").last().scrollIntoViewIfNeeded();
  const cd = await p.context().newCDPSession(p);
  const start = await p.locator(".grip").last().boundingBox(),
    end = await p.locator(".grip").first().boundingBox();
  for (const [type, y] of [
    ["touchStart", start.y + 20],
    ["touchMove", end.y + 5],
    ["touchEnd", 0],
  ])
    await cd.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: y ? [{ x: start.x + 13, y }] : [],
    });
  await click("Save note");
  await p.reload();
  await click("Notes");
  await click("Pack");
  assert.deepEqual(await labels.evaluateAll((ns) => ns.map((n) => n.value)), [
    "Socks",
    "Shirt",
    "Boots",
  ]);
  await p.locator(".grip").first().press("ArrowDown");
  assert.deepEqual(await labels.evaluateAll((ns) => ns.map((n) => n.value)), [
    "Shirt",
    "Socks",
    "Boots",
  ]);
  console.log("passed");
} finally {
  await b.close();
}
