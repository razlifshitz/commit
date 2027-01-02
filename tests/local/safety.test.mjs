import assert from "node:assert/strict";
import test from "node:test";
import {
  action,
  call,
  circle,
  db,
  goal,
  group,
  key,
  ok,
  raw,
  url,
  user,
  uuid,
} from "./stack.mjs";

async function fixture(t) {
  const people = [];
  t.after(async () => {
    for (const u of people) await db.auth.admin.deleteUser(u.id);
  });
  for (const name of ["Owner", "Reviewer", "Backup"]) {
    const u = await user(name);
    people.push(u);
    await call(u);
  }
  return people;
}
const pair = async (a, b) =>
  call(b, {
    type: "accept",
    token: (await call(a, { type: "invite" })).invite,
  });
const remove = (g, u) => ({ type: "removeMember", group: g.id, member: u.id });
const leave = (g) => ({ type: "leaveGroup", group: g.id });
const erase = { type: "deleteAccount", confirmation: "DELETE" };

test("admin removal revokes pending proof even for a close friend, backup can still approve", async (t) => {
  const [a, b, c] = await fixture(t);
  await pair(a, b);
  const g = await circle(a, [b, c]);
  const { proof } = await goal(a, g);
  await call(a, action(proof));
  assert.equal((await call(b)).inbox.length, 1);
  await call(b, remove(g, c), 400);
  await call(a, remove(g, a), 400);
  await call(a, remove(g, b));
  const after = await call(b);
  assert.equal(after.inbox.length, 0);
  assert.equal(after.social.groups.length, 0);
  assert.equal(after.friends.length, 1);
  assert(!after.alerts.some((x) => x.key.includes(proof.id)));
  await call(b, group("join", { token: g.admin.token }), 400);
  const review = action({
    type: "review",
    id: proof.id,
    kind: "proof",
    ownerId: a.id,
    verdict: "accepted",
    feedback: "Good job",
  });
  await call(b, review, 400);
  await call(c, review);
  assert.equal((await call(a)).state.evidence[0].status, "accepted");
});
test("last reviewer leaves, all open stakes are returned once, empty group closes", async (t) => {
  const [a, b] = await fixture(t);
  const g = await circle(a, [b]);
  const { proof } = await goal(a, g);
  await call(a, action(proof));
  await call(b, leave(g));
  await call(b, leave(g), 400);
  const { state: s } = await call(a);
  assert.equal(s.goals[0].state, "cancelled");
  assert(
    (await call(a)).alerts.some((x) => x.key === "unassigned:" + s.goals[0].id),
  );
  assert.equal(s.evidence[0].status, "cancelled");
  assert.equal(s.balanceCents, 50000);
  assert.equal(s.forfeitedCents, 0);
  assert.equal(s.protectedCents, 0);
  assert.equal(s.ledger.filter((l) => l.kind === "release").length, 3);
  await call(a, leave(g));
  assert.deepEqual(
    ok(await db.from("commit_groups").select().eq("id", g.id)),
    [],
  );
});
test("unfriending is reciprocal and keeps independent group access", async (t) => {
  const [a, b, c] = await fixture(t);
  await pair(a, b);
  const g = await circle(a, [b]);
  const { create, proof } = await goal(a, g);
  await call(a, action(proof));
  await call(
    a,
    action({
      ...create,
      id: uuid(),
      reviewGroup: undefined,
      reviewerIds: [b.id],
      draft: { ...create.draft, title: "Private run" },
    }),
  );
  await call(c, { type: "unfriend", member: b.id }, 400);
  const next = await call(a, { type: "unfriend", member: b.id });
  assert.equal(next.friends.length, 0);
  assert.deepEqual(next.state.goals.map((x) => x.state), [
    "active",
    "cancelled",
  ]);
  const friend = await call(b);
  assert.equal(friend.inbox.length, 1);
  assert.equal(friend.friends.length, 0);
  assert.equal(friend.social.groups.length, 1);
});
test("account deletion clears uploads, requests, owned data and auth, transfers group", async (t) => {
  const [a, b, c] = await fixture(t);
  await pair(a, c);
  const g = await circle(a, [b, c]);
  const pending = await circle(b, [], "Later");
  await call(a, group("join", { token: pending.admin.token }));
  const bucket = db.storage.from("commit-proof");
  ok(
    await bucket.upload(
      a.id + "/" + uuid(),
      new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
      { contentType: "image/jpeg" },
    ),
  );
  await call(a, { type: "deleteAccount" }, 400);
  assert.deepEqual(await call(a, erase), { deleted: true });
  assert.equal((await raw(a, { type: "sync" })).status, 401);
  assert.equal(ok(await bucket.list(a.id)).length, 0);
  for (const table of ["commit_accounts", "commit_deletions"]) {
    assert.deepEqual(ok(await db.from(table).select().eq("id", a.id)), []);
  }
  const groups = (await call(b)).social.groups;
  assert.equal(groups.find((x) => x.id === g.id).owner, b.id);
  assert.equal(
    groups.find((x) => x.id === pending.id).admin.requests.length,
    0,
  );
  assert.equal((await call(c)).friends.length, 0);
});
test("display acknowledgement is scoped to a single ticket and idempotent", async (t) => {
  const [a] = await fixture(t);
  const ticket = uuid();
  ok(
    await db.from("commit_alerts").insert({
      owner: a.id,
      key: "test",
      message: "Test",
      receipts: [ticket],
    }),
  );
  for (const x of [uuid(), ticket, ticket]) {
    const response = await fetch(url + "/functions/v1/commit?displayed=" + x, {
      method: "POST",
      headers: { apikey: key },
    });
    assert.equal(response.status, 200);
  }
  assert.deepEqual(
    ok(await db.from("commit_alerts").select().eq("owner", a.id).single())
      .displayed,
    [ticket],
  );
});

test("stale membership confirmation cannot transfer to a different successor", async (t) => {
  const [a, b, c] = await fixture(t);
  const g = await circle(a, [b, c]);
  const { version } = await call(a);
  await call(b, leave(g));
  await call(a, { ...leave(g), version }, 400);
  assert.equal((await call(c)).social.groups[0].owner, a.id);
});
test("private operational tables and lifecycle RPCs reject client credentials", async (t) => {
  const [a] = await fixture(t);
  for (
    const path of [
      "commit_deletions",
      "commit_health",
      "rpc/commit_disconnect",
      "rpc/commit_signal",
      "rpc/commit_displayed",
    ]
  ) {
    const post = path.startsWith("rpc/");
    const payload = path.endsWith("signal")
      ? { kind: "heartbeat" }
      : path.endsWith("displayed")
      ? { ticket: uuid() }
      : { people: [], clubs: [], removing: null };
    const response = await fetch(url + "/rest/v1/" + path, {
      method: post ? "POST" : "GET",
      headers: {
        apikey: key,
        Authorization: "Bearer " + a.token,
        "Content-Type": "application/json",
      },
      body: post ? JSON.stringify(payload) : undefined,
    });
    assert.equal(response.status, 403, path);
  }
});
test("health endpoint returns only status and reports incident without error content", async (t) => {
  const [a] = await fixture(t);
  await call(a, { type: "clientError", detail: "never store this" });
  const health = await fetch(url + "/functions/v1/commit/health");
  assert.equal(health.status, 503);
  assert.deepEqual(await health.json(), { healthy: false });
  const row = ok(
    await db.from("commit_health").select().eq("code", "client").single(),
  );
  assert.deepEqual(Object.keys(row).sort(), ["code", "hits", "last_seen"]);
});

test("a fresh invite does not restore a removed reviewer's old posts or photos", async (t) => {
  const [a, b, c] = await fixture(t);
  const g = await circle(a, [b, c]);
  const { proof } = await goal(a, g, true);
  const { readFileSync } = await import("node:fs");
  const image = readFileSync(new URL("./sample.jpg", import.meta.url)).toString(
    "base64",
  );
  const getPhoto = { type: "photo", id: proof.photo.id, ownerId: a.id };
  try {
    await call(a, { ...action(proof), image });
    await call(b, getPhoto);
    await call(a, remove(g, b));
    const renewed = await call(
      a,
      group("renew", { group: g.id, days: 1, max: 1, approval: false }),
    );
    await call(
      b,
      group("join", { token: renewed.social.groups[0].admin.token }),
    );
    const after = await call(b);
    assert.equal(after.social.groups[0].posts.length, 0);
    assert.equal(after.inbox.length, 0);
    await call(b, getPhoto, 400);
    await call(c, getPhoto);
  } finally {
    ok(
      await db.storage.from("commit-proof").remove([
        a.id + "/" + proof.photo.id,
      ]),
    );
  }
});

test("only the owner can rename or disband a group and dependent goals are released", async (t) => {
  const [owner, member, other] = await fixture(t);
  const g = await circle(owner, [member, other]);
  const second = await circle(owner, [other], "Other");
  const task = await goal(member, g);
  await call(member, action(task.proof));
  const edit = group("edit", {
    group: g.id,
    previousName: g.name,
    name: "New club",
  });
  await call(member, edit, 400);
  await call(owner, { ...edit, name: "  " }, 400);
  await call(owner, { ...edit, avatar: "https://example.invalid/a.jpg" }, 400);
  await call(owner, edit);
  assert.equal((await call(member)).social.groups[0].name, "New club");
  const disband = { type: "deleteGroup", group: g.id, confirmation: "DELETE" };
  await call(member, disband, 400);
  await call(owner, { ...disband, confirmation: "" }, 400);
  await call(owner, disband);
  await call(owner, disband, 400);
  const after = await call(member);
  assert.equal(after.social.groups.length, 0);
  assert.equal(after.state.goals[0].state, "cancelled");
  assert.equal(after.state.balanceCents, 50000);
  assert.equal(after.state.evidence[0].status, "cancelled");
  assert.deepEqual((await call(other)).social.groups.map((x) => x.id), [
    second.id,
  ]);
  assert.equal((await call(owner)).inbox.length, 0);
});
test("profile photos reject arbitrary content and remote trackers", async (t) => {
  const [a] = await fixture(t);
  for (
    const avatar of [
      "https://example.invalid/photo",
      "data:image/svg+xml,test",
      "data:image/jpeg;base64,AAAA",
      "x".repeat(25000),
    ]
  ) {
    await call(a, { type: "profilePhoto", avatar }, 400);
  }
  assert.equal(
    (await call(a, { type: "profilePhoto", avatar: null })).state.avatar,
    undefined,
  );
});
