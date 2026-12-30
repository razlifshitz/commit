import { focus } from "./progressCoach";
import { Challenge, Cheers } from "./Momentum";
import { Button } from "@mui/material";
import {
  FileText,
  Camera,
  Check,
  Clock,
  Flame,
  Plus,
  X,
  Users,
} from "lucide-react";
import {
  addDays,
  completionTime,
  localDate,
  weekStart,
  type EngineState,
  type GoalView,
} from "./engine";
import { analytics } from "./analytics";
import { icons } from "./goalIcons";
import { suggestions } from "../supabase/functions/_shared/planning";
import { decisionMessage } from "../supabase/functions/_shared/decision";

type Props = {
  state: EngineState;
  goals: GoalView[];
  dateLabel: string;
  disabled: boolean;
  go: (page: string) => void;
  details: (id: string) => void;
  complete: (task: GoalView) => void;
  plan: (task: GoalView, choice: "plan" | "skip" | "clear") => void;
  pendingReviews: number;
};
export function CommitmentToday({
  state: s,
  goals,
  dateLabel,
  disabled,
  go,
  details,
  complete,
  plan,
  pendingReviews,
}: Props) {
  const stats = analytics(s, 7),
    today = stats.today,
    start = weekStart(today),
    zone = s.timezone;
  const credit = completionTime(s);
  const date = (t: number) => localDate(t, zone);
  const pick = focus(s);
  const cue = (g: GoalView) =>
    pick?.task.id === g.id ? (
      <div className="focus-cue">Up next · {pick.reason}</div>
    ) : null;
  const prompts = suggestions(s, goals);
  const byId = new Map(goals.map((g) => [g.id, g]));
  const completed = s.occurrences.filter(
    (o) =>
      o.status === "completed" &&
      date(credit(o)) === today &&
      byId.has(o.goalId) &&
      (byId.get(o.goalId)?.frequency !== "Flexible weekly" ||
        date(o.dueAt) === today),
  );
  const due = goals.filter((g) => g.status === "active");
  const missed = s.occurrences.filter(
    (o) =>
      o.status === "missed" &&
      date(o.resolvedAt ?? o.dueAt) === today &&
      byId.has(o.goalId),
  );
  const weekly = goals.filter(
    (g) =>
      g.frequency === "Flexible weekly" &&
      s.occurrences.some(
        (o) =>
          o.goalId === g.id &&
          (o.status === "active" ||
            (weekStart(date(o.opensAt)) === start && o.status !== "missed")),
      ),
  );
  const next = goals.filter(
    (g) => g.status === "upcoming" && !weekly.includes(g),
  );
  const showed = stats.week.at(-1)!.completed > 0;
  const dueSlots = (g: GoalView) =>
    s.occurrences.filter(
      (o) =>
        o.goalId === g.id && o.status === "active" && date(o.dueAt) <= today,
    ).length;
  const count =
    due.reduce((n, g) => n + dueSlots(g), 0) + completed.length + missed.length;
  const waiting = s.evidence.find(
    (e) => e.status === "pending" && date(e.submittedAt) === today,
  );

  const submit = (g: GoalView) => {
    const self = g.verification === "Self";
    return (
      <Button
        variant="outlined"
        fullWidth
        disabled={disabled}
        onClick={() => complete(g)}
        startIcon={
          self ? (
            <Check />
          ) : g.goal.evidence === "Written evidence" ? (
            <FileText />
          ) : (
            <Camera />
          )
        }
      >
        {self
          ? "Confirm completion"
          : g.goal.evidence === "Written evidence"
            ? "Write proof"
            : "Add photo"}
      </Button>
    );
  };
  const pending = (g: GoalView) =>
    g.engineStatus.startsWith("Pending") || !g.dueAt || g.dueAt <= s.lastNow;
  return (
    <section className="commit-today">
      <p className="ct-date">{dateLabel}</p>
      <h1>Keep showing up.</h1>
      <div className="ct-grid">
        <div>
          <button
            className="ct-hero"
            onClick={() => go(goals.length ? "insights" : "create")}
          >
            <span className="ct-hero-line">
              <span>
                <strong>
                  {stats.current
                    ? stats.current + "-day streak"
                    : "Start a streak"}
                </strong>
                <span>
                  {showed
                    ? "You showed up today."
                    : stats.week.at(-1)!.pending
                      ? "Waiting for " +
                        (waiting?.friend || "a reviewer") +
                        " to review your proof."
                      : goals.length
                        ? "One completion earns a check."
                        : "Make your first commitment."}
                </span>
              </span>
              <Flame size={56} strokeWidth={1.7} />
            </span>
            <span className="ct-days">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                (label, i) => {
                  const d = addDays(start, i),
                    day = stats.week.find((w) => w.date === d);
                  const status = day?.completed
                    ? "done"
                    : day?.pending
                      ? "waiting"
                      : day?.missed
                        ? "missed"
                        : day?.excused
                          ? "excused"
                          : d < today
                            ? "rest"
                            : "open";
                  return (
                    <span
                      key={label}
                      className={status}
                      aria-current={today === d ? "date" : undefined}
                      aria-label={label + " " + status}
                    >
                      {label}
                      <i>
                        {status === "done" ? (
                          <Check size={16} strokeWidth={3.5} />
                        ) : status === "waiting" ? (
                          <Clock size={16} />
                        ) : status === "missed" ? (
                          <X size={15} />
                        ) : status === "excused" ? (
                          "E"
                        ) : null}
                      </i>
                    </span>
                  );
                },
              )}
            </span>
          </button>
          <Cheers />

          {!!pendingReviews && (
            <Button startIcon={<Users />} onClick={() => go("reviews")}>
              Review {pendingReviews} incoming{" "}
              {pendingReviews === 1 ? "request" : "requests"}
            </Button>
          )}
          <div className="ct-heading">
            <h2>Today</h2>
            {count > 0 && (
              <span>
                {completed.length} of {count} done
              </span>
            )}
          </div>
          {due
            .sort(
              (a, b) =>
                Number(b.id === pick?.task.id) - Number(a.id === pick?.task.id),
            )
            .map((g) => {
              const Icon = icons[g.icon];
              return (
                <article className="ct-card" key={g.id}>
                  {cue(g)}
                  <button className="ct-line" onClick={() => details(g.id)}>
                    <Icon />
                    <span>
                      <b>{g.title}</b>
                      <small>
                        {pending(g)
                          ? g.engineStatus
                          : (dueSlots(g) > 1 ? dueSlots(g) + " open · " : "") +
                            "Due today · " +
                            new Date(g.dueAt!)
                              .toLocaleTimeString("en-US", {
                                timeZone: zone,
                                hour: "numeric",
                                minute: "2-digit",
                              })
                              .replace(":00 ", " ")}
                      </small>
                    </span>
                  </button>
                  {!pending(g) && submit(g)}
                </article>
              );
            })}
          {[...completed, ...missed].map((o) => (
            <button
              key={o.id}
              className={"ct-card ct-line ct-result " + o.status}
              onClick={() => details(o.goalId)}
            >
              {o.status === "completed" ? <Check /> : <X />}
              <b>{byId.get(o.goalId)?.title}</b>
              <small>{o.status === "completed" ? "Done" : "Missed"}</small>
            </button>
          ))}
          {!count && (
            <div className="ct-card">
              {!goals.length ? (
                <>
                  <b>What will you commit to?</b>
                  <p>
                    Start with a template or write your own. Pick a schedule,
                    sign, then check in here. You can invite a friend at any
                    time.
                  </p>
                  <Button
                    variant="contained"
                    startIcon={<Plus />}
                    onClick={() => go("create")}
                  >
                    Create your first goal
                  </Button>
                  <Button onClick={() => go("profile")}>Invite a friend</Button>
                </>
              ) : (
                <span>
                  {prompts.some((p) => p.choice === "plan")
                    ? "Your planned sessions are below."
                    : showed
                      ? "You’re all caught up."
                      : "Nothing due today."}
                </span>
              )}
            </div>
          )}
        </div>
        <div>
          {!!weekly.length && (
            <div className="ct-heading">
              <h2>This week</h2>
            </div>
          )}
          {weekly
            .sort(
              (a, b) =>
                Number(b.id === pick?.task.id) - Number(a.id === pick?.task.id),
            )
            .map((g) => {
              const Icon = icons[g.icon],
                prompt = prompts.find((p) => p.task.id === g.id);
              const rows = s.occurrences.filter(
                (o) =>
                  o.goalId === g.id && weekStart(date(o.opensAt)) === start,
              );
              const done = rows.filter((o) => o.status === "completed").length,
                target = g.goal.weeklyTarget;
              const approval = s.evidence
                .filter(
                  (e) =>
                    e.goalId === g.id &&
                    e.status === "accepted" &&
                    e.verification === "Friend" &&
                    rows.some((o) => o.id === e.occurrenceId),
                )
                .sort((a, b) => b.reviewedAt! - a.reviewedAt!)[0];
              const left =
                prompt?.left ??
                rows.filter((o) => o.status === "active").length;
              const deadline =
                g.dueAt && date(g.dueAt) === today
                  ? "today"
                  : g.dueAt
                    ? new Date(g.dueAt).toLocaleDateString("en-US", {
                        weekday: "long",
                        timeZone: zone,
                      })
                    : "";
              return (
                <article key={g.id} className="ct-card ct-week">
                  {!due.includes(g) && cue(g)}
                  <button className="ct-line" onClick={() => details(g.id)}>
                    <Icon />
                    <span>
                      <b>{g.title}</b>
                    </span>
                    <small>
                      {done} of {target}
                    </small>
                  </button>
                  <div className="ct-bars">
                    {Array.from({ length: target }, (_, i) => (
                      <i key={i} className={i < done ? "filled" : ""} />
                    ))}
                  </div>
                  <small>
                    {!left && done === target
                      ? "Target reached"
                      : !prompt
                        ? g.engineStatus
                        : left +
                          " session" +
                          (left === 1 ? "" : "s") +
                          " left · Due " +
                          deadline}
                  </small>
                  {prompt && prompt.days > 1 && submit(g)}
                  {prompt &&
                    prompt.days > 1 &&
                    (prompt.choice ? (
                      <>
                        <div className="ct-actions">
                          <b>
                            {prompt.choice === "plan"
                              ? "Planned for today"
                              : "Not today"}
                          </b>
                          <Button
                            disabled={disabled}
                            onClick={() => plan(g, "clear")}
                          >
                            Undo
                          </Button>
                        </div>
                      </>
                    ) : (
                      <div className="ct-actions">
                        <Button
                          variant="contained"
                          disabled={disabled}
                          onClick={() => plan(g, "plan")}
                        >
                          Plan for today
                        </Button>
                        <Button
                          disabled={disabled}
                          onClick={() => plan(g, "skip")}
                        >
                          Not today
                        </Button>
                      </div>
                    ))}
                  {approval && (
                    <button
                      className="ct-note"
                      onClick={() => go("decision/" + approval.id)}
                    >
                      <span>{approval.reviewer?.[0] ?? "✓"}</span>
                      {decisionMessage(approval, g.title)}
                    </button>
                  )}
                </article>
              );
            })}
          <Challenge state={s} />
          {!!next.length && (
            <div className="ct-heading">
              <h2>Upcoming</h2>
            </div>
          )}
          {next.map((g) => (
            <button
              key={g.id}
              className="ct-card ct-line"
              onClick={() => details(g.id)}
            >
              <b>{g.title}</b>
              <small>{g.due}</small>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
