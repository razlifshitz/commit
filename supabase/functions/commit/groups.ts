import { avatar } from "./avatar.ts";
import { signal } from "./safety.ts";
import { localDate, weekStart } from "../_shared/engine.ts";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.121.0";
import { checkId, DAY } from "../_shared/beta.ts";
import {
  type AccountView,
  type Group,
  interact,
  onlyGroup,
  text,
} from "../_shared/social.ts";
import { deliver } from "./push.ts";
export function validLink(g: Group, now: number) {
  return (
    !!g.token &&
    g.details.expires > now &&
    (!g.details.max || g.details.uses < g.details.max)
  );
}
export async function groupsFor(db: SupabaseClient, id: string) {
  const result = await db
    .from("commit_groups")
    .select()
    .contains("members", [id])
    .order("id");
  if (result.error) throw Error("Unable to load groups.");
  return result.data as Group[];
}
export async function byToken(db: SupabaseClient, token: string, now: number) {
  const { data, error } = await db
    .from("commit_groups")
    .select()
    .eq("token", checkId(token))
    .maybeSingle();
  if (error || !data || !validLink(data, now)) return null;
  return data as Group;
}
type Input = Parameters<typeof interact>[3] & {
  group: string;
  token: string;
  name: string;
  days: number;
  max: number;
  approval: boolean;
  member: string;
  goal?: string;
  avatar?: unknown;
  previousName?: string;
};
export async function mutateGroup(
  db: SupabaseClient,
  me: AccountView,
  body: Input,
  now: number,
  groups: Group[],
) {
  const { id } = me,
    a = body.action;
  const table = () => db.from("commit_groups");
  if (a === "create") {
    const { error } = await table().insert({
      owner: id,
      name: text(body.name, 48),
      members: [id],
      token: crypto.randomUUID(),
      details: {
        approval: true,
        expires: now + 7 * DAY,
        max: 0,
        uses: 0,
        requests: [],
        threads: {},
        seen: {},
      },
    });
    if (error) throw Error("Could not create group.");
    return;
  }
  const g = a === "join"
    ? await byToken(db, body.token, now)
    : onlyGroup(groups, body.group);
  if (!g) throw Error("This link has expired or was revoked.");
  const d = g.details;
  let recipient: string | undefined,
    action = "",
    event = a,
    context = "";
  if (a === "join") {
    if (g.members.includes(id) || d.requests.includes(id)) return;
    if (d.approval) d.requests.push(id);
    else g.members.push(id);
    d.uses++;
    recipient = g.owner;
    if (!d.approval) event = "joined";
    action = d.approval ? "requested to join" : "joined";
  } else if (a === "seen") d.seen[id] = now;
  else if (a === "encourage") {
    const week = weekStart(localDate(now, me.snapshot.timezone));
    const cheers = (d.cheers ?? []).filter((c) => c.week === week);
    const to = body.to;
    if (to !== undefined) {
      if (!g.members.includes(to) || to === id) {
        throw Error("Choose a group member.");
      }
      const result = await db
        .from("commit_accounts")
        .select("snapshot")
        .eq("id", to)
        .single();
      const target = result.data as Pick<AccountView, "snapshot"> | null;
      if (
        !target?.snapshot.goals.some(
          (goal) =>
            goal.id === body.goal &&
            goal.sharedGroups?.includes(g.id) &&
            !goal.archived,
        )
      ) {
        throw Error("This goal is unavailable.");
      }
      recipient = to;
      action = "is cheering you on in";
    }
    const goal = to ? body.goal : undefined;
    if (
      cheers.some(
        (c) => c.author === id && c.recipient === to && c.goal === goal,
      )
    ) {
      return;
    }
    d.cheers = [...cheers, { author: id, recipient: to, week, goal }];
  } else if (a === "readThread") {
    const messages = d.threads[body.post]?.messages ?? [];
    for (const m of messages) {
      if (m.to === id && m.author === body.to) m.read = true;
    }
  } else if (["like", "comment", "reply"].includes(a)) {
    const { data, error } = await db
      .from("commit_accounts")
      .select()
      .in("id", g.members);
    if (error) throw Error("Unable to load check-in.");
    recipient = interact(g, data, id, body, now);
    if (a === "like" && body.comment) event = "commentLike";
    context = ":" + id + ":" + body.post;
    action = a === "like"
      ? "liked your " + (body.comment ? "comment in" : "check-in in")
      : a === "comment"
      ? "commented on your check-in in"
      : "sent you a private reply in";
  } else {
    if (id !== g.owner) throw Error("Only the group admin can do this.");
    if (a === "edit") {
      if (body.previousName !== g.name) {
        throw Error("The group was renamed. Reopen settings and try again.");
      }
      g.name = text(body.name, 48);
      if (body.avatar !== undefined) d.avatar = avatar(body.avatar);
    } else if (a === "accept" || a === "reject") {
      if (!d.requests.includes(body.member)) {
        throw Error("Request unavailable.");
      }
      d.requests = d.requests.filter((r) => r !== body.member);
      if (a === "accept") {
        g.members.push(body.member);
        recipient = body.member;
        action = "welcomed you to";
      } else {
        recipient = body.member;
        action = "declined your request to join";
      }
    } else if (a === "renew") {
      if (
        ![1, 7, 30].includes(body.days) ||
        !Number.isInteger(body.max) ||
        body.max < 0 ||
        body.max > 1000
      ) {
        throw Error("Choose a valid link duration and use limit.");
      }
      g.token = crypto.randomUUID();
      Object.assign(d, {
        approval: body.approval !== false,
        expires: now + body.days * DAY,
        max: body.max,
        uses: 0,
      });
    } else if (a === "revoke") g.token = null;
    else throw Error("Unknown group action.");
  }
  const result = await table()
    .update({
      name: g.name,
      revision: g.revision + 1,
      token: g.token,
      members: g.members,
      details: d,
    })
    .eq("id", g.id)
    .eq("revision", g.revision)
    .select("id");
  // An automatic read marker must never overwrite a newer group revision.
  // Return the latest group on a conflict and retry on the next visit.
  if(a==="seen" && !result.error && !result.data.length) return;
  if (result.error || !result.data.length) {
    throw Error("The group changed. Refresh and try again.");
  }
  if (a === "encourage" && !body.to) {
    await socialAlerts(
      db,
      now,
      g.members
        .filter((m) => m !== id)
        .map((owner) => ({
          owner,
          key: "social:" + g.id + ":cheer:" + crypto.randomUUID(),
          message: me.name + " is cheering everyone on in " + g.name + "!",
        })),
    );
  } else if (recipient && recipient !== id) {
    await socialAlerts(db, now, [
      {
        owner: recipient,
        key: "social:" + g.id + ":" + event + ":" + crypto.randomUUID() +
          context,
        message: me.name + " " + action + " " + g.name + ".",
      },
    ]);
  }
}

type Alert = { owner: string; key: string; message: string };
export async function socialAlerts(
  db: SupabaseClient,
  now: number,
  rows: Alert[],
) {
  if (!rows.length) return;
  const { error } = await db.from("commit_alerts").insert(rows);
  if (error) {
    await signal(db, "enqueue");
    return;
  }
  const sending = Promise.all(
    rows.map(({ owner, key }) =>
      deliver(db, owner, now, undefined, key).catch(() =>
        signal(db, "delivery")
      )
    ),
  );
  const runtime = (
    globalThis as typeof globalThis & {
      EdgeRuntime?: { waitUntil(p: Promise<unknown>): void };
    }
  ).EdgeRuntime;
  if (runtime) runtime.waitUntil(sending);
  else await sending;
}
export async function checkInAlerts(
  db: SupabaseClient,
  me: AccountView,
  groups: Group[],
  now: number,
  postId: string,
) {
  const post = me.snapshot.posts?.find((p) => p.id === postId);
  if (!post) return;
  const proof = me.snapshot.evidence.find((e) => e.id === post.evidence);
  const goal = me.snapshot.goals.find((g) => g.id === post.goal);
  // One alert per person, even when the same check-in goes to several groups.
  const notified = new Set([
    me.id,
    ...(proof?.status === "pending"
      ? (proof.assigned ?? goal?.reviewerIds ?? [])
      : []),
  ]);
  const rows: Alert[] = [];
  for (const audience of post.audience) {
    const group = groups.find((g) => g.id === audience.group);
    if (!group) continue;
    for (const owner of audience.members) {
      if (notified.has(owner) || !group.members.includes(owner)) continue;
      notified.add(owner);
      rows.push({
        owner,
        key: [
          "social",
          group.id,
          "checkin",
          crypto.randomUUID(),
          me.id,
          me.id,
          post.id,
        ].join(":"),
        message: me.name + " shared a check-in in " + group.name + ".",
      });
    }
  }
  await socialAlerts(db, now, rows);
}
