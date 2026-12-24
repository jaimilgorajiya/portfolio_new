import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome" });
try {
  for (const [width, height, reducedMotion] of [
    [1366, 768, "no-preference"],
    [390, 844, "no-preference"],
    [390, 844, "reduce"],
  ]) {
    const p = await b.newPage({
      viewport: { width, height },
      reducedMotion,
      deviceScaleFactor: 0.5,
    });
    p.on("pageerror", console.error);
    await p.goto("http://127.0.0.1:3080", { waitUntil: "networkidle" });
    await p.waitForTimeout(1000);
    await p.screenshot({ path: "/tmp/hero" + width + reducedMotion + ".png" });
    await p.click("header button");
    await p.click('dialog a[href="#Work"]');
    await p.waitForTimeout(1800);
    console.log(
      width,
      reducedMotion,
      await p.evaluate(() => [
        document.body.scrollWidth,
        document.querySelector("#Work").getBoundingClientRect().top,
      ]),
    );
    await p.locator("article button").first().click({ timeout: 3000 });
    await p.keyboard.press("Escape");
    await p.evaluate(() => scrollTo(0, 0));
    await p.waitForTimeout(300);
    console.log(await p.evaluate(() => scrollY));
  }
} finally {
  await b.close();
}
