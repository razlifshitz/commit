import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import {
  fresh,
  inbox,
  applyCommand,
  MAX_PHOTO,
} from "../supabase/functions/_shared/beta.ts";
import { getWallet, assertState, wallTime } from "../src/engine.ts";
const now = wallTime("2026-12-28", "12:00", "Asia/Jerusalem");
const id = () => crypto.randomUUID();
const goal = (options = {}) => ({
  type: "create",
  ink: [[1, 2, 30, 10, 45, 9]],
  id: id(),
  draft: {
    title: "Practice",
    frequency: "One-time",
    days: [0],
    weeklyTarget: 3,
    date: "2026-12-28",
    time: "21:00",
    endDate: null,
    stake: 5,
    verification: "Friend",
    strictness: "Balanced",
    friend: "untrusted",
    evidence: "Photo evidence",
    proof: "Practice for 20 minutes",
    ...options,
  },
});
const proof = (s) => ({
  type: "proof",
  id: id(),
  occurrence: s.occurrences.at(-1).id,
  text: "Practice session",
  photo: { id: id(), type: "image/jpeg", name: "proof.jpg", size: MAX_PHOTO },
});
test("two accounts start independently and allow more than ten photos per person in one day", () => {
  const a = fresh(now),
    b = fresh(now);
  for (const [s, partner] of [
    [a, "Ben"],
    [b, "Raz"],
  ]) {
    let current = s;
    assert.deepEqual(getWallet(current), {
      total: 500,
      atRisk: 0,
      reserved: 0,
      available: 500,
    });
    for (let i = 0; i < 12; i++) {
      current = applyCommand(current, goal(), now, partner);
      current = applyCommand(current, proof(current), now, partner);
    }
    const requests = inbox(current, partner);
    assert.equal(requests.length, 12);
    assert.deepEqual(inbox(current, "untrusted"), []);
    assert.equal(current.goals[0].friend, partner);
    assert.equal(getWallet(current).reserved, 60);
    assert(!JSON.stringify(requests).includes("balanceCents"));
    for (const r of requests) {
      const cmd = {
        type: "review",
        id: r.id,
        kind: "proof",
        verdict: "accepted",
        feedback: "Good work",
      };
      assert.throws(() => applyCommand(current, cmd, now, partner, false));
      assert.throws(() => applyCommand(current, cmd, now, "third party", true));
      current = applyCommand(current, cmd, now, partner, true);
      current = applyCommand(current, cmd, now, partner, true);
    }
    assert.equal(getWallet(current).available, 500);
    assert.equal(current.protectedCents, 6000);
    assertState(JSON.parse(JSON.stringify(current)));
  }
  assert.equal(getWallet(a).reserved, 0);
  assert.equal(getWallet(b).reserved, 0);
});
test("beta denies demo actions, forged actors, oversize proof and unpaired friend goals", () => {
  const s = fresh(now);
  assert.throws(() => applyCommand(s, goal(), now, null));
  assert.throws(() =>
    applyCommand(s, goal({ verification: "Simulated AI" }), now, "Partner"),
  );
  assert.throws(() =>
    applyCommand(s, { type: "advance", id: id() }, now, null),
  );
  const created = applyCommand(s, goal(), now, "Alex");
  const cmd = proof(created);
  assert.throws(() =>
    applyCommand(
      created,
      { type: "complete", id: cmd.occurrence },
      now,
      "Alex",
    ),
  );
  assert.throws(() =>
    applyCommand(
      created,
      { ...cmd, photo: { ...cmd.photo, size: MAX_PHOTO + 1 } },
      now,
      "Alex",
    ),
  );
  assert.throws(() =>
    applyCommand(
      created,
      { type: "topup", id: id(), amount: 1 },
      now,
      "Alex",
      true,
    ),
  );
});
test("a friend can extend and excuse one stake without creating a completion", () => {
  let s = applyCommand(fresh(now), goal(), now, "Alex");
  const occurrence = s.occurrences[0].id,
    deadline = s.occurrences[0].dueAt;
  for (const kind of ["extension", "excuse"]) {
    const key = id();
    s = applyCommand(
      s,
      { type: "exception", kind, id: key, occurrence, text: "Travel delayed" },
      now,
      "Alex",
    );
    s = applyCommand(
      s,
      {
        type: "review",
        kind: "exception",
        id: key,
        verdict: "approved",
        feedback: "OK",
      },
      now,
      "Alex",
      true,
    );
    if (kind === "extension")
      assert.equal(s.occurrences[0].dueAt, deadline + 86400000);
  }
  assert.equal(s.occurrences[0].status, "excused");
  assert.equal(getWallet(s).available, 500);
  assert.equal(s.protectedCents, 0);
});
test("Postgres pairs once, rejects self, expiration and reuse, and keeps account rows private", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create schema auth;create schema storage;create table auth.users(id uuid primary key);create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create role anon;create role authenticated;create role service_role bypassrls;",
    );
    await db.exec(
      readFileSync("supabase/migrations/202612280001_beta.sql", "utf8"),
    );
    const [a, b, c, token] = [id(), id(), id(), id()];
    for (const key of [a, b, c]) {
      await db.query("insert into auth.users values ($1)", [key]);
      await db.query(
        "insert into public.commit_accounts(id,name,snapshot) values($1,$2,$3)",
        [key, key, JSON.stringify(fresh(now))],
      );
    }
    const connect = (who) =>
      db.query("select public.commit_pair($1,$2)", [who, token]);
    await db.query(
      "update public.commit_accounts set invite=$1, expires=now()-interval '1 second' where id=$2",
      [token, a],
    );
    await assert.rejects(connect(b));
    await db.query(
      "update public.commit_accounts set expires=now()+interval '1 day' where id=$1",
      [a],
    );
    await assert.rejects(connect(a));
    await db.exec("set role authenticated");
    await assert.rejects(db.query("select * from public.commit_accounts"));
    await assert.rejects(connect(b));
    await db.exec("reset role;set role service_role");
    await connect(b);
    await assert.rejects(connect(c));
    const rows = (
      await db.query(
        "select id,partner,invite,snapshot from public.commit_accounts",
      )
    ).rows;
    assert.equal(rows.find((r) => r.id === a).partner, b);
    assert.equal(rows.find((r) => r.id === b).partner, a);
    assert.equal(rows.find((r) => r.id === c).partner, null);
    for (const r of rows) {
      assert.equal(r.invite, null);
      assertState(r.snapshot);
    }
    await db.exec("reset role");
    await db.exec(
      readFileSync("supabase/migrations/202612290001_friends.sql", "utf8"),
    );
    await db.exec("set role service_role");
    await db.exec("reset role");
    await db.exec(readFileSync("supabase/migrations/202612300002_notification_center.sql","utf8"));
    await db.exec("set role service_role");
    const renew = () =>
      db.query(
        "update public.commit_accounts set invite=$1,expires=now()+interval '1 day' where id=$2",
        [token, a],
      );
    await renew();
    await assert.rejects(connect(b));
    await assert.rejects(connect(a));
    await connect(c);
    const notices=(await db.query("select owner,key,read_at from public.commit_alerts")).rows;
    assert.equal(notices.length,2);
    assert.ok(notices.some(n=>n.owner===a && n.key==="friend:"+c && !n.read_at));
    assert.ok(notices.some(n=>n.owner===c && n.key==="friend:"+a && !n.read_at));
    await assert.rejects(connect(c));
    assert.deepEqual(
      (
        await db.query(
          "select friends from public.commit_accounts where id=$1",
          [a],
        )
      ).rows[0].friends,
      [b, c],
    );
    assert.deepEqual(
      (
        await db.query(
          "select friends from public.commit_accounts where id=$1",
          [c],
        )
      ).rows[0].friends,
      [a],
    );
  } finally {
    await db.close();
  }
});
test("scheduler wakes for reminders, deadlines and Jerusalem midnight", async () => {
  const { nextWake } = await import("../supabase/functions/_shared/beta.ts");
  const s = applyCommand(fresh(now), goal(), now, "Casey");
  const due = s.occurrences[0].dueAt;
  for (const [at, next] of [
    [now, due - 7200000],
    [due - 7200000, due - 1800000],
    [due - 1800000, due],
    [due, wallTime("2026-12-29", "00:00", "Asia/Jerusalem")],
  ])
    assert.equal(Date.parse(nextWake(s, at)), next);
});
const ink = [[1, 2, 60, 30, 28, 16]];
test("signatures required, ending keeps open stakes, reasons and history, archive after resolution", () => {
  const draft = goal({
    frequency: "Daily",
    verification: "Self",
    evidence: "Self verification",
  });
  for (const bad of [
    null,
    [],
    [[1, 2]],
    [[1, 1, 2, 2, 3, 3]],
    [[1, 2, 60, 30, 500, 3]],
  ])
    assert.throws(() =>
      applyCommand(fresh(now), { ...draft, ink: bad }, now, "Alex"),
    );
  const s = applyCommand(fresh(now), draft, now, "Alex");
  const send = (type, extra = {}) =>
    applyCommand(s, { type, id: draft.id, ...extra }, now, "Alex");
  const end = {
    expectedStake: 500,
    ink,
    reasons: ["Other"],
    note: "Moving away",
  };
  for (const args of [
    { note: "" },
    { ink: [] },
    { expectedStake: 0 },
    { reasons: [] },
  ])
    assert.throws(() => send("end", { ...end, ...args }));
  for (const type of ["delete", "archive", "cancel"])
    assert.throws(() => send(type));
  const done = send("end", end);
  assert.equal(getWallet(done).reserved, 5);
  assert.equal(done.goals[0].ending.note, end.note);
  assert.equal(JSON.stringify(done).includes('"ink"'), false);
  assert.throws(() =>
    applyCommand(done, { type: "resume", id: draft.id }, now, "Alex"),
  );
  const completed = applyCommand(
    done,
    { type: "complete", id: s.occurrences[0].id },
    now,
    "Alex",
  );
  const archived = applyCommand(
    completed,
    { type: "archive", id: draft.id },
    now + 86400000,
    "Alex",
  );
  assert.equal(archived.occurrences.length, 1);
  assert.equal(archived.goals[0].archived, true);
  assert.equal(getWallet(archived).available, 500);
  assert.equal(getWallet(send("quit", end)).available, 495);
});
test("edits preserve current terms, future goals with no history can be deleted", () => {
  const a = goal({ frequency: "Daily" });
  const s = applyCommand(fresh(now), a, now, "Alex");
  const b = { ...goal({ frequency: "Daily", stake: 20 }), editId: a.id };
  const updated = applyCommand(s, b, now, "Alex");
  assert.equal(updated.occurrences.length, 1);
  assert.equal(updated.occurrences[0].stakeCents, 500);
  const next = applyCommand(
    updated,
    { type: "pause", id: b.id },
    now + 86400000,
    "Alex",
  );
  assert.equal(next.occurrences.at(-1).stakeCents, 2000);
  const removed = applyCommand(
    updated,
    { type: "delete", id: b.id },
    now,
    "Alex",
  );
  assert.equal(removed.goals.length, 1);
  assert.deepEqual(removed.ledger, s.ledger);
});
test("same-name friends see progress but only assigned reviewers see reasons and evidence", async () => {
  const { progress } = await import("../supabase/functions/_shared/beta.ts");
  const one = id(),
    two = id();
  const draft = goal({ frequency: "Daily" });
  let s = applyCommand(fresh(now), draft, now, "Alex");
  s.goals[0].reviewerIds = [one];
  s = applyCommand(s, proof(s), now, "Alex");
  s = applyCommand(
    s,
    {
      type: "end",
      ink,
      id: draft.id,
      reasons: ["Other"],
      note: "Private note",
      expectedStake: 500,
    },
    now,
    "Alex",
  );
  assert.equal(inbox(s, "Alex", one, two).length, 1);
  assert.equal(inbox(s, "Alex", two, two).length, 0);
  assert.equal(progress(s, two, two)[0].open, 1);
  assert.equal(progress(s, two, two)[0].ending.note, "");
  assert.deepEqual(progress(s, two, two)[0].ending.reasons, []);
  const feed = progress(s, one, null);
  assert.equal(feed[0].ending.note, "Private note");
  for (const k of ["signedAt", "proof", "stake", "balanceCents", "photo"])
    assert(!JSON.stringify(feed).includes(k));
});
test("any selected reviewer can approve once, unrelated friends cannot decide and unanimous declines reject", async () => {
  const { decide, selectedReviewers, progress } =
    await import("../supabase/functions/_shared/beta.ts");
  const a = { id: id(), name: "Alex" },
    b = { id: id(), name: "Alex" },
    third = { id: id(), name: "Alex" };
  const ids = [a.id, b.id];
  assert.throws(() => selectedReviewers([third.id], [a, b]));
  assert.throws(() => selectedReviewers([b.id, b.id], [a, b]));
  assert.deepEqual(selectedReviewers(ids, [a, b]), [a, b]);
  let s = applyCommand(fresh(now), goal(), now, "Alex, Alex");
  s.goals[0].reviewerIds = ids;
  const evidence = proof(s);
  s = applyCommand(s, evidence, now, "Alex, Alex");
  const approve = {
    id: evidence.id,
    type: "review",
    kind: "proof",
    verdict: "accepted",
    feedback: "Good",
  };
  const decline = { ...approve, verdict: "rejected" };
  assert.equal(progress(s, third.id, null)[0].open, 1);
  assert.throws(() => decide(s, approve, now, third, null));
  const waiting = decide(s, decline, now, a, null);
  assert.equal(waiting.evidence[0].status, "pending");
  assert.throws(() => decide(waiting, decline, now, a, null));
  assert.equal(
    decide(waiting, decline, now, b, null).evidence[0].status,
    "rejected",
  );
  const passed = decide(waiting, approve, now, b, null);
  assert.equal(passed.protectedCents, 500);
  assert.equal(passed.evidence[0].reviewer, b.name);
  assert.throws(() => decide(passed, approve, now, a, null));
  assert.equal(decide(s, approve, now, a, null).protectedCents, 500);
});
