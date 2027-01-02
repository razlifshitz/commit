import { localAssets } from "./local-assets.mjs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright-core");
import assert from "node:assert/strict";
import crypto from "node:crypto";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const context = await browser.newContext({ userAgent: "iPhone" });
  await context.route("https://unrelated.invalid/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<button>Open</button><script>window.received=[];window.addEventListener("message",e=>received.push(e.data))</script>',
    }),
  );
  const page = await context.newPage();
  await page.goto("https://unrelated.invalid/");
  const target = "https://commit-with-friends.vercel.app";
  await context.route(target + "/**", localAssets);
  const popup = context.waitForEvent("page");
  await page.evaluate(
    (url) => {
      window.child = open(url);
    },
    target + "/?code=" + crypto.randomUUID(),
  );
  const child = await popup;
  await child.getByText("Finishing sign-in…").waitFor();
  await page.evaluate(
    (o) => child.postMessage({ type: "commit-opener-ready", id: "bad" }, o),
    target,
  );
  await child.getByText("Waiting for the original Commit window.").waitFor();
  assert.equal(await page.evaluate(() => received.length), 0);
  assert.equal(
    await child.evaluate(() => new URL(location.href).searchParams.has("code")),
    false,
  );
  console.log("Untrusted opener received no messages. URL cleared.");
} finally {
  await browser.close();
}
