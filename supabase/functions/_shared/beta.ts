import { streaks } from "./streaks.ts";
import { setPlanning, times, type PlanCommand } from "./planning.ts";
import {
  wallTime,
  addDays,
  localDate,
  assertState,
  changeGoal,
  openingSnapshot,
  reconcile,
  releaseOccurrence,
  requestException,
  reviewEvidence,
  reviewException,
  submitEvidence,
  topUp,
  type EngineState,
  type GoalInput,
  type PhotoRef,
} from "./engine.ts";

import { signGoal, manage, type Manage, type Ink } from "./lifecycle.ts";
export const MAX_PHOTO = 160 * 1024;
export const DAY = 86400000;
export function fresh(now: number): EngineState {
  return openingSnapshot(
    {
      currency: "ILS",
      version: 4,
      revision: 0,
      lastNow: now,
      timezone: "Asia/Jerusalem",
      clock: { real: now, virtual: now },
      goals: [],
      occurrences: [],
      ledger: [],
      evidence: [],
      requests: [],
      balanceCents: 50000,
      protectedCents: 0,
      forfeitedCents: 0,
    },
    "Starting virtual balance",
  );
}
export type Command = (
  | PlanCommand
  | Manage
  | {
      type: "create";
      id: string;
      draft: GoalInput;
      ink: Ink;
      editId?: string;
      reviewerIds?: string[];
      reviewGroup?: string;
      sharedGroups?: string[];
    }
  | {
      type: "complete" | "pause" | "resume";
      id: string;
      expectedStake?: number;
    }
  | { type: "topup"; id: string; amount: number }
  | {
      type: "proof" | "exception";
      id: string;
      occurrence: string;
      text: string;
      kind?: "extension" | "excuse";
      photo?: PhotoRef;
    }
  | {
      type: "review";
      ownerId?: string;
      expectedRemaining?: number;
      beforeDeadline?: boolean;
      id: string;
      kind: "proof" | "exception";
      verdict: "accepted" | "approved" | "rejected";
      feedback: string;
    }
) & { share?: import("./social.ts").Share };
export function checkId(id: string) {
  if (
    typeof id !== "string" ||
    !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id)
  )
    throw Error("Invalid identifier.");
  return id;
}
export function applyCommand(
  input: EngineState,
  c: Command,
  now: number,
  partner: string | null,
  reviewer = false,
): EngineState {
  const s = reconcile(input, now);
  if (reviewer !== (c.type === "review"))
    throw Error("This action is not permitted.");
  if (typeof c.id !== "string" || !c.id || c.id.length > 150)
    throw Error("Invalid request.");
  let next: EngineState;
  switch (c.type) {
    case "plan":
    case "planningAlert":
      next = setPlanning(s, c, now);
      break;
    case "create": {
      checkId(c.id);
      const {
        title,
        frequency,
        days,
        weeklyTarget,
        date,
        time,
        endDate,
        stake,
        verification,
        strictness,
        evidence,
        proof,
      } = c.draft;
      if (!["Self", "Friend"].includes(verification))
        throw Error("Choose self or friend verification.");
      if (!partner && (verification === "Friend" || strictness !== "Strict"))
        throw Error("Connect a friend first, or use Strict self-verification.");
      if (
        !Array.isArray(days) ||
        days.length > 7 ||
        days.some((d) => !Number.isInteger(d) || d < 0 || d > 6) ||
        typeof date !== "string" ||
        date.length > 10 ||
        typeof time !== "string" ||
        (endDate !== null && typeof endDate !== "string")
      )
        throw Error("Invalid schedule.");
      next = signGoal(
        s,
        {
          title,
          frequency,
          days,
          weeklyTarget,
          date,
          time,
          endDate,
          stake,
          mode: c.draft.mode,
          verification,
          strictness,
          evidence,
          proof,
          friend: partner || "",
        },
        now,
        c.id,
        c.ink,
        c.editId,
      );
      break;
    }
    case "end":
    case "quit":
    case "delete":
    case "archive":
    case "restore":
      next = manage(s, c, now);
      break;
    case "complete":
      next = releaseOccurrence(s, c.id, now, "self");
      break;

    case "pause":
    case "resume":
      next = changeGoal(s, c.id, c.type, now, c.expectedStake);
      break;
    case "topup":
      next = topUp(s, c.amount, now, checkId(c.id));
      break;
    case "exception":
      next = requestException(
        s,
        c.occurrence,
        c.kind!,
        c.text,
        now,
        checkId(c.id),
      );
      break;
    case "proof": {
      if (c.photo) {
        checkId(c.photo.id);
        if (
          c.photo.type !== "image/jpeg" ||
          c.photo.size > MAX_PHOTO ||
          s.evidence.some((e) => e.photo?.id === c.photo?.id && e.id !== c.id)
        )
          throw Error("Invalid compressed photo.");
      }
      next = submitEvidence(
        s,
        c.occurrence,
        { text: c.text, photo: c.photo },
        now,
        checkId(c.id),
      );
      break;
    }
    case "review": {
      if (
        !partner ||
        typeof c.feedback !== "string" ||
        c.feedback.length > 2000
      )
        throw Error("Invalid review.");
      const actor = { kind: "friend" as const, name: partner };
      if (
        c.kind === "proof" &&
        (c.verdict === "accepted" || c.verdict === "rejected")
      )
        next = reviewEvidence(s, c.id, c.verdict, actor, now, c.feedback);
      else if (
        c.kind === "exception" &&
        (c.verdict === "approved" || c.verdict === "rejected")
      )
        next = reviewException(s, c.id, c.verdict, actor, now, c.feedback);
      else throw Error("Invalid decision.");
      break;
    }
    default:
      throw Error("Unknown operation.");
  }
  assertState(next);
  return next;
}
// Only assigned submissions are visible. Never return the partner's snapshot.
export function reviewers(
  g: EngineState["goals"][number],
  legacy: string | null,
) {
  if (g.verification !== "Friend" && g.strictness === "Strict") return [];
  return g.reviewerIds ?? (legacy ? [legacy] : []);
}
export function selectedReviewers(
  ids: unknown,
  friends: { id: string; name: string }[],
) {
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > friends.length ||
    new Set(ids).size !== ids.length
  )
    throw Error("Select connected reviewers.");
  return ids.map((id) => {
    const peer = friends.find((p) => p.id === id);
    if (!peer) throw Error("Select connected reviewers.");
    return peer;
  });
}
export function decide(
  input: EngineState,
  c: Extract<Command, { type: "review" }>,
  now: number,
  viewer: { id: string; name: string },
  legacy: string | null,
) {
  const s = reconcile(input, now);
  const row = (c.kind === "proof" ? s.evidence : s.requests).find(
    (r) => r.id === c.id,
  );
  if (
    !row ||
    row.status !== "pending" ||
    ("verification" in row && row.verification !== "Friend")
  )
    throw Error("This review is unavailable.");
  const ids =
    row.assigned ??
    reviewers(
      s.goals.find((g) => g.id === row.goalId)!,
      legacy,
    );
  if (!ids.includes(viewer.id) || row.declined?.includes(viewer.id))
    throw Error("This review is unavailable.");
  if (
    c.verdict === "rejected" &&
    ((c.expectedRemaining !== undefined &&
      c.expectedRemaining !== ids.length - (row.declined?.length ?? 0)) ||
      (c.beforeDeadline !== undefined &&
        c.beforeDeadline !== s.lastNow < row.deadlineAt))
  )
    throw Error(
      "Review conditions changed. Refresh and check the outcome before deciding.",
    );
  if (
    c.verdict === "rejected" &&
    (row.declined?.length || 0) + 1 < ids.length
  ) {
    if (typeof c.feedback !== "string" || c.feedback.length > 2000)
      throw Error("Invalid feedback.");
    row.declined = [...(row.declined || []), viewer.id];
    row.feedback = [row.feedback, c.feedback.trim()]
      .filter(Boolean)
      .join(" · ")
      .slice(0, 2000);
    return s;
  }
  const next = applyCommand(
    s,
    {
      ...c,
      feedback: [row.feedback, c.feedback]
        .filter(Boolean)
        .join(" · ")
        .slice(0, 2000),
    },
    now,
    row.friend,
    true,
  );
  const resolved = (c.kind === "proof" ? next.evidence : next.requests).find(
    (r) => r.id === c.id,
  )!;
  resolved.reviewer = viewer.name;
  return next;
}
export function inbox(
  s: EngineState,
  reviewer: string,
  viewer?: string,
  legacy: string | null = null,
) {
  const items = [
    ...s.evidence.filter((e) => e.verification === "Friend"),
    ...s.requests,
  ];
  return items
    .filter((r) =>
      viewer
        ? (
            r.assigned ??
            reviewers(
              s.goals.find((g) => g.id === r.goalId)!,
              legacy,
            )
          ).includes(viewer)
        : r.friend === reviewer,
    )
    .map((r) => {
      const g = s.goals.find((g) => g.id === r.goalId)!;
      return {
        id: r.id,
        title: g.title,
        proof: g.proof,
        reviewBy: "reviewBy" in r ? r.reviewBy : undefined,
        remainingReviewers: Math.max(
          1,
          (r.assigned ?? reviewers(g, legacy)).length -
            (r.declined?.length ?? 0),
        ),
        stake: g.stake,
        submittedAt: r.submittedAt,
        deadline: r.deadlineAt,
        status:
          viewer && r.status === "pending" && r.declined?.includes(viewer)
            ? "declined"
            : r.status,
        feedback: r.feedback,
        kind: "text" in r ? ("proof" as const) : r.kind,
        text: "text" in r ? r.text : r.reason,
        photo: "photo" in r ? r.photo : undefined,
        newDueAt: "newDueAt" in r ? r.newDueAt : undefined,
      };
    })
    .sort((a, b) => b.submittedAt - a.submittedAt);
}
type CheerPeer = { id: string; friends: string[]; snapshot: EngineState };

// Store only on the sender. Project just the intended recipient's reactions.
export function cheer(
  sender: CheerPeer,
  peers: CheerPeer[],
  request: { recipient: string; goal: string; win: number },
  now: number,
) {
  const peer = peers.find((p) => p.id === request.recipient);
  if (
    !peer ||
    peer.id === sender.id ||
    !sender.friends.includes(peer.id) ||
    !peer.friends.includes(sender.id)
  )
    throw Error("Connect with this friend first.");
  const goal = progress(peer.snapshot, sender.id, null).find(
    (g) => g.id === request.goal,
  );
  if (!goal?.last || goal.last !== request.win)
    throw Error("This activity changed. Refresh Friends.");
  const rows = (sender.snapshot.cheers ?? []).filter(
    (c) => now - c.at < 30 * DAY,
  );
  const sent = rows.filter((c) => c.recipient === peer.id);
  if (sent.some((c) => c.goal === goal.id && c.win === goal.last))
    return sender.snapshot;
  if (sent.filter((c) => now - c.at < DAY).length >= 3)
    throw Error(
      "You sent three cheers to this friend in the past 24 hours. Try again later.",
    );
  return {
    ...sender.snapshot,
    cheers: [
      ...rows,
      { recipient: peer.id, goal: goal.id, win: goal.last, at: now },
    ],
  };
}

export function receivedCheers(
  sender: EngineState,
  recipient: string,
  own: EngineState,
  now: number,
) {
  return (sender.cheers ?? [])
    .filter(
      (c) =>
        c.recipient === recipient &&
        now - c.at < 30 * DAY &&
        own.goals.some((g) => g.id === c.goal),
    )
    .map(({ goal, win, at }) => ({ goal, win, at }));
}

export type Snapshot = {
  social?: import("./social.ts").Social;
  state: EngineState;
  name: string;
  partner: string | null;
  friends: {
    id: string;
    name: string;
    avatar?: string;
    cheers?: ReturnType<typeof receivedCheers>;
    streak: ReturnType<typeof streaks>["personal"];
    goals: ReturnType<typeof progress>;
  }[];
  inbox: (ReturnType<typeof inbox>[number] & {
    ownerId: string;
    ownerName: string;
  })[];
  invite?: string;
  inviter?: string;
};

// Only read a full snapshot when a deadline, reminder or date boundary is due.
export function nextWake(s: EngineState, now: number) {
  let next = wallTime(
    addDays(localDate(now, s.timezone), 1),
    "00:00",
    s.timezone,
  );
  const consider = (at: number) => {
    if (at > now) next = Math.min(next, at);
  };
  const day = localDate(now, s.timezone);
  if (
    s.planning?.morning !== false &&
    s.occurrences.some((o) => o.status === "active")
  )
    consider(wallTime(day, times.morning, s.timezone));
  if (
    s.planning?.evening !== false &&
    s.planning?.choices?.some((c) => c.date === day && c.choice === "plan")
  )
    consider(wallTime(day, times.evening, s.timezone));
  for (const o of s.occurrences)
    if (o.status === "active") {
      consider(o.dueAt - 7200000);
      consider(o.dueAt - 1800000);
      consider(o.dueAt);
    }
  for (const e of [...s.evidence, ...s.requests])
    if (e.status === "pending") {
      consider(e.submittedAt + 21600000);
      if ("reviewBy" in e) consider(e.reviewBy);
    }
  return new Date(next).toISOString();
}

// Never send a peer's raw account, wallet, proof or signing data to the feed.
export function progress(
  s: EngineState,
  viewer: string,
  legacy: string | null,
  runs = streaks(s),
) {
  return s.goals.map((g) => {
    const assigned = reviewers(g, legacy).includes(viewer);
    const rows = s.occurrences.filter((o) => o.goalId === g.id);
    const completed = rows.filter((o) => o.status === "completed");
    const open = rows.filter((o) => o.status === "active");
    const last = completed.reduce<number | undefined>(
      (latest, o) => Math.max(latest ?? 0, runs.completedAt(o)),
      undefined,
    );
    return {
      streak: runs.goals.get(g.id)!,
      id: g.id,
      title: g.title,
      created: g.createdAt,
      frequency: g.frequency,
      paused: g.state === "paused" && !g.ending,
      missed: rows.filter((o) => o.status === "missed").length,
      excused: rows.filter((o) => o.status === "excused").length,
      done: completed.length,
      open: open.length,
      last,
      ending: g.ending
        ? {
            at: g.ending.at,
            quit: g.ending.quit,
            reasons: assigned ? g.ending.reasons : [],
            note: assigned ? g.ending.note : "",
          }
        : undefined,
    };
  });
}
