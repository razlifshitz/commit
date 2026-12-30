import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fresh,
  applyCommand,
  decide,
  progress,
  inbox,
} from "../supabase/functions/_shared/beta.ts";
import {
  assertState,
  getWallet,
  hasWallet,
  openingSnapshot,
  reconcile,
  wallTime,
  migrateState,
} from "../src/engine.ts";
import { analytics } from "../src/analytics.ts";
import { planningAlerts } from "../supabase/functions/_shared/planning.ts";
const now = wallTime("2026-12-30", "08:00", "Asia/Jerusalem");
const id = () => crypto.randomUUID(),
  friend = { name: "Nir", id: id() },
  ink = [[1, 2, 30, 10, 45, 9]];
const make = (s, changes = {}, editId) =>
  applyCommand(
    s,
    {
      id: id(),
      type: "create",
      ink,
      editId,
      draft: {
        title: "Gym",
        mode: "commitment",
        stake: 0,
        frequency: "Flexible weekly",
        weeklyTarget: 4,
        time: "20:00",
        date: "2026-12-30",
        days: [],
        endDate: null,
        verification: "Self",
        strictness: "Strict",
        evidence: "Self verification",
        proof: "Go to gym",
        ...changes,
      },
    },
    now,
    friend.name,
  );
import { focus, milestones } from "../src/progressCoach.ts";
import {
  cheer,
  receivedCheers,
  DAY,
} from "../supabase/functions/_shared/beta.ts";
const done = (s, t = now) =>
  applyCommand(
    s,
    {
      type: "complete",
      id: s.occurrences.find((o) => o.status === "active").id,
    },
    t,
    null,
  );
test("focus uses local deadlines before flexible plans and a skip has no penalty", () => {
  let s = make(fresh(now));
  const pick = focus(s);
  assert.equal(pick.planOnly, true);
  const c = {
    type: "plan",
    id: pick.task.id,
    occurrence: pick.task.occurrence.id,
    date: "2026-12-30",
  };
  const skipped = applyCommand(s, { ...c, choice: "skip" }, now, null);
  assert.equal(focus(skipped), undefined);
  assert.deepEqual(skipped.ledger, s.ledger);
  assert.deepEqual(skipped.occurrences, s.occurrences);
  s = applyCommand(s, { ...c, choice: "plan" }, now, null);
  assert.equal(focus(s).planOnly, false);
  s = make(make(s, { frequency: "Daily", title: "Last" }), {
    frequency: "Daily",
    title: "Soon",
    time: "08:45",
  });
  assert.equal(focus(s).task.title, "Soon");
  assert.match(focus(s).reason, /45 min/);
  s = reconcile(s, now + 46 * 60000);
  assert.equal(focus(s).task.title, "Last");
});
test("next step learns local completion times and offers a fresh start after a miss", () => {
  let s = make(fresh(now), { frequency: "Daily" });
  for (let i = 0; i < 3; i++)
    s = done(reconcile(s, now + i * DAY), now + i * DAY);
  s = reconcile(s, now + 3 * DAY);
  assert.match(focus(s).reason, /usually/);
  assert.equal(milestones(s).weekly, 3);
  assert.equal(milestones(s).earned, 2);
  assert.match(focus(reconcile(s, now + 4 * DAY)).reason, /fresh start/);
});
test("pending proof and exceptions are suppressed, late approvals count in submission week", () => {
  let s = make(fresh(now), {
    frequency: "Daily",
    verification: "Friend",
    evidence: "Written evidence",
    strictness: "Balanced",
  });
  s.goals[0].reviewerIds = [friend.id];
  s = reconcile(s, now + 3 * DAY);
  const occurrence = s.occurrences.at(-1).id,
    proof = id();
  const asked = applyCommand(
    s,
    {
      type: "exception",
      kind: "excuse",
      id: id(),
      text: "Feeling ill",
      occurrence,
    },
    now + 3 * DAY,
    friend.name,
  );
  assert.equal(focus(asked), undefined);
  s = applyCommand(
    s,
    { type: "proof", id: proof, occurrence, text: "Legs and back" },
    now + 3 * DAY,
    friend.name,
  );
  assert.equal(focus(s), undefined);
  assert.equal(milestones(s).earned, 0);
  s = decide(
    s,
    {
      type: "review",
      id: proof,
      kind: "proof",
      verdict: "accepted",
      feedback: "Great!",
    },
    now + 4 * DAY,
    friend,
    null,
  );
  assert.equal(milestones(s).earned, 1);
  assert.equal(milestones(s).weekly, 0);
});
test("multiple completions count once a day and money grants no advantage", () => {
  const a = done(done(make(fresh(now))));
  const b = done(done(make(fresh(now), { stake: 10, mode: "stake" })));
  assert.deepEqual(milestones(a), milestones(b));
  assert.equal(milestones(a).weekly, 1);
  assert.equal(milestones(a).badges[2].value, 2);
});
test("cheers require current progress and mutual connection, are private, deduplicated and rate limited", () => {
  const sender = { id: id(), friends: [friend.id], snapshot: fresh(now) };
  const recipient = { ...friend, friends: [sender.id], snapshot: fresh(now) };
  for (let n = 0; n < 4; n++)
    recipient.snapshot = done(
      make(recipient.snapshot, { title: "Walk " + n, frequency: "Daily" }),
    );
  const request = {
    recipient: friend.id,
    goal: recipient.snapshot.goals[0].id,
    win: now,
  };
  assert.throws(() => cheer(sender, [], request, now));
  assert.throws(() =>
    cheer(sender, [{ ...recipient, friends: [] }], request, now),
  );
  assert.throws(() =>
    cheer(sender, [recipient], { ...request, win: now - 1 }, now),
  );
  sender.snapshot = cheer(sender, [recipient], request, now);
  assert.equal(cheer(sender, [recipient], request, now), sender.snapshot);
  assert.deepEqual(
    receivedCheers(sender.snapshot, id(), recipient.snapshot, now),
    [],
  );
  assert.deepEqual(
    receivedCheers(sender.snapshot, friend.id, fresh(now), now),
    [],
  );
  assert.deepEqual(
    receivedCheers(sender.snapshot, friend.id, recipient.snapshot, now),
    [{ goal: request.goal, at: now, win: now }],
  );
  for (let n = 1; n < 3; n++)
    sender.snapshot = cheer(
      sender,
      [recipient],
      { ...request, goal: recipient.snapshot.goals[n].id },
      now,
    );
  const fourth = { ...request, goal: recipient.snapshot.goals[3].id };
  assert.throws(() => cheer(sender, [recipient], fourth, now), /three cheers/);
  assertState(cheer(sender, [recipient], fourth, now + DAY));
  assert.deepEqual(
    receivedCheers(
      sender.snapshot,
      friend.id,
      recipient.snapshot,
      now + 30 * DAY,
    ),
    [],
  );
});
test("late evening check-ins inform the next suggestion just after local midnight", () => {
  let s = make(fresh(now), { frequency: "Daily", time: "23:59" });
  for (let i = 0; i < 3; i++) {
    const at = now + i * DAY + 15 * 3600000;
    s = done(reconcile(s, at), at);
  }
  const midnight = now + 3 * DAY - 8 * 3600000;
  assert.match(focus(reconcile(s, midnight)).reason, /usually/);
});
