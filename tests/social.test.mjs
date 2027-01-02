import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import {
  activity,
  metricsFor,
} from "../supabase/functions/_shared/activity.ts";
import {
  groupView,
  interact,
  recordSocial,
} from "../supabase/functions/_shared/social.ts";
import { fresh } from "../supabase/functions/_shared/beta.ts";

test("group migration denies direct clients and allows Edge compare-and-swap writes", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon; create role authenticated; create role service_role bypassrls; create table public.commit_accounts(id uuid primary key);",
    );
    await db.exec(
      readFileSync(
        "supabase/migrations/20261230145241_social_groups.sql",
        "utf8",
      ),
    );
    const owner = crypto.randomUUID();
    await db.query("insert into commit_accounts values ($1)", [owner]);
    await db.exec("set role service_role");
    await db.query(
      "insert into commit_groups(owner,name,members,details) values($1,'Club',array[$1::uuid],'{}')",
      [owner],
    );
    const update = () =>
      db.query(
        "update commit_groups set revision=revision+1 where revision=1 returning revision",
      );
    assert.equal((await update()).rows.length, 1);
    assert.equal((await update()).rows.length, 0);
    for (const role of ["authenticated", "anon"]) {
      await db.exec("reset role; set role " + role);
      await assert.rejects(
        db.query("select * from commit_groups"),
        /permission denied/,
      );
    }
  } finally {
    await db.close();
  }
});

test("dynamic activity types and metric validation", () => {
  for (const [name, kind] of Object.entries({
    "Morning run": "run",
    ריצה: "run",
    "Guitar practice": "music",
    "Read 20 pages": "book",
    Gym: "gym",
    Meditation: "mind",
    "Side project": "project",
    Swim: "swim",
    Study: "study",
    Mystery: "target",
  }))
    assert.equal(activity(name).kind, kind);
  assert.equal(metricsFor("Morning run", { amount: 5.02 }).amount, 5.02);
  for (const m of [
    { amount: -5 },
    { amount: 0 },
    { amount: 1.5 },
    { amount: Infinity },
    { seconds: -1 },
    { seconds: 1.1 },
    { detail: "x".repeat(91) },
  ])
    assert.throws(() => metricsFor("Read", m));
});
test("cross-posting isolates comments, proof, reviewers and later members", () => {
  const now = Date.now(),
    s = fresh(now),
    people = ["a", "b", "c", "d"].map((id) => ({
      name: id,
      id,
      snapshot: id === "a" ? s : fresh(now),
    }));
  const groups = ["1", "2"].map((id, i) => ({
    id,
    name: id,
    owner: "a",
    members: ["a", i ? "c" : "b"],
    details: { threads: {}, seen: {}, requests: [] },
  }));
  s.goals.push({
    id: "goal",
    title: "Running",
    sharedGroups: ["1", "2"],
    reviewGroup: "1",
    reviewerIds: ["b"],
    timezone: s.timezone,
  });
  s.occurrences.push({
    id: "o",
    goalId: "goal",
    opensAt: now,
    status: "active",
  });
  s.evidence.push({
    id: "e",
    goalId: "goal",
    text: "secret",
    photo: { id: "photo" },
    submittedAt: now,
    status: "pending",
  });
  const c = {
    type: "proof",
    occurrence: "o",
    id: "e",
    share: { groups: ["1", "2"], proof: [], metrics: { amount: 5 } },
  };
  recordSocial(s, c, groups, "a");
  recordSocial(s, c, groups, "a");
  assert.equal(s.posts.length, 1);
  assert.deepEqual(s.evidence[0].assigned, ["b"]);
  const view = (i, id) => groupView(groups[i], people, id).posts[0];
  const post = view(0, "b");
  assert.equal(post.proof.photo.id, "photo");
  assert.equal(view(1, "c").proof, undefined);
  assert.equal(view(1, "c").evidence, undefined);
  assert.equal(view(1, "c").metrics.amount, 5);
  interact(
    groups[0],
    people,
    "b",
    { post: post.key, action: "comment", text: "private to group" },
    now,
  );
  assert.equal(view(1, "c").comments.length, 0);
  groups[0].members.push("d");
  assert.equal(view(0, "d"), undefined);
  assert.throws(() => view(1, "b"));
});
