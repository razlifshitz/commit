import {
  reconcile,
  changeGoal,
  cancellationStake,
  localDate,
  nextDeadline,
  createGoal,
  weekStart,
  addDays,
  type Goal,
  type GoalInput,
  type EngineState,
} from "./engine.ts";
export type Ink = number[][] | { method: "typed"; name: string };
export function signed(ink: Ink) {
  if (!Array.isArray(ink)) return ink?.method === "typed" && typeof ink.name === "string" && ink.name.length <= 100 && /\p{L}/u.test(ink.name);
  if (ink.length > 32) return false;
  let distance = 0,
    count = 0;
  for (const stroke of ink) {
    if (
      !Array.isArray(stroke) ||
      stroke.length % 2 ||
      (count += stroke.length) > 3200
    )
      return false;
    for (let i = 0; i < stroke.length; i += 2) {
      const x = stroke[i],
        y = stroke[i + 1];
      if (
        !Number.isInteger(x) ||
        !Number.isInteger(y) ||
        x < 0 ||
        x > 320 ||
        y < 0 ||
        y > 120
      )
        return false;
      if (i) distance += Math.hypot(x - stroke[i - 2], y - stroke[i - 1]);
    }
  }
  return count >= 6 && distance >= 28;
}
export const reasons = [
  "I achieved my goal",
  "My priorities changed",
  "My schedule changed",
  "Health or injury",
  "Too difficult",
  "Other",
];
export type Ending = {
  reasons: string[];
  note: string;
  at: number;
  quit: boolean;
};
export type Manage = {
  type: "end" | "quit" | "archive" | "restore" | "delete";
  id: string;
  ink?: Ink;
  reasons?: string[];
  note?: string;
  expectedStake?: number;
};
export function options(s: EngineState, g: Goal) {
  const rows = s.occurrences.filter((o) => o.goalId === g.id);
  const open = rows.some((o) => o.status === "active");
  const recurring =
    g.frequency !== "One-time" &&
    g.state !== "cancelled" &&
    !g.ending &&
    (!g.endDate || g.endDate >= localDate(s.lastNow, g.timezone));
  const future =
    recurring && (g.state === "paused" || nextDeadline(g, s.lastNow) !== null);
  return {
    open,
    recurring,
    future,
    canDelete: !rows.length && !g.ending && !g.archived,
    canArchive: !open && !future,
  };
}
export function manage(input: EngineState, c: Manage, now: number) {
  let s = reconcile(input, now);
  const g = s.goals.find((g) => g.id === c.id);
  if (!g) throw Error("Goal not found.");
  const { open, recurring, canDelete, canArchive } = options(s, g);
  if (c.type === "delete" && canDelete)
    s.goals = s.goals.filter((x) => x !== g);
  else if (c.type === "archive" && canArchive) g.archived = true;
  else if (c.type === "restore" && g.archived) g.archived = false;
  else if (
    ((c.type === "end" && recurring) || (c.type === "quit" && open)) &&
    !g.archived
  ) {
    if (!signed(c.ink!)) throw Error("Please sign to confirm.");
    if (c.expectedStake !== cancellationStake(s, c.id))
      throw Error("Your reserved amount changed. Review it again.");
    const list = c.reasons;
    if (
      !Array.isArray(list) ||
      !list.length ||
      list.length > reasons.length ||
      !list.every((r) => reasons.includes(r)) ||
      typeof c.note !== "string" ||
      c.note.length > 500 ||
      (list.includes("Other") && !c.note.trim())
    )
      throw Error("Choose a reason and explain Other.");
    if (c.type === "quit")
      s = changeGoal(s, c.id, "cancel", now, c.expectedStake);
    else g.state = "paused";
    s.goals.find((x) => x.id === c.id)!.ending = {
      at: s.lastNow,
      reasons: [...new Set(list)],
      note: c.note.trim(),
      quit: c.type === "quit",
    };
  } else throw Error("This goal has changed. Review the available actions.");
  return s;
}
export function effectiveDate(g: Goal, frequency: string, today: string) {
  return g.frequency === "Flexible weekly" || frequency === "Flexible weekly"
    ? addDays(weekStart(today), 7)
    : addDays(today, 1);
}
export function signGoal(
  input: EngineState,
  draft: GoalInput,
  now: number,
  id: string,
  ink: Ink,
  editId?: string,
) {
  if (!signed(ink)) throw Error("Please sign this commitment.");
  const s = reconcile(input, now);
  let start: string | undefined;
  if (editId) {
    const old = s.goals.find((g) => g.id === editId);
    if (
      !old ||
      !options(s, old).recurring ||
      old.archived ||
      draft.frequency === "One-time"
    )
      throw Error("Only ongoing recurring schedules can be edited.");
    start = effectiveDate(
      old,
      draft.frequency,
      localDate(s.lastNow, s.timezone),
    );
    old.state = "paused";
    old.ending = {
      at: s.lastNow,
      reasons: ["Schedule updated"],
      note: "",
      quit: false,
    };
  }
  const next = createGoal(s, draft, now, id, start);
  next.goals.at(-1)!.signedAt = next.lastNow;
  return next;
}
