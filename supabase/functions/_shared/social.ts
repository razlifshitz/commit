import { localDate, weekStart, type EngineState } from "./engine.ts";
import { metricsFor, type Metrics } from "./activity.ts";
import { streaks } from "./streaks.ts";
import type { Command } from "./beta.ts";

export type Share = {
  groups: string[];
  proof: string[];
  caption?: string;
  metrics?: Metrics;
};
export type CheckIn = {
  id: string;
  goal: string;
  at: number;
  evidence?: string;
  caption: string;
  metrics: Metrics;
  audience: { group: string; members: string[]; proof: boolean }[];
};
export type Person = { id: string; name: string; avatar?: string };
export type AccountView = Person & { snapshot: EngineState };
type Message = {
  id: string;
  author: string;
  text: string;
  at: number;
  likes: string[];
  to?: string;
  read?: boolean;
};
type Conversation = { likes: string[]; messages: Message[] };
export type Group = {
  id: string;
  owner: string;
  name: string;
  members: string[];
  token: string | null;
  revision: number;
  details: {
    avatar?: string;
    cheers?: {
      author: string;
      week: string;
      recipient?: string;
      goal?: string;
    }[];
    expires: number;
    max: number;
    uses: number;
    approval: boolean;
    requests: string[];
    threads: Record<string, Conversation>;
    seen: Record<string, number>;
  };
};
export function text(value: unknown, max = 500) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    throw Error("Enter between 1 and " + max + " characters.");
  return value.trim();
}
export function onlyGroup(groups: Group[], id: string) {
  const g = groups.find((g) => g.id === id);
  if (!g) throw Error("Group unavailable.");
  return g;
}
export function sharing(groups: Group[], ids: string[] = []) {
  if (!Array.isArray(ids) || ids.length > groups.length)
    throw Error("Invalid group selection.");
  return [...new Set(ids.map((id) => onlyGroup(groups, id).id))];
}
export function roster(g: Group, id: string) {
  const ids = g.members.filter((m) => m !== id);
  if (!ids.length)
    throw Error("Invite another member before using group verification.");
  return ids;
}
export function recordSocial(
  s: EngineState,
  c: Command,
  groups: Group[],
  id: string,
) {
  if (c.type === "create") {
    const goal = s.goals.find((g) => g.id === c.id)!;
    goal.sharedGroups = sharing(groups, c.sharedGroups);
    if (c.reviewGroup) {
      const g = onlyGroup(groups, c.reviewGroup);
      if (goal.verification !== "Friend")
        throw Error("Choose group verification.");
      goal.reviewGroup = g.id;
      if (!goal.sharedGroups.includes(g.id)) goal.sharedGroups.push(g.id);
    }
    return;
  }
  if (c.type !== "proof" && c.type !== "complete" && c.type !== "exception")
    return;
  const occ = s.occurrences.find(
    (o) => o.id === ("occurrence" in c ? c.occurrence : c.id),
  )!;
  const goal = s.goals.find((g) => g.id === occ.goalId)!;
  const row =
    c.type === "proof"
      ? s.evidence.find((e) => e.id === c.id)
      : c.type === "exception"
        ? s.requests.find((e) => e.id === c.id)
        : undefined;
  if (row && goal.reviewGroup && !row.assigned)
    row.assigned = roster(onlyGroup(groups, goal.reviewGroup), id);
  if (c.type === "exception") return;
  const share = c.share;
  const ids = sharing(groups, share?.groups ?? goal.sharedGroups);
  if (goal.reviewGroup && !ids.includes(goal.reviewGroup))
    ids.push(goal.reviewGroup);
  if (!ids.length) return;
  const key = c.type + ":" + c.id;
  if (s.posts?.some((p) => p.id === key)) return;
  const proof = sharing(groups, share?.proof);
  const post: CheckIn = {
    id: key,
    goal: goal.id,
    at: row?.submittedAt ?? occ.resolvedAt!,
    evidence: row?.id,
    caption: share?.caption?.trim() ? text(share.caption, 280) : "",
    metrics: metricsFor(goal.title, share?.metrics),
    audience: ids.map((group) => ({
      group,
      members: onlyGroup(groups, group).members.slice(),
      proof: proof.includes(group) || goal.reviewGroup === group,
    })),
  };
  (s.posts ??= []).push(post);
}
export function groupView(
  group: Group,
  accounts: AccountView[],
  viewer: string,
  now?: number,
) {
  const { id, name, owner, details: d } = group;
  if (!group.members.includes(viewer)) throw Error("Group unavailable.");
  const members = accounts
    .filter((a) => group.members.includes(a.id))
    .map((a) => {
      const s = a.snapshot,
        runs = streaks(s),
        week = weekStart(localDate(now ?? s.lastNow, s.timezone));
      const goals = s.goals
        .filter((g) => g.sharedGroups?.includes(id) && !g.archived)
        .map((g) => {
          const rows = s.occurrences.filter(
            (o) =>
              o.goalId === g.id &&
              weekStart(localDate(o.opensAt, g.timezone)) === week,
          );
          return {
            id: g.id,
            title: g.title,
            ended: !!g.ending,
            done: rows.filter((o) => o.status === "completed").length,
            target:
              g.frequency === "Flexible weekly"
                ? g.weeklyTarget
                : g.frequency === "Daily"
                  ? 7
                  : g.frequency === "Specific days"
                    ? g.days.length
                    : 1,
            streak: runs.goals.get(g.id)?.current ?? 0,
            weekly: g.frequency === "Flexible weekly",
          };
        });
      return { id: a.id, name: a.name, avatar: s.avatar, goals };
    });
  const posts = accounts
    .filter((a) => group.members.includes(a.id))
    .flatMap((a) =>
      (a.snapshot.posts || []).flatMap((p) => {
        const audience = p.audience.find(
          (v) => v.group === id && v.members.includes(viewer),
        );
        const goal = a.snapshot.goals.find((g) => g.id === p.goal);
        if (!audience || !goal) return [];
        const key = a.id + ":" + p.id;
        const e = a.snapshot.evidence.find((e) => e.id === p.evidence);
        const thread = d.threads[key];
        const messages = thread?.messages ?? [];
        const canSee = (author: string) =>
          audience.members.includes(author) && group.members.includes(author);
        return [
          {
            key,
            group: id,
            owner: a.id,
            title: goal.title,
            at: p.at,
            caption: p.caption,
            metrics: p.metrics,
            status: e?.status ?? "completed",
            reviewer:
              e?.status === "accepted" && goal.reviewGroup === id
                ? e.reviewer
                : undefined,
            evidence:
              e && (e.assigned ?? goal.reviewerIds)?.includes(viewer)
                ? e.id
                : undefined,
            proof:
              audience.proof && e
                ? { text: e.text, photo: e.photo }
                : undefined,
            likes: (thread?.likes ?? []).filter(canSee),
            comments: messages.filter((m) => !m.to && canSee(m.author)),
            replies: messages.filter(
              (m) =>
                m.to &&
                (m.author === viewer || m.to === viewer) &&
                canSee(m.author) &&
                canSee(m.to),
            ),
          },
        ];
      }),
    )
    .sort((a, b) => b.at - a.at);
  const seen = d.seen[viewer] ?? 0;
  const cheers = (d.cheers ?? []).filter(
    (c) => !c.recipient || c.author === viewer || c.recipient === viewer,
  );
  return {
    id,
    name,
    owner,
    members,
    avatar: d.avatar,
    successor: group.members.find(m=>m!==owner),
    posts,
    cheers,
    seen,
    unread: posts.filter((p) => p.owner !== viewer && p.at > seen).length,
    admin:
      owner === viewer
        ? {
            token: group.token,
            expires: d.expires,
            max: d.max,
            uses: d.uses,
            approval: d.approval,
            requests: accounts
              .filter((a) => d.requests.includes(a.id))
              .map(({ id, name }) => ({ id, name })),
          }
        : undefined,
  };
}
export type Circle = ReturnType<typeof groupView>;
export type FeedPost = Circle["posts"][number];
export type Social = {
  incoming?: string[];
  outgoing?: string[];
  me: string;
  groups: Circle[];
  preview?: {
    name: string;
    count: number;
    approval: boolean;
    requested: boolean;
    joined: boolean;
  };
};
export function interact(
  g: Group,
  accounts: AccountView[],
  id: string,
  body: {
    action: string;
    post: string;
    comment?: string;
    to?: string;
    text?: string;
    on?: boolean;
  },
  now: number,
) {
  const p = groupView(g, accounts, id).posts.find((p) => p.key === body.post);
  if (!p) throw Error("Check-in unavailable.");
  const thread = (g.details.threads[p.key] ??= { likes: [], messages: [] });
  if (body.action === "like") {
    const comment = body.comment
      ? p.comments.find((m) => m.id === body.comment)
      : undefined;
    if (body.comment && !comment) throw Error("Comment unavailable.");
    const item = comment ?? thread;
    if (typeof body.on !== "boolean") throw Error("Choose a like state.");
    if (item.likes.includes(id) === body.on) return;
    item.likes = item.likes.filter((m) => m !== id);
    if (body.on === true) item.likes.push(id);
    return body.on === true ? (comment?.author ?? p.owner) : undefined;
  }
  const to = body.action === "reply" ? body.to : undefined;
  if (
    body.action === "reply" &&
    (!to ||
      to === id ||
      !(
        to === p.owner ||
        (id === p.owner && p.replies.some((m) => m.author === to))
      ))
  )
    throw Error("Private conversation unavailable.");
  thread.messages.push({
    id: crypto.randomUUID(),
    at: now,
    author: id,
    text: text(body.text),
    likes: [],
    to,
  });
  return to ?? p.owner;
}
