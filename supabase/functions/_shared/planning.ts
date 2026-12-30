import {
  addDays,
  goalViews,
  localDate,
  weekStart,
  reconcile,
  wallTime,
  type EngineState,
} from "./engine.ts";
import { stakeMoney } from "./currency.ts";

type Choice = "plan" | "skip" | "clear";
export type PlanCommand =
  | {
      type: "plan";
      id: string;
      occurrence: string;
      date: string;
      choice: Choice;
    }
  | { type: "planningAlert"; id: "morning" | "evening"; enabled: boolean };
export type PlanningState = {
  choices?: {
    date: string;
    goal: string;
    slot: string;
    choice: Exclude<Choice, "clear">;
  }[];
  morning?: boolean;
  evening?: boolean;
};
export const times = { morning: "08:00", evening: "18:00" };
export function suggestions(s: EngineState, views = goalViews(s)) {
  const today = localDate(s.lastNow, s.timezone);
  const pending = new Set(
    [...s.evidence, ...s.requests]
      .filter((e) => e.status === "pending")
      .map((e) => e.occurrenceId),
  );
  return views
    .flatMap((task) => {
      const { goal: g, occurrence: o } = task;
      if (
        g.archived ||
        g.frequency !== "Flexible weekly" ||
        !o ||
        o.status !== "active" ||
        o.dueAt <= s.lastNow ||
        o.opensAt > s.lastNow ||
        pending.has(o.id)
      )
        return [];
      const due = localDate(o.dueAt, s.timezone);
      const days = 1 + (Date.parse(due) - Date.parse(today)) / 86400000;
      const left = s.occurrences.filter(
        (row) =>
          row.goalId === g.id &&
          row.status === "active" &&
          row.dueAt === o.dueAt &&
          !pending.has(row.id),
      ).length;
      const urgency =
        left > days ? 3 : left === days ? 2 : left === days - 1 ? 1 : 0;
      const hint = [
        "On track",
        "Good day to make progress",
        "Recommended today",
        "At risk",
      ][urgency];
      const choice = s.planning?.choices?.find(
        (c) => c.date === today && c.goal === g.id && c.slot === o.id,
      )?.choice;
      return [{ task, days, left, hint, urgency, choice }];
    })
    .sort((a, b) => b.urgency - a.urgency || a.days - b.days);
}
export function setPlanning(input: EngineState, c: PlanCommand, now: number) {
  const s = reconcile(input, now);
  const planning = (s.planning ??= {});
  if (c.type === "planningAlert") {
    if (
      !["morning", "evening"].includes(c.id) ||
      typeof c.enabled !== "boolean"
    )
      throw Error("Invalid notification preference.");
    planning[c.id] = c.enabled;
    return s;
  }
  const today = localDate(s.lastNow, s.timezone);
  const item = suggestions(s).find(
    (x) => x.task.id === c.id && x.task.occurrence?.id === c.occurrence,
  );
  if (
    c.date !== today ||
    !item ||
    item.days <= 1 ||
    !["plan", "skip", "clear"].includes(c.choice)
  )
    throw Error("This plan is no longer available. Refresh Today.");
  planning.choices = (planning.choices ?? []).filter(
    (x) => x.date === today && x.goal !== c.id,
  );
  if (c.choice !== "clear")
    planning.choices.push({
      date: today,
      goal: c.id,
      slot: c.occurrence,
      choice: c.choice,
    });
  return s;
}
export function planningAlerts(s: EngineState, now: number) {
  const today = localDate(now, s.timezone);
  const alerts: { key: string; message: string }[] = [];
  const dueAt = (kind: keyof typeof times) => {
    const elapsed = now - wallTime(today, times[kind], s.timezone);
    return s.planning?.[kind] !== false && elapsed >= 0 && elapsed < 15 * 60000;
  };
  if (!dueAt("morning") && !dueAt("evening")) return alerts;
  const weekly = suggestions(s).filter(
    (x) => x.days > 1 && x.choice !== "skip",
  );
  const planned = weekly.filter((x) => x.choice === "plan").length;
  if (dueAt("evening") && planned) {
    alerts.push({
      key: "plan-evening:" + today,
      message: `You planned ${planned} flexible goal${planned === 1 ? "" : "s"} for today. Still time to make progress, or change plans with no penalty.`,
    });
  }
  if (dueAt("morning")) {
    const pending = new Set(
      [...s.evidence, ...s.requests]
        .filter((e) => e.status === "pending")
        .map((e) => e.occurrenceId),
    );
    const open = s.occurrences.filter(
      (o) => o.status === "active" && o.dueAt > now && !pending.has(o.id),
    );
    const due = open.filter(
      (o) => localDate(o.dueAt, s.timezone) === today,
    ).length;
    if (due || weekly.length) {
      const end = addDays(weekStart(today), 6);
      const risk = open
        .filter((o) => localDate(o.dueAt, s.timezone) <= end)
        .reduce((n, o) => n + o.stakeCents, 0);
      const parts = [
        due && `${due} due today`,
        planned && `${planned} planned`,
        weekly.length > planned &&
          `${weekly.length - planned} flexible goal${weekly.length - planned === 1 ? "" : "s"} to consider`,
      ].filter(Boolean);
      alerts.push({
        key: "plan-morning:" + today,
        message: `Let’s plan your day. ${parts.join(" · ")}.${risk ? " " + stakeMoney(risk / 100) + " on the line this week." : ""}`,
      });
    }
  }
  return alerts;
}
