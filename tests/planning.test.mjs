import test from "node:test";
import assert from "node:assert/strict";
import {
  fresh,
  applyCommand,
  nextWake,
  progress,
} from "../supabase/functions/_shared/beta.ts";
import { goalViews, getWallet, reconcile, wallTime } from "../src/engine.ts";
import {
  suggestions,
  planningAlerts,
} from "../supabase/functions/_shared/planning.ts";
const at = (date, time = "08:00") => wallTime(date, time, "Asia/Jerusalem");
const monday = "2026-12-28",
  now = at(monday, "07:15");
const create = (s, overrides = {}) =>
  applyCommand(
    s,
    {
      type: "create",
      ink: [[1, 2, 30, 10, 45, 9]],
      id: crypto.randomUUID(),
      draft: {
        title: "Gym",
        frequency: "Flexible weekly",
        days: [0],
        weeklyTarget: 4,
        date: monday,
        time: "21:00",
        endDate: null,
        stake: 5,
        verification: "Self",
        strictness: "Strict",
        friend: "",
        evidence: "Self verification",
        proof: "Visit gym",
        ...overrides,
      },
    },
    s.lastNow,
    "Casey",
  );
const choice = (s, action = "plan") => ({
  type: "plan",
  id: s.goals[0].id,
  occurrence: s.occurrences[0].id,
  date: monday,
  choice: action,
});
const cmd = (s, c, t = s.lastNow) => applyCommand(s, c, t, null);
const later = (s, d, t) => reconcile(s, at(d, t));
test("plan, skip, undo and midnight leave deadlines, money and friend progress untouched", () => {
  const s = create(fresh(now));
  for (const action of ["plan", "skip", "clear"]) {
    const n = cmd(cmd(s, choice(s)), choice(s, action));
    assert.equal(
      suggestions(n)[0].choice,
      action === "clear" ? undefined : action,
    );
    assert.deepEqual(progress(n, "peer", null), progress(s, "peer", null));
    assert.deepEqual(n.ledger, s.ledger);
    assert.deepEqual(n.occurrences, s.occurrences);
    const next = later(n, "2026-12-29", "00:01");
    assert.equal(suggestions(next)[0].choice, undefined);
    assert.deepEqual(getWallet(next), getWallet(s));
    assert.throws(() => cmd(next, choice(s)), /no longer/);
    const due = later(n, "2027-01-02", "21:01");
    assert.deepEqual(due.ledger, later(s, "2027-01-02", "21:01").ledger);
  }
});
test("pace uses real calendar days and keeps mandatory deadlines visible", () => {
  const s = create(fresh(now));
  for (const [date, days, urgency] of [
    [monday, 6, 0],
    ["2026-12-29", 5, 1],
    ["2026-12-30", 4, 2],
    ["2027-01-02", 1, 3],
  ]) {
    const n = later(s, date);
    const item = suggestions(n)[0];
    assert.deepEqual([item.days, item.left, item.urgency], [days, 4, urgency]);
    if (days === 1) {
      assert.equal(item.task.status, "active");
      assert.throws(() => cmd(n, { ...choice(n), date }), /no longer/);
    }
  }
  assert.equal(
    suggestions(create(fresh(now), { endDate: "2026-12-29" }))[0].days,
    2,
  );
  const daily = create(fresh(now), { frequency: "Daily" });
  assert.throws(() => cmd(daily, choice(daily)), /no longer/);
});
test("a plan covers just one completion and proof is optional to plan", () => {
  const s = create(fresh(now));
  for (const n of [s, cmd(s, choice(s))]) {
    const done = cmd(n, { type: "complete", id: n.occurrences[0].id });
    const [item] = suggestions(done);
    assert.equal(item.choice, undefined);
    assert.equal(item.left, 3);
    assert.equal(getWallet(done).reserved, 15);
    assert.equal(
      planningAlerts(later(done, monday, "18:02"), at(monday, "18:02")).length,
      0,
    );
  }
});
test("one local morning summary and optional evening reminder, with stable per-day keys", () => {
  const s = create(create(fresh(now)), { frequency: "Daily", title: "Read" });
  assert.equal(Date.parse(nextWake(s, now)), at(monday));
  const morning = later(s, monday, "08:04");
  const [alert] = planningAlerts(morning, morning.lastNow);
  assert.match(alert.message, /1 due today.*1 flexible goal.*₪25/);
  assert.equal(alert.key, planningAlerts(morning, at(monday, "08:09"))[0].key);
  assert.deepEqual(planningAlerts(morning, at(monday, "08:15")), []);
  const plan = cmd(morning, choice(s));
  assert.equal(Date.parse(nextWake(plan, plan.lastNow)), at(monday, "18:00"));
  const eve = later(plan, monday, "18:04");
  assert.match(
    planningAlerts(eve, eve.lastNow)[0].message,
    /planned 1 flexible/,
  );
  for (const [id, n] of [
    ["morning", morning],
    ["evening", eve],
  ]) {
    const off = cmd(n, { type: "planningAlert", id, enabled: false });
    assert.deepEqual(planningAlerts(off, off.lastNow), []);
  }
  assert.deepEqual(
    planningAlerts(cmd(eve, choice(s, "clear")), eve.lastNow),
    [],
  );
  assert.deepEqual(planningAlerts(fresh(at(monday)), at(monday)), []);
});
test("pending proof is never promoted and private plan is not transferred to another slot", () => {
  const s = create(fresh(now), {
    verification: "Friend",
    evidence: "Photo evidence",
  });
  const plan = cmd(s, choice(s));
  const n = applyCommand(
    plan,
    {
      type: "proof",
      occurrence: s.occurrences[0].id,
      id: crypto.randomUUID(),
      text: "Visit",
      photo: {
        id: crypto.randomUUID(),
        name: "proof.jpg",
        type: "image/jpeg",
        size: 123,
      },
    },
    now,
    "Casey",
  );
  const [item] = suggestions(n);
  assert.equal(item.left, 3);
  assert.equal(item.choice, undefined);
  assert.equal(item.task.occurrence.id, goalViews(n)[0].occurrence.id);
});
