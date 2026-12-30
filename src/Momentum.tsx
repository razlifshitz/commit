import { Button } from "@mui/material";
import {
  Award,
  ArrowUpRight,
  Check,
  Heart,
  Target,
  Trophy,
} from "lucide-react";
import { useAccount } from "./cloud";
import { focus, milestones } from "./progressCoach";
import type { EngineState, GoalView } from "./engine";
import "./momentum.css";

export function Cheers({ all = false }: { all?: boolean }) {
  const data = useAccount()?.data;
  if (!data) return null;
  const items = data.friends
    .flatMap((f) =>
      (f.cheers ?? []).map((c) => ({
        ...c,
        from: f.name,
        id: f.id,
        title: data.state.goals.find((g) => g.id === c.goal)?.title,
      })),
    )
    .filter(
      (c) => c.title && data.state.lastNow - c.at < (all ? 30 : 1) * 86400000,
    )
    .sort((a, b) => b.at - a.at);
  if (!items.length) return null;
  return all ? (
    <details className="cheer-list" open>
      <summary>Cheers received · {items.length}</summary>
      {items.map((c) => (
        <p key={[c.id, c.goal, c.win].join(":")}>
          <Heart size={16} /> <b>{c.from}</b> cheered you on for{" "}
          <b>{c.title}</b> ·{" "}
          {new Date(c.at).toLocaleDateString("en-GB", {
            timeZone: data.state.timezone,
            month: "short",
            day: "numeric",
          })}
        </p>
      ))}
    </details>
  ) : (
    <a
      className="moment-row"
      href="#reviews"
      onClick={() => window.scrollTo(0, 0)}
    >
      <Heart size={18} />
      <span>
        {items[0].from} cheered you on for {items[0].title}
        {items.length > 1 ? " · +" + (items.length - 1) + " more" : ""}
      </span>
      <ArrowUpRight size={17} />
    </a>
  );
}

export function NextStep({
  state,
  disabled,
  complete,
  plan,
}: {
  state: EngineState;
  disabled: boolean;
  complete: (g: GoalView) => void;
  plan: (g: GoalView) => void;
}) {
  const pick = focus(state);
  if (!pick) return null;
  return (
    <div className="moment-row focus-step">
      <Target size={20} />
      <span>
        <small>{pick.reason} · {pick.task.due}</small>
        <b>{pick.task.title}</b>
      </span>
      <Button
        disabled={disabled}
        onClick={() => (pick.planOnly ? plan(pick.task) : complete(pick.task))}
      >
        {pick.planOnly
          ? "Plan today"
          : pick.task.verification === "Self"
            ? "Check in"
            : pick.task.goal.evidence==="Written evidence" ? "Write proof" : "Add photo"}
      </Button>
    </div>
  );
}

export function Challenge({
  state,
  full = false,
}: {
  state: EngineState;
  full?: boolean;
}) {
  const { weekly, badges, earned, next } = milestones(state);
  if (!state.goals.length && !full) return null;
  const goal = 3;
  const header = (
    <>
      <Trophy size={21} />
      <span>
        <small>Weekly challenge · Sun–Sat</small>
        <b>{weekly >= goal ? "Challenge complete!" : "Show up on 3 days"}</b>
      </span>
      <strong>{weekly >= goal ? weekly + " days" : weekly + " / 3"}</strong>
    </>
  );
  if (!full)
    return (
      <a
        href="#insights"
        onClick={() => window.scrollTo(0, 0)}
        className="moment-row"
      >
        {header}
      </a>
    );
  return (
    <section className="milestones" aria-label="Achievements">
      <div className="moment-row">{header}</div>
      <progress
        value={Math.min(weekly, goal)}
        max={goal}
        aria-label="Weekly challenge"
      />
      <p>
        Complete any goal on three different days. Approved proof counts on the
        day you submitted it. This optional challenge resets Sunday.
      </p>
      <details>
        <summary>
          All-time badges · {earned} of {badges.length}
        </summary>
        <div className="badge-grid">
          {badges.map((b) => (
            <article key={b.name} className={b.earned ? "earned" : ""}>
              {b.earned ? <Check size={19} /> : <Award size={19} />}
              <span>
                <b>{b.name}</b>
                <small>
                  {b.earned ? "Earned · " : ""}
                  {Math.min(b.value, b.goal)} / {b.goal} {b.unit}
                </small>
              </span>
            </article>
          ))}
        </div>
      </details>
      <small>
        {next
          ? "Next up · " +
            next.name +
            " · " +
            next.value +
            " / " +
            next.goal +
            " " +
            next.unit
          : "All badges earned!"}
      </small>
    </section>
  );
}
