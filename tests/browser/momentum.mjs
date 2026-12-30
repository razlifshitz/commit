import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright-core");
import { preview, loadEnv } from "vite";
import {
  fresh,
  applyCommand,
  progress,
  decide,
  cheer,
  receivedCheers,
} from "../../supabase/functions/_shared/beta.ts";
import { wallTime, getWallet, releaseOccurrence } from "../../src/engine.ts";
import assert from "node:assert/strict";

const project = new URL(
  loadEnv("beta", process.cwd()).VITE_SUPABASE_URL,
).hostname.split(".")[0];
const server = await preview({
  preview: { host: "127.0.0.1", port: 5259, strictPort: true },
});
const browser = await chromium.launch({ channel: "chrome" });

try {
  for (const width of [390, 320, 1280]) {
    let now = wallTime("2026-12-30", "11:00", "Asia/Jerusalem");
    const start = wallTime("2026-12-28", "11:00", "Asia/Jerusalem"),
      peer = { name: "Nir Example", id: "peer" };
    let state = fresh(start);
    const create = (title, at, opts = {}) => {
      state = applyCommand(
        state,
        {
          type: "create",
          ink: [[1, 2, 30, 10, 45, 9]],
          id: crypto.randomUUID(),
          draft: {
            title,
            frequency: "Flexible weekly",
            days: [0],
            weeklyTarget: 4,
            date: "2026-12-30",
            time: "23:00",
            endDate: null,
            stake: 0,
            mode: "commitment",
            verification: "Friend",
            strictness: "Strict",
            friend: "Nir",
            evidence: "Photo evidence",
            proof: "Visit gym",
            ...opts,
          },
        },
        at,
        peer.name,
      );
      state.goals.at(-1).reviewerIds = [peer.id];
    };
    create("Gym", start);
    for (const at of [start, now, now]) {
      let id = crypto.randomUUID();
      state = applyCommand(
        state,
        {
          type: "proof",
          id,
          occurrence: state.occurrences.find((o) => o.status === "active").id,
          photo: {
            id: crypto.randomUUID(),
            size: 123,
            type: "image/jpeg",
            name: "proof.jpg",
          },
          text: "",
        },
        at,
        peer.name,
      );
      state = decide(
        state,
        {
          type: "review",
          kind: "proof",
          id,
          verdict: "accepted",
          feedback: "Great!",
        },
        at,
        peer,
        null,
      );
    }
    create("Read 20 pages", now, {
      frequency: "Daily",
      proof: "Photo of book",
    });
    create("Meditate for 10 min", now, {
      frequency: "Daily",
      verification: "Self",
      evidence: "Self verification",
      proof: "Confirm meditation",
    });
    state = releaseOccurrence(state, state.occurrences.at(-1).id, now);
    const seed = structuredClone(state);
    const request = {
      ownerId: "peer",
      ownerName: "Casey",
      kind: "proof",
      title: "Afternoon walk",
      status: "pending",
      id: crypto.randomUUID(),
      stake: 15,
      proof: "Walk around the block",
      text: "Walk complete",
      deadline: now - 1000,
      submittedAt: now - 2000,
      remainingReviewers: 1,
    };
    let failDecision = true,
      decisions = 0;
    let syncFails = false,
      writes = 0;
    let other = structuredClone(state);
    const sender = { id: "demo", friends: ["peer"], snapshot: state };
    const receiver = { id: "peer", friends: ["demo"], snapshot: other };
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    page.setDefaultTimeout(5000);
    page.on("pageerror", (e) => console.log("error", e.message));
    await page.route("https://**/*", async (route) => {
      const u = new URL(route.request().url());
      if (u.pathname.endsWith("/commit")) {
        const body = route.request().postDataJSON();
        if (body.type === "sync" && syncFails) return route.abort();
        if (body.type !== "sync") writes++;
        if (body.type === "cheer")
          state = cheer({ ...sender, snapshot: state }, [receiver], body, now);
        if (body.type === "photo")
          return route.fulfill({
            json: { url: "http://127.0.0.1:5259/commit-192.png" },
          });
        if (body.command?.type === "review") {
          decisions++;
          if (failDecision) return route.abort();
          assert.equal(body.command.expectedRemaining, 1);
          assert.equal(body.command.beforeDeadline, false);
          assert.equal(body.command.feedback, "Please include distance");
          request.status = "rejected";
        } else if (body.type === "action")
          state = applyCommand(state, body.command, now, peer.name);
        return route.fulfill({
          json: {
            state,
            version: String(state.revision),
            name: "Robin",
            vapid: "AQID",
            partner: "Casey",
            friends: [
              {
                name: "Casey",
                id: "peer",
                streak: { current: 1, best: 1 },
                goals: progress(other, "me", null),
                cheers: receivedCheers(other, "demo", state, now),
              },
            ],
            alerts: [
              {
                key: "plan-morning:2026-12-30",
                message: "Time to plan",
                created: new Date(now).toISOString(),
                read_at: null,
              },
              {
                key: "friend:peer",
                message: "Joined",
                created: new Date(now).toISOString(),
                read_at: null,
              },
            ],
            inbox: [request],
          },
        });
      }
      const p = u.pathname;
      if (p.endsWith("/token"))
        return route.fulfill({
          json: {
            access_token: "test",
            refresh_token: "mock",
            expires_in: 3600,
            user: { id: "demo" },
            token_type: "bearer",
          },
        });
      return route.abort();
    });
    await page.addInitScript((project) => {
      sessionStorage.setItem("commit-push-later", "yes");
      localStorage.setItem(
        "sb-" + project + "-auth-token",
        JSON.stringify({
          access_token: "demo",
          refresh_token: "demo",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: { id: "demo" },
        }),
      );
    }, project);
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    const base = "http://127.0.0.1:5259/";
    const fits = async () =>
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    await page.goto(base);
    await page.getByText("2-day streak", { exact: true }).waitFor();
    await page.evaluate(() => document.fonts.ready);
    await fits();
    await page.screenshot({ path: "work/commitment-" + width + ".png" });
    assert.equal(await page.locator(".ct-days .done").count(), 2);
    assert.equal(await page.locator(".ct-bars .filled").count(), 3);
    assert(!/₪|wallet|stake/i.test(await page.locator("body").innerText()));
    await page.getByText("Up next · Your next deadline").waitFor();
    await page.context().setOffline(true);
    await page.getByText(/Offline · Changes/).waitFor();
    assert(
      await page
        .locator(".ct-card")
        .first()
        .getByText("Add photo")
        .isDisabled(),
    );
    syncFails = true;
    await page.context().setOffline(false);
    await page.getByText("Retry sync").waitFor();
    syncFails = false;
    await click("Retry sync");
    await page.locator(".sync-warning").waitFor({ state: "detached" });
    assert.equal(writes, 0);
    await page.evaluate(
      () => (location.hash = "alert/plan-morning:2026-12-30"),
    );
    await page
      .locator(".sheet-inner")
      .getByText("Up next · Read 20 pages")
      .waitFor();
    await page.locator(".sheet-inner").getByText("Add photo").click();
    await page.getByRole("dialog").waitFor();
    await page.keyboard.press("Escape");
    await page.evaluate(() => (location.hash = "reviews"));
    await page
      .getByLabel("Feedback (optional)")
      .fill("Please include distance");
    await click("Reject");
    await page.getByText(/forfeits/).waitFor();
    await click("Cancel");
    assert.equal(decisions, 0);
    await click("Reject");
    await click("Confirm rejection");
    await page.getByText(/Decision unconfirmed/).waitFor();
    assert.equal(
      await page.getByLabel("Feedback (optional)").inputValue(),
      "Please include distance",
    );
    failDecision = false;
    await click("Refresh request");
    await click("Reject");
    await click("Confirm rejection");
    await page.getByText("Rejected · Casey · Afternoon walk").waitFor();
    await page.locator(".send-cheer").first().click();
    await page.getByText("Cheered", { exact: true }).waitFor();
    assert.equal(state.cheers.length, 1);
    await fits();
    const win = progress(state, "peer", null)[0];
    other = cheer(
      receiver,
      [{ ...sender, snapshot: state }],
      { recipient: "demo", goal: win.id, win: win.last },
      now,
    );
    await page.goto(base + "#today");
    await page.reload();
    await page.getByText(/Casey cheered you on for Gym/).click();
    await page.getByText("Cheers received · 1").waitFor();
    await fits();
    await page.evaluate(() => (location.hash = "today"));
    await click("Not today");
    await click("Undo");
    await click("Plan for today");
    await page.locator(".ct-week").getByText("Add photo").waitFor();
    await page.locator(".ct-note").click();
    await page.getByText("Proof approved!").waitFor();
    assert(
      !/₪|protected/i.test(await page.locator(".sheet-inner").innerText()),
    );
    await click("Awesome!");
    await page.locator(".ct-card").first().getByText("Add photo").click();
    await page.getByRole("dialog").waitFor();
    assert(
      !/₪|reserved|stake/i.test(await page.getByRole("dialog").innerText()),
    );
    assert(
      await page.getByRole("button", { name: "Submit evidence" }).isDisabled(),
    );
    const note = page.getByLabel("Photo note");
    await note.fill("Keep this note");
    await page.keyboard.press("Escape");
    await click("Keep editing");
    assert.equal(await note.inputValue(), "Keep this note");
    await click("Close");
    await click("Discard");
    await page.evaluate(() => (location.hash = "insights"));
    await page.getByText("Progress adds up.").waitFor();
    await page.getByText(/All-time badges/).click();
    await page.getByText("First step", { exact: true }).waitFor();
    assert.equal(await page.locator(".badge-grid .earned").count(), 1);
    await fits();
    await page.screenshot({ path: "work/badges-" + width + ".png" });
    assert(
      !/₪|wallet|financial history/i.test(
        await page.locator("body").innerText(),
      ),
    );
    state = fresh(now);
    await page.goto(base + "#today");
    await page.reload();
    await page.locator(".ct-hero").click();
    await click("Gym 3 times a week");
    assert.equal(await page.locator("#commitment-title").inputValue(), "Gym");
    assert.equal(
      await page
        .getByRole("button", { name: "Flexible weekly", exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
    await page.locator("#commitment-title").fill("Morning run");
    assert.equal(
      await page
        .locator(".mode-picker button")
        .first()
        .getAttribute("aria-pressed"),
      "true",
    );
    await page.locator(".mode-picker button").last().click();
    await page.getByText("₪25", { exact: true }).waitFor();
    await page.locator(".mode-picker button").first().click();
    await fits();
    await page
      .getByLabel("Proof requirements")
      .fill("Photo of my running shoes");
    await page.goto(base + "#profile");
    await page.locator("#commitment-title").waitFor({ state: "detached" });
    await page.goto(base + "#create");
    assert.equal(
      await page.locator("#commitment-title").inputValue(),
      "Morning run",
    );
    await click("Review & sign");
    await page
      .locator(".proof-rule")
      .getByText(/What counts/)
      .waitFor();
    assert.match(
      await page.locator(".proof-rule").innerText(),
      /Photo of my running shoes/,
    );
    if (width === 390) {
      await click("Type name");
      await page.getByLabel("Type your name to sign").fill("רז");
      await fits();
    } else {
      const signature = page.locator('svg[aria-label="Draw your signature"]');
      await signature.scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      const rect = await signature.boundingBox();
      await page.mouse.move(rect.x + 15, rect.y + 18);
      await page.mouse.down();
      await page.mouse.move(rect.x + 115, rect.y + 44, { steps: 9 });
      await page.mouse.up();
    }
    await click("Create commitment");
    await page.getByText("Commitment signed.", { exact: false }).waitFor();
    assert.equal(state.goals[0].stake, 0);
    assert.equal(state.ledger.length, 1);
    state = seed;
    create("Staked jog", now, { frequency: "Daily", mode: "stake", stake: 15 });
    await page.goto(base + "#today");
    await page.reload();
    await page.locator(".wallet-pill").waitFor();
    const focusButton = page.locator(".focus-step").getByText("Add photo");
    assert((await focusButton.boundingBox()).y < 844);
    await focusButton.click();
    await page.getByRole("dialog").waitFor();
    await page.keyboard.press("Escape");
    await page.getByText(/Weekly challenge/).waitFor();
    assert.equal(getWallet(state).reserved, 15);
    await page.goto(base + "#wallet");
    await page.locator(".reservation-row").first().waitFor();
    assert.equal(await page.locator(".reservation-row").count(), 1);
    assert.match(
      await page.locator(".reservation-row").innerText(),
      /Staked jog/,
    );
    await fits();
    assert.equal(await page.getByText("₪0", { exact: true }).count(), 0);
    await fits();
    // Saturday is the last day of the Sunday-based week.
    now = wallTime("2027-01-02", "11:00", "Asia/Jerusalem");
    state = fresh(now);
    create("Saturday gym", now, { weeklyTarget: 1, date: "2027-01-02" });
    await page.goto(base + "#today");
    await page.reload();
    await page.getByText("0 of 1 done", { exact: true }).waitFor();
    const daily = page.locator(".ct-card:not(.ct-week)");
    await daily.getByText("Saturday gym").waitFor();
    await daily.getByText(/Due today/).waitFor();
    assert.equal(await page.getByText("Add photo", { exact: true }).count(), 1);
    assert.equal(await page.getByText(/Nothing due today/).count(), 0);
    state = applyCommand(
      state,
      {
        type: "proof",
        id: crypto.randomUUID(),
        occurrence: state.occurrences[0].id,
        text: "",
        photo: {
          id: crypto.randomUUID(),
          size: 123,
          type: "image/jpeg",
          name: "gym.jpg",
        },
      },
      now,
      peer.name,
    );
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await daily.getByText("Pending verification").waitFor();
    assert.equal(await page.getByText("Add photo", { exact: true }).count(), 0);
    await fits();

    // A second device completes slot one while this device has an unsent draft.
    state = fresh(now);
    create("Journal", now, {
      weeklyTarget: 2,
      date: "2027-01-02",
      evidence: "Written evidence",
      proof: "Send a note",
    });
    await page.reload();
    await click("Write proof");
    const dialog = page.getByRole("dialog");
    const draft = dialog.getByRole("textbox");
    await draft.fill("My second entry");
    const picker = dialog.getByRole("combobox");
    await picker.waitFor();
    const [first, second] = state.occurrences;
    const id = crypto.randomUUID();
    state = applyCommand(
      state,
      { type: "proof", id, occurrence: first.id, text: "My first entry" },
      now,
      peer.name,
    );
    state = decide(
      state,
      { type: "review", kind: "proof", id, verdict: "accepted", feedback: "" },
      now,
      peer,
      null,
    );
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await dialog.getByText(/That deadline closed/).waitFor();
    const submit = dialog.getByRole("button", { name: "Submit evidence" });
    assert(await submit.isDisabled());
    await picker.click();
    await page.getByRole("option", { name: /Due / }).click();
    assert.equal(await draft.inputValue(), "My second entry");
    await submit.click();
    await dialog.getByText(/Sent to/).waitFor();
    assert.equal(state.evidence.at(-1).occurrenceId, second.id);
    assert.equal(state.evidence.at(-1).text, "My second entry");
    await fits();
    console.log(
      width,
      "Saturday deadline, pending review and explicit draft reassignment passed",
    );
    console.log(
      width,
      "reconnect, cheers, milestones, template, next step, optional planning, decision, proof, insights, signed creation and mixed wallet passed",
    );
    await page.close();
  }
} finally {
  await browser.close();
  server.httpServer.close();
}
