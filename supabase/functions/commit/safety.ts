import { options } from "../_shared/lifecycle.ts";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.121.0";
import {
  assertState,
  type EngineState,
  excuseUnreviewable,
  reconcile,
} from "../_shared/engine.ts";
import { type Group, onlyGroup } from "../_shared/social.ts";
import { reviewers } from "../_shared/beta.ts";
type Person = {
  id: string;
  name: string;
  snapshot: EngineState;
  revision: number;
  friends: string[];
  partner: string | null;
  revoke?: boolean;
  purge?: string[];
  stopped?: string[];
};
export async function signal(db: SupabaseClient, kind: string) {
  try {
    const { error } = await db.rpc("commit_signal", { kind });
    if (error) throw error;
  } catch {
    console.error("Health write failed", kind);
  }
}
export async function cleanup(db: SupabaseClient, id: string) {
  try {
    const bucket = db.storage.from("commit-proof");
    for (let i = 0; i < 20; i++) {
      const { data, error } = await bucket.list(id, { limit: 100 });
      if (error) throw error;
      if (!data.length) {
        const deletion = await db.auth.admin.deleteUser(id);
        if (deletion.error && deletion.error.status !== 404) {
          throw deletion.error;
        }
        const cleared = await db.from("commit_deletions").delete().eq("id", id);
        if (cleared.error) throw cleared.error;
        return;
      }
      const removed = await bucket.remove(data.map((f) => id + "/" + f.name));
      if (removed.error) throw removed.error;
    }
  } catch {
    await signal(db, "cleanup");
  }
}
function detach(
  person: Person,
  removed: string,
  people: Person[],
  group?: Group,
) {
  const s = person.snapshot;
  const own = removed === person.id;
  const keep = (id: string) => !own && id !== removed;
  if (group) {
    for (const post of s.posts ?? []) {
      post.audience = post.audience.filter((a) => a.group !== group.id || !own);
      for (const a of post.audience) {
        if (a.group === group.id) a.members = a.members.filter(keep);
      }
    }
  } else {
    person.friends = person.friends.filter(keep);
    person.revoke = true;
    (person.purge ??= []).push("friend:" + removed);
    s.cheers = s.cheers?.filter((c) => keep(c.recipient));
  }
  for (const goal of s.goals) {
    if (group && own) {
      goal.sharedGroups = goal.sharedGroups?.filter((id) => id !== group.id);
    }
    if (goal.reviewGroup !== group?.id) continue;
    const old = reviewers(goal, person.partner);
    if (!group && !old.includes(removed)) continue;
    const next = group
      ? (own ? [] : group.members.filter((id) => id !== person.id && keep(id)))
      : old.filter(keep);
    goal.reviewerIds = next;
    if (group && own) delete goal.reviewGroup;
    const stop = !next.length &&
      (goal.verification === "Friend" || goal.strictness !== "Strict");
    if (stop && goal.state !== "cancelled" && !goal.archived) {
      const { open, future } = options(s, goal);
      if (open || future) {
        (person.stopped ??= []).push(goal.id);
        goal.state = "cancelled";
      }
    }
    if (!group) {
      goal.friend = next.map((id) =>
        people.find((p) => p.id === id)?.name ?? "Friend"
      ).join(", ") || "Former friend";
    }
    for (
      const row of [...s.requests, ...s.evidence].filter((r) =>
        r.goalId === goal.id
      )
    ) {
      const assigned = row.assigned ?? old;
      for (const id of assigned.filter((id) => !keep(id))) {
        const recipient = people.find((p) => p.id === id);
        if (recipient) {
          (recipient.purge ??= []).push(
            person.id + ":" + row.id,
            "reminder:" + person.id + ":" + row.id,
          );
        }
      }
      row.assigned = assigned.filter(keep);
      row.declined = row.declined?.filter(keep);
      if (
        row.status === "pending" &&
        !row.assigned.some((id) => !row.declined?.includes(id))
      ) {
        const occurrence = s.occurrences.find((o) =>
          o.id === row.occurrenceId
        )!;
        excuseUnreviewable(s, occurrence);
      }
    }
    if (stop) {
      for (const o of s.occurrences) {
        if (o.goalId === goal.id) excuseUnreviewable(s, o);
      }
    }
  }
  if (!group && person.partner === removed) person.partner = null;
}
export async function disconnect(
  db: SupabaseClient,
  actor: Person,
  groups: Group[],
  body: { type: string; group: string; member: string; confirmation: string },
  now: number,
) {
  const deleting = body.type === "deleteAccount";
  if (deleting && body.confirmation !== "DELETE") {
    throw Error("Type DELETE to confirm.");
  }
  const friends = deleting
    ? actor.friends
    : body.type === "unfriend"
    ? [body.member]
    : [];
  if (friends.some((id) => !actor.friends.includes(id))) {
    throw Error("Friend unavailable.");
  }
  const clubs = deleting
    ? groups
    : body.type === "unfriend"
    ? []
    : [onlyGroup(groups, body.group)];
  const disband = body.type === "deleteGroup";
  if (
    disband && (clubs[0].owner !== actor.id || body.confirmation !== "DELETE")
  ) {
    throw Error(
      "Only the group owner can confirm deletion. Type DELETE to confirm.",
    );
  }
  const departed = body.type === "removeMember" ? body.member : actor.id;
  if (
    !deleting && body.type === "removeMember" &&
    (clubs[0].owner !== actor.id || departed === actor.id ||
      !clubs[0].members.includes(departed))
  ) throw Error("Only the admin can remove another member.");
  const ids = [...new Set([...friends, ...clubs.flatMap((g) => g.members)])]
    .filter((id) => id !== actor.id);
  const peers = ids.length
    ? await db.from("commit_accounts").select(
      "id,name,friends,partner,snapshot,revision",
    ).in("id", ids)
    : { data: [] };
  if (!peers.data || peers.data.length !== ids.length) {
    throw Error("Membership changed. Refresh and retry.");
  }
  const people: Person[] = [actor, ...peers.data];
  for (const p of people) p.snapshot = reconcile(p.snapshot, now);
  for (const g of clubs) {
    for (const p of people) {
      if (g.members.includes(p.id) && (!deleting || p.id !== actor.id)) {
        detach(p, disband ? p.id : departed, people, g);
      }
    }
    if (disband) {
      g.members = [];
      continue;
    }
    g.members = g.members.filter((m) => m !== departed);
    if (g.owner === departed) g.owner = g.members[0];
    const d = g.details;
    delete d.seen[departed];
    d.cheers = d.cheers?.filter((c) =>
      c.author !== departed && c.recipient !== departed
    );
    for (const [key, t] of Object.entries(d.threads)) {
      if (key.startsWith(departed + ":")) {
        delete d.threads[key];
        continue;
      }
      t.likes = t.likes.filter((m) => m !== departed);
      t.messages = t.messages.filter((m) =>
        m.author !== departed && m.to !== departed
      );
      for (const m of t.messages) {
        m.likes = m.likes.filter((id) => id !== departed);
      }
    }
  }
  for (const id of friends) {
    if (!deleting) detach(actor, id, people);
    detach(people.find((p) => p.id === id)!, actor.id, people);
  }
  for (const p of people) {
    p.snapshot.revision = p.revision + 1;
    assertState(p.snapshot);
  }
  const { error } = await db.rpc("commit_disconnect", {
    people,
    clubs: clubs.map((g) => ({ ...g, departed })),
    removing: deleting ? actor.id : null,
  });
  if (error) {
    await signal(db, "disconnect");
    throw Error("Could not save membership changes. Refresh and retry.");
  }
  if (deleting) await cleanup(db, actor.id);
}
