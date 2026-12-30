import {
  completionTime,
  goalViews,
  localDate,
  weekStart,
  type EngineState,
} from "./engine.ts";
import { suggestions } from "../supabase/functions/_shared/planning.ts";
import { streaks } from "../supabase/functions/_shared/streaks.ts";

function nearHour(a: number, b: number) {
  const delta = Math.abs(a - b);
  return Math.min(delta, 24 - delta) <= 1;
}
export function focus(s: EngineState) {
  const now = s.lastNow,
    today = localDate(now, s.timezone);
  const views = goalViews(s);
  const plans = suggestions(s, views);
  const pending = new Set(
    [...s.evidence, ...s.requests]
      .filter((e) => e.status === "pending")
      .map((e) => e.occurrenceId),
  );
  const credit = completionTime(s);
  const options = views.flatMap((task) => {
    const o = task.occurrence;
    if (
      !o ||
      task.goal.archived ||
      o.status !== "active" ||
      o.opensAt > now ||
      o.dueAt <= now ||
      pending.has(o.id)
    )
      return [];
    const plan = plans.find((p) => p.task.id === task.id);
    const due = localDate(o.dueAt, s.timezone) === today;
    if ((!due && !plan) || (plan?.choice === "skip" && !due)) return [];
    const planned = plan?.choice === "plan";
    const history = s.occurrences.filter(
      (row) =>
        row.goalId === task.id &&
        (row.status === "completed" || row.status === "missed"),
    );
    const last = history.sort(
      (a, b) =>
        b.opensAt - a.opensAt || (b.resolvedAt ?? 0) - (a.resolvedAt ?? 0),
    )[0];
    const comeback = last?.status === "missed";
    const times = history
      .filter((r) => r.status === "completed")
      .slice(0, 8)
      .map((r) => credit(r));
    const hour = (t: number) =>
      Number(
        new Date(t).toLocaleString("en-GB", {
          timeZone: s.timezone,
          hour: "2-digit",
          hourCycle: "h23",
        }),
      );
    const usual =
      times.length >= 3 &&
      times.filter((t) => nearHour(hour(t), hour(now))).length >
        times.length / 2;
    const minutes = Math.ceil((o.dueAt - now) / 60000);
    const reason =
      due && minutes <= 120
        ? "Due in " + minutes + " min"
        : planned
          ? "You planned this for today"
          : comeback
            ? "A fresh start after a miss"
            : usual
              ? "You usually finish around now"
              : due
                ? "Your next deadline"
                : plan!.left + " left in " + plan!.days + " days";
    const rank = due
      ? 0
      : planned
        ? 1
        : plan!.urgency >= 2
          ? 2
          : usual
            ? 3
            : comeback
              ? 4
              : 5;
    return [
      { task, reason, rank, deadline: o.dueAt, planOnly: !due && !planned },
    ];
  });
  return options.sort((a, b) => a.rank - b.rank || a.deadline - b.deadline)[0];
}

export function milestones(s: EngineState) {
  const { personal, completedAt } = streaks(s);
  const wins = s.occurrences.filter((o) => o.status === "completed");
  const start = weekStart(localDate(s.lastNow, s.timezone));
  const days = new Set(wins.map((o) => localDate(completedAt(o), s.timezone)));
  const weekly = [...days].filter((d) => weekStart(d) === start).length;
  const badges = [
    { name: "First step", goal: 1, value: wins.length, unit: "completion" },
    {
      name: "On a roll",
      goal: 3,
      value: personal.best,
      unit: "day best streak",
    },
    {
      name: "Double digits",
      goal: 10,
      value: wins.length,
      unit: "completions",
    },
    {
      name: "Seven-day streak",
      goal: 7,
      value: personal.best,
      unit: "day best streak",
    },
    { name: "Regular", goal: 30, value: days.size, unit: "active days" },
    { name: "Century", goal: 100, value: wins.length, unit: "completions" },
  ].map((b) => ({ ...b, earned: b.value >= b.goal }));
  return {
    weekly,
    badges,
    earned: badges.filter((b) => b.earned).length,
    next: badges.find((b) => !b.earned),
  };
}
