import { localAssets } from "./local-assets.mjs";
// Run with Chrome installed and playwright-core available in the test environment.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright-core");
import { fresh } from "../../supabase/functions/_shared/beta.ts";
import assert from "node:assert/strict";
import crypto from "node:crypto";
const browser = await chromium.launch({ channel: "chrome" });
const canonical = "https://commit-with-friends.vercel.app";
const original = "https://commit-friends-raz.vercel.app";
try {
  for (const mode of [
    "aliases",
    "reverse-aliases",
    "normal",
    "direct-tab",
    "opener-only",
    "channel-only",
    "queued",
    "suspended",
    "coop",
    "cancel",
    "retry",
    "blocked",
    "desktop",
  ]) {
    const origin = mode === "aliases" ? original : canonical;
    const target = mode === "reverse-aliases" ? original : canonical;
    const ctx = await browser.newContext({
      userAgent: mode === "desktop" ? "Chrome" : "iPhone",
      viewport: { width: 390, height: 844 },
    });
    ctx.setDefaultTimeout(9500);
    let calls = 0,
      challenge,
      attempts = 0;
    await ctx.addInitScript((mode) => {
      Object.defineProperty(navigator, "standalone", { value: true });
      // Chromium can resume the opener as soon as the sheet closes, even
      // before Playwright receives "close". Gate reads until explicit resume.
      if (mode === "suspended" && !location.search.includes("code=")) {
        const get = Storage.prototype.getItem;
        Storage.prototype.getItem = function (key) {
          if (key === "commit-login-result" && !window.testResumed) return null;
          return get.call(this, key);
        };
      }
      if (mode === "queued" || mode === "suspended")
        delete window.BroadcastChannel;
      if (
        location.search.includes("code=") &&
        (mode === "opener-only" || mode === "channel-only")
      ) {
        // Isolate the callback from the original tab's storage.
        Object.defineProperty(window, "localStorage", {
          value: sessionStorage,
        });
        if (mode === "opener-only") delete window.BroadcastChannel;
        else window.opener = null;
      }
      if (mode === "direct-tab") {
        delete window.BroadcastChannel;
        if (location.search.includes("code=")) {
          Object.defineProperty(window, "localStorage", {
            value: sessionStorage,
          });
          window.opener.postMessage = () => {};
        }
      }
      if (mode === "blocked") window.open = () => null;
    }, mode);
    const a = await ctx.newPage();
    const client = await ctx.newCDPSession(a);
    await ctx.route("https://**/*", async (route) => {
      const r = route.request(),
        u = new URL(r.url());

      if (u.origin === origin || u.origin === target) return localAssets(route);
      const p = u.pathname;
      if (p.endsWith("/authorize")) {
        attempts++;
        challenge = u.searchParams.get("code_challenge");
        assert.equal(u.searchParams.get("redirect_to"), origin + "/");
        return route.fulfill({
          contentType: "text/html",
          body: '<script>location.replace("https://example.org/mock")</script>',
        });
      }
      if (p === "/mock" && mode === "suspended") {
        await client.send("Page.setWebLifecycleState", { state: "frozen" });
      }
      if (p === "/mock")
        return route.fulfill({
          contentType: "text/html",
          headers:
            mode === "coop" || mode === "queued" || mode === "suspended"
              ? { "Cross-Origin-Opener-Policy": "same-origin" }
              : {},
          body:
            '<script>location.replace("' +
            target +
            "/?" +
            (mode === "cancel" || (mode === "retry" && attempts === 1)
              ? "error=access_denied"
              : "code=" + crypto.randomUUID()) +
            '")</script>',
        });
      let json = {};
      if (p.endsWith("/settings")) json = { external: { google: true } };
      if (p.endsWith("/token")) {
        const b = r.postDataJSON();
        assert.equal(
          crypto
            .createHash("sha256")
            .update(b.code_verifier)
            .digest("base64url"),
          challenge,
        );
        calls++;
        json = {
          access_token: "mock",
          refresh_token: "local",
          user: { id: "demo" },
          expires_in: 3600,
          token_type: "bearer",
        };
      }
      if (p.endsWith("/commit"))
        json = {
          vapid: "AQID",
          state: fresh(Date.now()),
          name: "Simulator",
          friends: [],
          inbox: [],
          partner: null,
        };
      return route.fulfill({
        json,
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    });
    await a.goto(origin);
    const popup = mode === "suspended" ? ctx.waitForEvent("page") : null;
    await a.getByText("Continue with Google").click();
    if (popup) {
      const sheet = await popup;
      if (!sheet.isClosed())
        await sheet.waitForEvent("close", { timeout: 5000 });
      assert.equal(calls, 0);
      await client.send("Page.setWebLifecycleState", { state: "active" });
      await a.evaluate(() => {
        window.testResumed = true;
        window.dispatchEvent(new Event("focus"));
      });
    }
    if (mode === "retry") {
      await a.getByText(/Sign-in cancelled/).waitFor();
      await a.getByText("Continue with Google").click();
    }
    if (mode === "cancel") {
      await a.getByText(/Sign-in cancelled/).waitFor();
      assert.equal(calls, 0);
    } else {
      await a
        .locator("nav")
        .waitFor()
        .catch(async (err) => {
          for (const x of ctx.pages()) console.log(x.url().split("?")[0]);
          throw err;
        });
      assert.equal(
        await a.evaluate(() => localStorage.getItem("commit-login-result")),
        null,
      );
      await a.reload();
      await a
        .locator("nav")
        .waitFor()
        .catch(async (err) => {
          for (const x of ctx.pages()) console.log(x.url().split("?")[0]);
          throw err;
        });
      assert.equal(calls, 1);
      assert.equal(
        await a.evaluate(() => sessionStorage.getItem("commit-login-result")),
        null,
      );
    }
    for (const page of ctx.pages()) {
      if (page !== a && !page.isClosed())
        await page.waitForEvent("close", { timeout: 2000 });
    }
    assert.equal(ctx.pages().length, 1);
    console.log(mode, "passed");
    await ctx.close();
  }
} finally {
  await browser.close();
}
