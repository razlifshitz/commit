import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  db,
  serviceKey,
  key,
  url,
  ok,
  call,
  raw,
  user,
  group,
  action,
  circle,
  goal,
  uuid,
} from "./stack.mjs";
const users = [],
  sync = { type: "sync" };
let a, b, c, d, email, g, create, proof, post, fixture, photo;
const ids = () => users.map((u) => u.id);
const op = (act, args = {}) => group(act, { group: g.id, ...args });
const interact = (act, args = {}) => op(act, { post: post.key, ...args });
const join = () => group("join", { token: g.admin.token });
const review = (verdict = "accepted", args = {}) =>
  action({
    type: "review",
    ownerId: a.id,
    id: proof.id,
    kind: "proof",
    verdict,
    feedback: "Nice effort",
    ...args,
  });
const view = (r) => r.social.groups.find((x) => x.id === g.id);
const feed = (r) => view(r).posts[0];
const row = async () =>
  ok(await db.from("commit_groups").select().eq("id", g.id).single());
const alerts = async (u) =>
  ok(await db.from("commit_alerts").select().eq("owner", u.id));
const read = (keys) => ({ type: "readAlerts", keys });
const denied = async (u, body, pattern) => {
  const { error } = await call(u, body, 400);
  assert.match(error, pattern);
};
const rest = async (u, table, method = "GET", body) =>
  fetch(url + "/rest/v1/" + table, {
    method,
    headers: {
      apikey: key,
      Authorization: "Bearer " + (u?.token ?? key),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
before(async () => {
  for (const name of ["Raz", "Nir", "Maya", "Noa", "Email"])
    users.push(await user(name, name !== "Email"));
  [a, b, c, d, email] = users;
  for (const u of [a, b, c, d]) await call(u);
  g = await circle(a, [b, c]);
  ({ create, proof } = await goal(a, g));
  post = feed(await call(a, action(proof)));
  photo = (await goal(a, g, true, "Gym")).proof;
  fixture = {
    group: await row(),
    account: ok(
      await db.from("commit_accounts").select().eq("id", a.id).single(),
    ),
  };
});
// Restore only disposable fixture rows. Never reset the stack or touch other users.
beforeEach(async () => {
  ok(await db.from("commit_groups").update(fixture.group).eq("id", g.id));
  ok(await db.from("commit_accounts").update(fixture.account).eq("id", a.id));
});
after(async () => {
  for (const u of users) {
    const bucket = db.storage.from("commit-proof");
    const files = ok(await bucket.list(u.id));
    if (files.length)
      ok(await bucket.remove(files.map((f) => u.id + "/" + f.name)));
    ok(await db.auth.admin.deleteUser(u.id));
  }
});
describe("Auth and permissions", () => {
  test("missing session", async () => {
    assert.equal((await raw(null, sync)).status, 401);
  });
  test("invalid session", async () => {
    assert.equal((await raw({ token: "invalid" }, sync)).status, 401);
  });
  test("confirmed email without Google provider", async () => {
    assert.equal((await raw(email, sync)).status, 401);
  });
  test("body cannot switch accounts", async () => {
    assert.equal(
      (await call(b, { ...sync, id: a.id, owner: a.id })).social.me,
      b.id,
    );
  });
  test("non-POST refused", async () => {
    assert.equal((await raw(a, undefined, {}, "GET")).status, 405);
  });
  test("cron requires separate credential", async () => {
    assert.equal(
      (await raw(a, {}, { "x-commit-cron": "invalid" })).status,
      403,
    );
  });
  test("anonymous group reads denied", async () => {
    assert.equal((await rest(null, "commit_groups")).status, 401);
  });
  test("authenticated direct snapshot reads denied", async () => {
    assert.equal((await rest(a, "commit_accounts")).status, 403);
  });
  test("members cannot update roster directly", async () => {
    assert.equal(
      (
        await rest(b, "commit_groups?id=eq." + g.id, "PATCH", {
          name: "changed",
        })
      ).status,
      403,
    );
  });
  test("device records private", async () => {
    assert.equal((await rest(a, "commit_devices")).status, 403);
  });
});
describe("Groups and links", () => {
  const renew = (fields = {}) =>
    op("renew", { approval: false, days: 7, max: 1, ...fields });
  test("reject empty group name", () =>
    denied(a, group("create", { name: " " }), /characters/));
  test("reject overlong group name", () =>
    denied(a, group("create", { name: "x".repeat(49) }), /characters/));
  test("preview reveals no roster", async () => {
    assert.deepEqual(
      (await call(d, { ...sync, join: g.admin.token })).social.preview,
      {
        name: g.name,
        count: 3,
        approval: true,
        joined: false,
        requested: false,
      },
    );
  });
  test("request grants no immediate access", async () => {
    assert.equal(view(await call(d, join())), undefined);
  });
  test("duplicate request uses one slot", async () => {
    await call(d, join());
    await call(d, join());
    assert.equal((await row()).details.uses, fixture.group.details.uses + 1);
  });
  test("admin sees pending name", async () => {
    await call(d, join());
    assert.deepEqual(view(await call(a)).admin.requests, [
      { name: d.name, id: d.id },
    ]);
  });
  test("member cannot accept", () =>
    denied(b, op("accept", { member: d.id }), /admin/));
  test("owner can reject", async () => {
    await call(d, join());
    await call(a, op("reject", { member: d.id }));
    assert.deepEqual((await row()).details.requests, []);
  });
  test("owner can accept without disclosing prior posts", async () => {
    await call(d, join());
    await call(a, op("accept", { member: d.id }));
    assert.deepEqual(view(await call(d)).posts, []);
  });
  test("member cannot rotate invite", () => denied(c, renew(), /admin/));
  test("invalid duration rejected", () =>
    denied(a, renew({ days: 3 }), /duration/));
  test("negative limit rejected", () => denied(a, renew({ max: -1 }), /limit/));
  test("rotation invalidates old link", async () => {
    await call(a, renew());
    await denied(d, join(), /expired|revoked/);
  });
  test("revocation removes preview", async () => {
    await call(a, op("revoke"));
    assert.equal(
      (await call(d, { ...sync, join: g.admin.token })).social.preview,
      undefined,
    );
  });
  test("direct join consumes final use", async () => {
    const token = view(await call(a, renew())).admin.token;
    assert.equal(
      view(await call(d, group("join", { token }))).members.length,
      4,
    );
    assert.equal(
      (await call(a, { ...sync, join: token })).social.preview,
      undefined,
    );
  });
});
const like = (on = true, more = {}) => interact("like", { on, ...more });
const comment = (text) => interact("comment", { text });
const reply = (to = a.id, text = "private note") =>
  interact("reply", { to, text });
describe("Feed and reactions", () => {
  test("run metrics reach group", async () =>
    assert.deepEqual(feed(await call(b)).metrics, proof.share.metrics));
  test("outsiders cannot comment", () =>
    denied(d, comment("test"), /Group unavailable/));
  test("unknown post fails", () =>
    denied(
      b,
      interact("comment", { post: uuid(), text: "hey" }),
      /Check-in unavailable/,
    ));
  test("like identifies the authenticated member", async () =>
    assert.deepEqual(feed(await call(b, like(true, { author: d.id }))).likes, [
      b.id,
    ]));
  test("retry like is idempotent", async () => {
    await call(b, like());
    assert.deepEqual(feed(await call(b, like())).likes, [b.id]);
  });
  test("unlike preserves a second like", async () => {
    await call(b, like());
    await call(c, like());
    assert.deepEqual(feed(await call(b, like(false))).likes, [c.id]);
  });
  test("comment whitespace trimmed", async () =>
    assert.equal(
      feed(await call(c, comment(" hello "))).comments[0].text,
      "hello",
    ));
  test("blank comment fails", () => denied(c, comment(" "), /characters/));
  test("overlong comment fails", () =>
    denied(c, comment("x".repeat(501)), /characters/));
  test("comment reactions stay separate", async () => {
    const id = feed(await call(c, comment("hello"))).comments[0].id;
    const p = feed(await call(b, like(true, { comment: id })));
    assert.deepEqual(p.comments[0].likes, [b.id]);
    assert.deepEqual(p.likes, []);
  });
  test("invalid comment reaction fails", () =>
    denied(c, like(true, { comment: uuid() }), /Comment unavailable/));
  test("same version refresh sees new comments", async () => {
    const { version } = await call(a);
    assert((await call(a, { ...sync, version })).unchanged);
    await call(b, comment("yay"));
    assert.equal(feed(await call(a, { ...sync, version })).comments.length, 1);
  });
});
describe("Private replies", () => {
  test("recipient receives reply", async () => {
    await call(b, reply());
    assert.equal(feed(await call(a)).replies[0].text, "private note");
  });
  test("private text excluded from other member response", async () => {
    await call(b, reply());
    assert(!JSON.stringify(await call(c)).includes("private note"));
  });
  test("separate threads on same post", async () => {
    await call(b, reply());
    await call(c, reply(a.id, "second"));
    assert.deepEqual(
      feed(await call(b)).replies.map((m) => m.author),
      [b.id],
    );
  });
  test("author answers originating member", async () => {
    await call(b, reply());
    await call(a, reply(b.id, "thanks"));
    assert.equal(feed(await call(b)).replies.at(-1).text, "thanks");
  });
  test("no unsolicited author reply", () =>
    denied(a, reply(c.id), /conversation/));
  test("members cannot privately contact unrelated commenters", () =>
    denied(b, reply(c.id), /conversation/));
  test("no self reply", () => denied(a, reply(), /conversation/));
  test("whitespace rejected", () => denied(b, reply(a.id, " "), /characters/));
  test("thread read applies to sender only", async () => {
    await call(b, reply());
    await call(c, reply());
    const msgs = feed(
      await call(a, interact("readThread", { to: b.id })),
    ).replies;
    assert(msgs.find((m) => m.author === b.id).read);
    assert(!msgs.find((m) => m.author === c.id).read);
  });
  test("sender cannot mark own message read", async () => {
    await call(b, reply());
    await call(b, interact("readThread", { to: b.id }));
    assert(!feed(await call(a)).replies[0].read);
  });
});
describe("Verification and settlement", () => {
  test("both reviewers eligible", async () => {
    for (const u of [b, c])
      assert.equal((await call(u)).inbox[0].remainingReviewers, 2);
  });
  test("owner cannot approve", () => denied(a, review(), /Connect/));
  test("outsider cannot approve", () => denied(d, review(), /Connect/));
  test("wrong review kind rejected", () =>
    denied(b, review("accepted", { kind: "exception" }), /Connect/));
  test("later member cannot approve historical proof", async () => {
    await call(d, join());
    await call(a, op("accept", { member: d.id }));
    await denied(d, review(), /Connect/);
  });
  test("cannot unshare review group", () =>
    denied(a, { type: "sharing", goal: create.id, groups: [] }, /signed/));
  test("partial rejection remains pending", async () => {
    await call(c, review("rejected"));
    assert.equal((await call(b)).inbox[0].remainingReviewers, 1);
    assert.equal((await call(a)).state.evidence[0].status, "pending");
  });
  test("one decline per reviewer", async () => {
    await call(c, review("rejected"));
    await denied(c, review("rejected"), /review is unavailable/);
  });
  test("unanimous rejection", async () => {
    await call(b, review("rejected"));
    await call(c, review("rejected"));
    assert.equal((await call(a)).state.evidence[0].status, "rejected");
  });
  test("accept after partial decline", async () => {
    await call(b, review("rejected"));
    await call(c, review());
    assert.equal(feed(await call(a)).reviewer, c.name);
  });
  test("stale approval fails", async () => {
    await call(c, review());
    await denied(b, review(), /review is unavailable/);
  });
  test("simultaneous approvals release exactly once", async () => {
    const responses = await Promise.all([raw(b, review()), raw(c, review())]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 400]);
    const { state } = await call(a);
    assert.equal(state.ledger.filter((t) => t.kind === "release").length, 1);
    assert.equal(state.evidence[0].status, "accepted");
  });
});
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const jpg = readFileSync(new URL("./sample.jpg", import.meta.url));
const upload = async (image = jpg, status = 200) => {
  const id = uuid();
  const response = await call(
    a,
    {
      ...action({ ...photo, share: { groups: [g.id] }, photo: { id } }),
      image: image.toString("base64"),
    },
    status,
  );
  return { id, response };
};
const load = (id, ownerId) => ({ type: "photo", id, ownerId });
async function download(u, body) {
  const link = await call(u, body);
  const signed = new URL(link.url);
  assert.equal(signed.origin, url);
  const res = await fetch(signed);
  assert.equal(res.status, 200);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), jpg);
}
describe("Private photo storage", () => {
  test("owner can read original bytes", async () =>
    download(a, load((await upload()).id)));
  test("reviewer signed URL delivers JPEG", async () =>
    download(b, load((await upload()).id, a.id)));
  test("outsider cannot request URL", async () =>
    denied(d, load((await upload()).id, a.id), /unavailable/));
  test("wrong owner rejected", async () =>
    denied(b, load((await upload()).id, c.id), /unavailable/));
  test("storage bucket denies direct reads", async () => {
    const { id } = await upload();
    const r = await fetch(
      url + "/storage/v1/object/authenticated/commit-proof/" + a.id + "/" + id,
      { headers: { apikey: key, Authorization: "Bearer " + b.token } },
    );
    assert([400, 403, 404].includes(r.status));
  });
  test("invalid JPEG rejected", async () =>
    assert.match(
      (await upload(Buffer.from("hello"), 400)).response.error,
      /JPEG/,
    ));
  test("oversized proof rejected", async () =>
    assert.match(
      (await upload(Buffer.alloc(163841), 400)).response.error,
      /JPEG|smaller/,
    ));
  test("later group member cannot fetch photo", async () => {
    const { id } = await upload();
    await call(d, join());
    await call(a, op("accept", { member: d.id }));
    await denied(d, load(id, a.id), /unavailable/);
  });
});
async function delivery(mode) {
  const key = uuid(),
    owner = d.id,
    endpoint = "https://example.invalid/" + key;
  ok(await db.from("commit_alerts").insert({ key, owner, message: "test" }));
  ok(
    await db
      .from("commit_devices")
      .insert({ owner, endpoint, subscription: { endpoint } }),
  );
  try {
    execFileSync(
      "node_modules/.bin/deno",
      [
        "run",
        "--frozen",
        "--node-modules-dir=none",
        "--allow-env",
        "--allow-net=127.0.0.1:54321",
        "tests/local/delivery.ts",
        owner,
        key,
        mode,
      ],
      {
        env: {
          ...process.env,
          SUPABASE_URL: url,
          LOCAL_TEST_SERVICE: serviceKey,
        },
        stdio: ["ignore", "inherit", "inherit"],
      },
    );
    assert.equal((await alerts(d)).find((r) => r.key === key).sent, true);
  } finally {
    ok(await db.from("commit_devices").delete().eq("endpoint", endpoint));
  }
}
describe("Notifications and delivery", () => {
  test("both reviewers receive a pending request", async () => {
    for (const u of [b, c])
      assert((await alerts(u)).some((r) => r.key === a.id + ":" + proof.id));
  });
  test("private reply alert omits text", async () => {
    const previous = (await alerts(a)).length;
    await call(b, reply());
    const rows = await alerts(a);
    assert.equal(rows.length, previous + 1);
    assert(!JSON.stringify(rows).includes("private note"));
  });
  test("like retry sends just one alert", async () => {
    const count = (await alerts(a)).length;
    await call(b, like());
    await call(b, like());
    assert.equal((await alerts(a)).length, count + 1);
  });
  test("cannot mark another account alert read", async () => {
    const key = a.id + ":" + proof.id;
    await call(d, read([key]));
    assert.equal((await alerts(b)).find((r) => r.key === key).read_at, null);
  });
  test("read acknowledgement is stable on retry", async () => {
    const key = a.id + ":" + proof.id;
    await call(b, read([key]));
    const first = (await alerts(b)).find((r) => r.key === key).read_at;
    assert(first);
    await call(b, read([key]));
    assert.equal((await alerts(b)).find((r) => r.key === key).read_at, first);
  });
  test("unrecognized push provider rejected", () =>
    denied(
      b,
      {
        type: "subscribe",
        subscription: { endpoint: "https://example.invalid" },
      },
      /Unsupported/,
    ));
  test("only one worker claims concurrent delivery", () => delivery("race"));
  test("failed delivery waits for lease expiry and recovers", () =>
    delivery("retry"));
});
describe("Social notification destinations", () => {
  const matching = async (u, kind) =>
    (await alerts(u)).filter((r) =>
      r.key.startsWith("social:" + g.id + ":" + kind + ":"),
    );
  test("comments link to their original post and keep text off the lock screen", async () => {
    const n = (await matching(a, "comment")).length;
    await call(c, comment("private context"));
    const rows = await matching(a, "comment");
    assert.equal(rows.length, n + 1);
    const row = rows.find((r) => r.key.endsWith(":" + c.id + ":" + post.key));
    assert(row && !row.message.includes("private context"));
    await call(a, read([row.key]));
  });
  test("comment like targets the commenter rather than the post owner", async () => {
    const id = feed(await call(b, comment("good job"))).comments[0].id;
    await call(c, like(true, { comment: id }));
    assert(
      (await matching(b, "commentLike")).some((r) =>
        r.key.endsWith(c.id + ":" + post.key),
      ),
    );
  });
  test("private reply destination includes only the sender and post reference", async () => {
    await call(c, reply(a.id, "quiet"));
    assert(
      (await matching(a, "reply")).some(
        (r) =>
          r.key.endsWith(c.id + ":" + post.key) && !r.message.includes("quiet"),
      ),
    );
  });
  test("declined join request notifies the requester", async () => {
    const n = (await matching(d, "reject")).length;
    await call(d, join());
    await call(a, op("reject", { member: d.id }));
    assert.equal((await matching(d, "reject")).length, n + 1);
  });
  test("group cheer sends once to each other member", async () => {
    const counts = await Promise.all(
      users.slice(0, 4).map(async (u) => (await matching(u, "cheer")).length),
    );
    await call(a, op("encourage"));
    await call(a, op("encourage"));
    for (const [i, u] of users.slice(0, 4).entries())
      assert.equal(
        (await matching(u, "cheer")).length,
        counts[i] + Number(i === 1 || i === 2),
      );
  });
  test("pending reviewers receive only review alerts", async () => {
    assert(
      !(await matching(b, "checkin")).some((r) => r.key.endsWith(post.key)),
    );
  });
  test("a shared self check-in sends one readable alert across overlapping groups", async () => {
    const second = await circle(a, [b], "Overlap");
    const id = uuid();
    const r = await call(
      a,
      action({
        ...create,
        id,
        reviewGroup: undefined,
        sharedGroups: [g.id, second.id],
        draft: {
          ...create.draft,
          verification: "Self",
          evidence: "Self verification",
        },
      }),
    );
    const occurrence = r.state.occurrences.find((o) => o.goalId === id);
    const complete = action({ type: "complete", id: occurrence.id });
    await call(a, complete);
    const rows = (await alerts(b)).filter((r) =>
      r.key.endsWith(":complete:" + occurrence.id),
    );
    assert.equal(rows.length, 1);
    await call(b, read([rows[0].key]));
    assert(!(await alerts(d)).some((r) => r.key.endsWith(occurrence.id)));
  });
});
describe("Alert recovery and goal changes", () => {
  test("undo restores only selected notifications in the current account", async () => {
    const keys = (await alerts(c)).slice(0, 2).map((r) => r.key);
    assert.equal(keys.length, 2);
    await call(c, read(keys));
    await call(d, { ...read(keys), unread: true });
    assert(
      (await alerts(c))
        .filter((r) => keys.includes(r.key))
        .every((r) => r.read_at),
    );
    await call(c, { ...read([keys[0]]), unread: true });
    const rows = await alerts(c);
    assert.equal(rows.find((r) => r.key === keys[0]).read_at, null);
    assert(rows.find((r) => r.key === keys[1]).read_at);
  });
  test("ending a signed goal immediately alerts assigned reviewers without exposing reasons", async () => {
    await call(
      a,
      action({
        type: "end",
        id: create.id,
        expectedStake: 3000,
        ink: create.ink,
        reasons: ["Other"],
        note: "private explanation",
      }),
    );
    const find = async (u) =>
      (await alerts(u)).find((r) =>
        r.key.startsWith("ending:" + a.id + ":" + create.id + ":"),
      );
    for (let i = 0; i < 25 && !(await find(b)); i++)
      await new Promise((r) => setTimeout(r, 40));
    for (const u of [b, c])
      assert(!(await find(u)).message.includes("private explanation"));
    assert.equal(await find(d), undefined);
  });
});
