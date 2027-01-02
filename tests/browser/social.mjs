import { mkdirSync } from "node:fs";
import { loadEnv } from "vite";
import { fresh, applyCommand } from "../../supabase/functions/_shared/beta.ts";
import { recordSocial } from "../../supabase/functions/_shared/social.ts";
import { preview } from "vite";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright-core");
import assert from "node:assert/strict";

mkdirSync("work", { recursive: true });
const project = new URL(
  loadEnv("beta", process.cwd()).VITE_SUPABASE_URL,
).hostname.split(".")[0];
const now = Date.UTC(2026, 11, 30, 9),
  state = fresh(now);
const members = ["Raz", "Nir", "Maya", "Noa"].map((name, i) => ({
  name,
  id: String(i),
  goals: [
    {
      title: ["Gym", "Morning run", "Yoga", "Reading"][i],
      id: "g",
      done: 2,
      target: 3,
      streak: 3,
      weekly: true,
    },
  ],
}));
const comments = [
  "That last kilometre! Well done 🙌",
  "You got your sub-30! 🔥",
  "The downhill helped.",
  "What was your first split?",
  "6:08. Finally started slow enough.",
].map((text, i) => ({
  text,
  id: String(i),
  at: now - (10 - i) * 60000,
  author: ["2", "3", "1", "2", "1"][i],
  likes: i === 0 ? ["1", "3"] : i === 1 ? ["1"] : [],
}));
const groups = ["Run club", "Book club", "After hours"].map((name, i) => ({
  id: String(i),
  name,
  members,
  owner: "0",
  admin: {
    token: crypto.randomUUID(),
    approval: true,
    requests: [],
    expires: now + 7 * 86400000,
    uses: 0,
    max: 0,
  },
  unread: 1,
  seen: 0,
  posts: [
    {
      key: "p" + i,
      group: String(i),
      owner: String(i + 1),
      title: ["Morning run", "Read 20 pages", "Practice guitar"][i],
      at: now - (12 + i * 45) * 60000,
      caption: [
        "First time under 30 minutes!",
        "Finished the last chapter on the way home.",
        "Made it through the chorus without stopping.",
      ][i],
      metrics: [
        { amount: 5.02, seconds: 1782 },
        { amount: 24, detail: "The Left Hand of Darkness" },
        { seconds: 1800, detail: "Fingerpicking" },
      ][i],
      status: i ? "accepted" : "pending",
      evidence: i ? undefined : "submission",
      comments: i ? [] : comments,
      likes: ["2", "3"],
      replies: i
        ? []
        : [
            {
              to: "0",
              author: "1",
              id: "m",
              text: "You were right about starting slower.",
              at: now - 12000,
            },
          ],
    },
  ],
}));
const data = {
  name: "Raz",
  version: "1",
  vapid: "AQID",
  partner: null,
  state,
  social: { groups, me: "0" },
  friends: [],
  alerts: [],
  inbox: [
    {
      ownerName: "Nir",
      ownerId: "1",
      kind: "proof",
      title: "Morning run",
      status: "pending",
      id: "submission",
      stake: 0,
      proof: "Run 5 km",
      text: "5.02 km in 29:42",
      deadline: now + 7200000,
      submittedAt: now - 600000,
      remainingReviewers: 2,
    },
  ],
};

const server = await preview({
  preview: { host: "127.0.0.1", port: 5268, strictPort: true },
});
const b = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [390, 320, 1280]) {
    const p = await b.newPage({
      viewport: { width, height: 844 },
      serviceWorkers: "block",
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(3000);

    const session = structuredClone(data);
    const commands = [];
    await p.addInitScript((project) => {
      sessionStorage.setItem("commit-push-later", "yes");
      localStorage.setItem(
        "sb-" + project + "-auth-token",
        JSON.stringify({
          access_token: "mock",
          refresh_token: "mock",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: { id: "0" },
        }),
      );
    }, project);
    await p.route("https://**/*", async (route) => {
      if (!route.request().url().endsWith("/commit")) return route.abort();
      const b = route.request().postDataJSON(),
        p = session.social.groups
          .flatMap((g) => g.posts)
          .find((p) => p.key === b.post);
      if (b.action === "comment" || b.action === "reply")
        p[b.to ? "replies" : "comments"].push({
          id: crypto.randomUUID(),
          text: b.text,
          author: "0",
          likes: [],
          to: b.to,
          at: Date.now(),
        });
      if (b.action === "like")
        p.likes = b.on ? [...p.likes, "0"] : p.likes.filter((x) => x !== "0");
      if (b.command?.type === "review") {
        session.inbox[0].status = "accepted";
        session.social.groups[0].posts[0].status = "accepted";
      } else if (b.command) {
        commands.push(b.command);
        session.state = applyCommand(session.state, b.command, now, "Run club");
        recordSocial(
          session.state,
          b.command,
          groups.map((g) => ({ ...g, members: g.members.map((m) => m.id) })),
          "0",
        );
      }
      return route.fulfill({ json: session });
    });
    await p.goto("http://127.0.0.1:5268/#reviews");
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).first().click();
    const shot = async (name) => {
      await p.waitForTimeout(380);
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await p.screenshot({ path: "work/" + name + width + ".png" });
    };
    await p.locator(".feed-post").first().waitFor();
    await shot("feed");
    await click("People");
    await p.getByText("People in your groups · 3").waitFor();
    assert.equal(await p.getByRole("button", {name: "Add friend"}).count(), 0);
    await p.getByRole("button", {name: "Invite", exact: true}).waitFor();
    Object.assign(session.social, { incoming: [], outgoing: [] });
    await p.reload();
    await p.getByText("People in your groups · 3").waitFor();
    await shot("people");
    await p.locator(".people-row").first().locator("button").first().click();
    await p.getByText("Group member",{exact:true}).waitFor();
    await p.getByText("Mutual groups · 3").waitFor();
    await click("Add friend");
    await p.getByText("Send request",{exact:true}).waitFor();
    await shot("permission");
    await p.keyboard.press("Escape");
    await click("Back");
    await click("Feed");
    await click("Like");
    await click("Liked by 3");
    await p.getByText("Liked by · 3").waitFor();
    await click("Close");
    await click("Comments · 5");
    const box = p.getByLabel("Add a comment");
    assert.equal(await p.locator(".comment-row .post-author").count(), 2);
    await box.fill("x".repeat(501));
    await p.getByText("Remove 1 character", { exact: true }).waitFor();
    assert(
      await p.getByRole("button", { name: "Post", exact: true }).isDisabled(),
    );
    await box.fill("That’s awesome!");
    await p.keyboard.press("Escape");
    await click("Groups");
    await click("Feed");
    await click("Comments · 5");
    assert.equal(await box.inputValue(), "That’s awesome!");
    await shot("comments");
    await click("Post");
    await p.getByText("Comments · 6", { exact: true }).waitFor();
    await click("Close");
    await click("Private reply");
    const input = p.locator('textarea[aria-label="Private reply"]');
    await input.fill("Keep it up");
    await click("Send");
    await p.locator(".mine").waitFor();
    await shot("private");
    await click("Close");
    await click("Review proof →");
    await shot("proof");
    await click("Approve proof");
    await p.getByText("Approved", { exact: true }).first().waitFor();
    await click("Groups");
    await p.locator(".club-row").first().click();
    await shot("group");
    assert.equal(await p.locator(".week-strip .won").count(), 1);
    await p.getByText(/Weekly recap/).click();
    await p.getByText("Cheer the group", { exact: true }).waitFor();
    await click("Invite");
    await shot("invite");
    await p.locator(".circle-form summary").click();
    await p.getByLabel(/Maximum uses/).fill("");
    assert(
      await p
        .getByRole("button", { name: "Disable old link and replace" })
        .isDisabled(),
    );
    await p.getByLabel(/Maximum uses/).fill("-1");
    await shot("limits");
    assert(
      await p
        .locator(".invite-options")
        .evaluate((box) =>
          [...box.querySelectorAll("input,select")].every(
            (el) =>
              el.getBoundingClientRect().right <=
              box.getBoundingClientRect().right + 1,
          ),
        ),
    );
    assert(
      await p
        .getByRole("button", { name: "Disable old link and replace" })
        .isDisabled(),
    );
    await p.reload();
    await p.getByText("Invite to Run club").waitFor();
    await p.goBack();
    await click("Invite");
    await p.goto("http://127.0.0.1:5268/#profile");
    await shot("profile");
    await p.getByText("Open feed", { exact: true }).click();
    await click("Check in");
    await p.getByText("New goal", { exact: true }).first().click();
    await shot("create");

    await p.getByPlaceholder("Enter your goal").fill("Morning run");
    await click("Flexible weekly");
    await p.getByText("Written evidence", { exact: true }).click();
    await p.getByRole("combobox", { name: "Who verifies completion?" }).click();
    await p.getByRole("option", { name: "Group", exact: true }).click();
    await click("Review & sign");
    await click("Type name");
    await p.getByLabel("Type your name to sign").fill("Raz");
    await click("Create commitment");
    await click("Got it");
    assert.equal(commands[0].reviewGroup, "0");
    await p.goto("http://127.0.0.1:5268/#reviews");
    await click("Check in");
    await p.locator(".social-sheet .club-row").first().click();
    await p.getByLabel("Write proof").fill("Five kilometres before breakfast");
    await p.getByText("Add activity details").click();
    await p.getByLabel("Distance (km)").fill("5.02");
    await p.getByLabel("Minutes", { exact: true }).fill("29");
    await p.getByLabel("Seconds", { exact: true }).fill("42");
    await p.locator(".share-fields").getByText("5:55 / km").waitFor();
    await click("Submit evidence");
    await p.waitForTimeout(400);
    assert.equal(commands[1].share.metrics.seconds, 1782);
    assert.equal(session.state.posts[0].audience[0].proof, true);
    assert.deepEqual(errors, []);
    console.log("Passed", width);
    await p.close();
  }
} finally {
  await b.close();
  server.httpServer.close();
}
