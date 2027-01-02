import { ReviewActions } from "./ReviewActions";
import { useState, type ReactNode } from "react";
import { Button, IconButton, Drawer, TextField } from "@mui/material";
import {
  Heart,
  MessageCircle,
  LockKeyhole,
  UsersRound,
  Bell,
  CalendarDays,
  Camera,
  Check,
  CircleCheck,
  CircleX,
  Clock,
  Flag,
  Flame,
  ChevronLeft,
  ShieldCheck,
  Users,
  Hourglass,
  X,
  type LucideIcon,
} from "lucide-react";
import { type BetaData, useAccount } from "./cloud";
import { addDays, localDate, weekStart, type Occurrence } from "./engine";
import { stakeMoney } from "./currency";
import { EvidencePhoto } from "./EvidencePhoto";
import { decisionMessage } from "../supabase/functions/_shared/decision";
import { streaks } from "../supabase/functions/_shared/streaks";
import { goalIcon } from "../supabase/functions/_shared/goalIcon";
import { icons } from "./goalIcons";
import { focus } from "./progressCoach";
import { suggestions } from "../supabase/functions/_shared/planning";
import "./notifications.css";

const clock = (at: number, zone: string) =>
  new Date(at).toLocaleTimeString("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
  });
const dayLabel = (at: number, zone: string) =>
  new Date(at).toLocaleDateString("en-US", {
    timeZone: zone,
    month: "short",
    day: "numeric",
  });
function details(data: BetaData, key: string, fallback: string) {
  const s = data.state;
  const [kind, id, goalId] = key.split(":");
  const row =
    kind === "decision"
      ? [...s.evidence, ...s.requests].find((r) => r.id === id)
      : undefined;
  const slot = s.occurrences.find((o) =>
    row
      ? o.id === row.occurrenceId
      : o.id === key.replace(/:\d+:(30|120)$/, ""),
  );
  const goal = s.goals.find((g) => g.id === (row?.goalId ?? slot?.goalId));
  const friend = ["friend", "ending", "cheer"].includes(kind)
    ? data.friends.find((f) => f.id === id)
    : undefined;
  const ended =
    kind === "ending" ? friend?.goals.find((g) => g.id === goalId) : undefined;
  const review = data.inbox.find(
    (r) => r.ownerId + ":" + r.id === key.replace(/^reminder:/, ""),
  );
  let Icon: LucideIcon = Bell,
    message = fallback;
  if (kind === "social") {
    const postKey = key.split(":").slice(5).join(":");
    const post = data.social?.groups
      .find((g) => g.id === id)
      ?.posts.find((p) => p.key === postKey);
    if (post)
      message =
        fallback + " " + post.title + " · " + dayLabel(post.at, s.timezone);
    Icon =
      goalId === "like" || goalId === "commentLike"
        ? Heart
        : goalId === "reply"
          ? LockKeyhole
          : goalId === "comment"
            ? MessageCircle
            : UsersRound;
  } else if (row && goal) {
    Icon =
      row.status === "rejected"
        ? CircleX
        : row.status === "accepted" || row.status === "approved"
          ? CircleCheck
          : Hourglass;
    if (row.status !== "pending") message = decisionMessage(row, goal.title);
  } else if (review) {
    Icon = review.kind === "proof" ? Camera : Hourglass;
    const name = review.ownerName.split(" ")[0];
    message =
      kind === "reminder"
        ? name + " is waiting for your review."
        : review.kind === "proof"
          ? name + " sent proof for review."
          : name + " requested an " + review.kind + ".";
  } else if (kind.startsWith("plan-")) {
    Icon = CalendarDays;
    message =
      kind === "plan-morning" ? "Plan your day" : "Check your evening plans";
  } else if (kind === "friend") Icon = Users;
  else if (kind === "ending") {
    Icon = Flag;
    if (ended) message = friend?.name + " ended “" + ended.title + "”.";
  } else if (slot && goal) {
    Icon = Clock;
    message =
      goal.title +
      " is due in " +
      (key.endsWith(":30") ? "30 minutes." : "2 hours.");
  }
  return { row, goal, slot, review, friend, ended, Icon, message, kind };
}

export function NotificationCenter({
  back,
  open,
}: {
  back: () => void;
  open: (key: string) => void;
}) {
  const { data, markRead } = useAccount()!;
  const alerts = data.alerts ?? [],
    unread = alerts.filter((a) => !a.read_at);
  const zone = data.state.timezone,
    today = localDate(data.state.lastNow, zone);
  const groups = ["Today", "Yesterday", "Earlier"];
  const [saving, setSaving] = useState(false);
  const [undo, setUndo] = useState<string[]>([]);
  return (
    <section className="alerts">
      <IconButton aria-label="Back" onClick={back}>
        <ChevronLeft size={30} />
      </IconButton>
      <h1>Notifications</h1>
      <div className="alerts-action">
        <Button
          disabled={saving || !unread.length}
          onClick={async () => {
            setSaving(true);
            const keys = unread.map((a) => a.key);
            if (await markRead(keys)) setUndo(keys);
            setSaving(false);
          }}
        >
          Mark all as read
        </Button>
        {!!undo.length && (
          <Button
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              if (await markRead(undo, true)) setUndo([]);
              setSaving(false);
            }}
          >
            Undo
          </Button>
        )}
      </div>
      {!alerts.length && (
        <p className="muted">No notifications in the last 30 days.</p>
      )}
      {groups.map((title, i) => {
        const items = alerts.filter((a) => {
          const date = localDate(Date.parse(a.created), zone);
          return (
            (date === today ? 0 : date === addDays(today, -1) ? 1 : 2) === i
          );
        });
        return items.length ? (
          <section key={title}>
            <h2>{title}</h2>
            {items.map((a) => {
              const { Icon, message } = details(data, a.key, a.message);
              return (
                <button
                  key={a.key}
                  className={"alert-row" + (!a.read_at ? " unread" : "")}
                  onClick={() => open(a.key)}
                >
                  <span>
                    <Icon size={24} />
                  </span>
                  <div>
                    <b dir="auto">{message}</b>
                    <small>
                      {i === 2
                        ? dayLabel(Date.parse(a.created), zone)
                        : clock(Date.parse(a.created), zone)}
                    </small>
                  </div>
                  {!a.read_at && <i aria-label="Unread" role="img" />}
                </button>
              );
            })}
          </section>
        ) : null;
      })}
    </section>
  );
}

type Props = {
  alertKey: string;
  close: () => void;
  historyFor: (goal: string) => void;
  submit: (o: Occurrence) => void;
  go: (page: string) => void;
  plan: (id: string, choice: "plan" | "skip" | "clear") => void;
};
export function NotificationSheet({
  alertKey,
  close,
  historyFor,
  submit,
  go,
  plan,
}: Props) {
  const { data, send, busy } = useAccount()!;
  const [expanded, setExpanded] = useState(false),
    [receipt, setReceipt] = useState("");
  const s = data.state,
    z = s.timezone,
    today = localDate(s.lastNow, z);
  const when = (at: number) =>
    (localDate(at, z) === today ? "" : dayLabel(at, z) + " ") + clock(at, z);
  const alert = data.alerts?.find((a) => a.key === alertKey);
  const { kind, row, goal, slot, friend, ended, review, Icon, message } =
    details(
      data,
      alertKey,
      alert?.message ?? "This notification is no longer available.",
    );
  const available =
    slot &&
    goal &&
    slot.status === "active" &&
    slot.dueAt > s.lastNow &&
    ![...s.evidence, ...s.requests].some(
      (r) => r.occurrenceId === slot.id && r.status === "pending",
    );
  const primary = (label: string, click: () => void, disabled = false) => (
    <Button
      variant="contained"
      fullWidth
      disabled={busy || disabled}
      onClick={click}
    >
      {label}
    </Button>
  );
  const history = goal && (
    <Button onClick={() => historyFor(goal.id)}>View history</Button>
  );
  let heading = "Notification",
    body: ReactNode = null,
    actions: ReactNode = primary("Done", close),
    Symbol = Icon,
    tone = "";
  if (kind === "request") {
    heading = "Friend request";
    actions = primary("View People",()=>go("reviews/people"));
  } else if (kind === "unassigned") {
    const stopped = s.goals.find(g => g.id === alertKey.split(":")[1]);
    heading = stopped ? stopped.title + " ended" : "Goal ended";
    actions = stopped
      ? primary("View history", () => historyFor(stopped.id))
      : primary("View goals", () => go("goals"));
  } else if (kind === "social") {
    const [, group, action, , actor, ...parts] = alertKey.split(":");
    const circle = data.social?.groups.find((g) => g.id === group);
    const post = circle?.posts.find((p) => p.key === parts.join(":"));
    const destination =
      action === "reply"
        ? "private"
        : action === "like"
          ? "fans"
          : action === "commentLike" || action === "comment"
            ? "comments"
            : "post";
    heading = post?.title || circle?.name || "Friends";
    if (post && actor) {
      body = (
        <p>
          {circle?.name} ·{" "}
          {destination === "private"
            ? "Private conversation"
            : "Group check-in"}
        </p>
      );
      actions = primary(
        {
          private: "Open conversation",
          fans: "See who liked it",
          comments: "View comments",
          post: "View check-in",
        }[destination],
        () =>
          go(
            "reviews/group/" +
              group +
              "/" +
              destination +
              "/" +
              actor +
              "/" +
              post.key,
          ),
      );
    } else if (action === "join" && circle?.admin)
      actions = primary("Manage requests", () => go("reviews/invite/" + group));
    else if (action === "reply" && !parts.length)
      actions = primary("View replies", () => go("reviews/replies"));
    else if (circle)
      actions = primary("Open group", () => go("reviews/group/" + group));
    else actions = primary("View groups", () => go("reviews/groups"));
  } else if (row && goal && slot) {
    const ok = row.status === "accepted" || row.status === "approved",
      rejected = row.status === "rejected";
    const proof = "text" in row;
    Symbol = ok ? Check : rejected ? X : Hourglass;
    tone = ok ? "success" : rejected ? "decline" : "";
    heading = ok
      ? proof
        ? "Proof approved!"
        : row.kind === "extension"
          ? "Extension approved!"
          : "Excuse approved!"
      : rejected
        ? proof
          ? "Proof declined"
          : "Request declined"
        : "Review update";
    const GoalIcon = icons[goalIcon(goal.title)];
    const weekly = goal.frequency === "Flexible weekly";
    const batch = weekly
      ? s.occurrences.filter(
          (o) => o.goalId === goal.id && o.opensAt === slot.opensAt,
        )
      : [slot];
    const done = batch.filter((o) => o.status === "completed").length;
    const left = batch.filter((o) => o.status === "active").length;
    const thisWeek = weekStart(localDate(slot.opensAt, z)) === weekStart(today);
    const release =
      ok &&
      row.kind !== "extension" &&
      s.ledger.find((t) => t.occurrenceId === slot.id && t.kind === "release");
    const run = streaks(s).personal.current;
    const comment =
      row.feedback &&
      ![
        "Evidence accepted.",
        "Friend approved this request.",
        "Evidence rejected. Resubmit before the deadline.",
        "Friend declined; the original deadline applies.",
      ].includes(row.feedback)
        ? row.feedback
        : "";
    body = (
      <>
        <div className="alert-goal">
          <div>
            <GoalIcon />
            <b dir="auto">{goal.title}</b>
            {weekly && (
              <span>
                {done} of {goal.weeklyTarget}
              </span>
            )}
          </div>
          {weekly && (
            <>
              <div className="alert-bars">
                {Array.from({ length: goal.weeklyTarget }, (_, i) => (
                  <i key={i} className={i < done ? "filled" : ""} />
                ))}
              </div>
              <small>
                {left
                  ? left + " session" + (left === 1 ? "" : "s") + " left"
                  : done === goal.weeklyTarget
                    ? "Target reached"
                    : "No sessions left"}{" "}
                {thisWeek
                  ? "this week"
                  : "· Week of " + dayLabel(slot.opensAt, z)}
              </small>
            </>
          )}
        </div>
        {ok && proof && !slot.stakeCents && (
          <p className="ct-streak">
            <Flame /> {run}-day show-up streak
          </p>
        )}
        {release && (
          <div className="alert-stats">
            <div>
              <ShieldCheck />
              <strong>{stakeMoney(release.amountCents / 100)}</strong>
              {proof ? "Protected" : "Released"}
            </div>
            <div>
              <Flame />
              <strong>
                {run} {run === 1 ? "day" : "days"}
              </strong>
              Show-up streak
            </div>
          </div>
        )}
        {row.kind === "extension" && ok && row.newDueAt && (
          <p>
            Extended deadline · {when(row.newDueAt)}{" "}
            {row.newDueAt > s.lastNow && slot.status === "active"
              ? " · " +
                Math.ceil((row.newDueAt - s.lastNow) / 60000) +
                " min left"
              : ""}
          </p>
        )}
        {rejected && (
          <p>
            {available
              ? "Due " + when(slot.dueAt)
              : "Current status · " + slot.status}
          </p>
        )}
        {proof && row.photo && (
          <div className={expanded ? "sheet-full" : "sheet-thumb"}>
            <EvidencePhoto photo={row.photo} />
            {!row.photo.expired && (
              <button
                aria-label={expanded ? "Shrink photo" : "Expand photo"}
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
              />
            )}
          </div>
        )}
        {proof && row.text && <p dir="auto">{row.text}</p>}
        {comment && (
          <div className="review-note">
            <span>{row.reviewer?.[0]}</span>
            <div>
              <b>{row.reviewer?.split(" ")[0]}</b>
              <div dir="auto">{comment}</div>
            </div>
          </div>
        )}
        <small>
          Submitted {when(row.submittedAt)}
          {row.reviewedAt &&
            " · " +
              (ok ? "Approved" : rejected ? "Declined" : "Updated") +
              " " +
              when(row.reviewedAt)}
        </small>
      </>
    );
    actions = (
      <>
        {rejected && available
          ? primary(
              proof
                ? "Resubmit proof"
                : goal.verification === "Self"
                  ? "Confirm completion"
                  : goal.evidence === "Written evidence"
                    ? "Write proof"
                    : "Add photo",
              () => submit(slot),
            )
          : primary(ok && proof ? "Awesome!" : "Done", close)}
        {history}
      </>
    );
  } else if (review) {
    heading = review.title;
    body = (
      <>
        <p>{review.proof}</p>
        {review.photo && (
          <EvidencePhoto photo={review.photo} ownerId={review.ownerId} />
        )}
        <p dir="auto">{review.text}</p>
        <small>
          Submitted {when(review.submittedAt)} · Due {when(review.deadline)}
        </small>
        {review.newDueAt && <p>Requested deadline · {when(review.newDueAt)}</p>}
        {review.status === "pending" ? (
          <ReviewActions key={review.id} item={review} done={setReceipt} />
        ) : (
          <p role="status">{receipt || "Review status · " + review.status}</p>
        )}
      </>
    );
    if (review.status !== "pending") actions = primary("Done", close);
  } else if (kind.startsWith("plan-")) {
    heading = message;
    const pick = focus(s);
    const list = suggestions(s).filter((item) => item.days > 1);
    const due = s.occurrences.filter(
      (o) =>
        o.status === "active" &&
        localDate(o.dueAt, z) === today &&
        o.dueAt > s.lastNow,
    );
    body = (
      <>
        {pick && (
          <div className="alert-goal">
            <b>Up next · {pick.task.title}</b>
            <p>{pick.reason}</p>
            {!pick.planOnly && (
              <Button
                disabled={busy}
                onClick={() => submit(pick.task.occurrence!)}
              >
                {pick.task.verification === "Self"
                  ? "Check in"
                  : pick.task.goal.evidence === "Written evidence"
                    ? "Write proof"
                    : "Add photo"}
              </Button>
            )}
          </div>
        )}
        {due.length > 0 && <p>{due.length} due today</p>}
        <p>
          {list.length
            ? "Today’s flexible goals · Change plans without penalty."
            : "No flexible goals left to plan today."}
        </p>
        {list.map(({ task, choice, hint }) => (
          <div key={task.id} className="alert-goal">
            <b>{task.title}</b>
            <p>
              {choice === "plan"
                ? "Planned for today"
                : choice === "skip"
                  ? "Skipped today"
                  : hint}
            </p>
            <Button
              disabled={busy}
              onClick={() => plan(task.id, choice ? "clear" : "plan")}
            >
              {choice ? "Undo" : "Plan for today"}
            </Button>
            {!choice && (
              <Button disabled={busy} onClick={() => plan(task.id, "skip")}>
                Not today
              </Button>
            )}
          </div>
        ))}
      </>
    );
    actions = primary("View Today", () => go("today"));
  } else if (
    kind === "ending" &&
    !friend &&
    data.social?.groups.some((g) =>
      g.members.some((m) => m.id === alertKey.split(":")[1]),
    )
  ) {
    heading = "Goal ended";
    actions = primary("View profile", () =>
      go("reviews/member/" + alertKey.split(":")[1]),
    );
  } else if (friend) {
    heading = ended?.title ?? friend.name;
    body = ended ? (
      <>
        <p>
          {ended.done} completed · {ended.missed} missed
        </p>
        <p>
          {[...(ended.ending?.reasons ?? []), ended.ending?.note]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </>
    ) : (
      <p>
        {friend.goals.length} goals · {friend.streak?.current ?? 0} show-up days
      </p>
    );
    actions = primary("View profile", () => go("reviews/" + friend.id));
  } else if (slot && goal) {
    heading = goal.title;
    body = (
      <p>
        {slot.status === "active"
          ? "Due " + when(slot.dueAt)
          : "Status · " + slot.status}{" "}
        {slot.stakeCents > 0 &&
          "· " + stakeMoney(slot.stakeCents / 100) + " stake"}
      </p>
    );
    actions = (
      <>
        {available
          ? primary(
              goal.verification === "Self"
                ? "Confirm completion"
                : goal.evidence === "Written evidence"
                  ? "Write proof"
                  : "Add photo",
              () => submit(slot),
            )
          : primary("Done", close)}
        {history}
      </>
    );
  }
  return (
    <Drawer
      anchor="bottom"
      open
      onClose={close}
      className="notification-sheet"
      slotProps={{
        paper: { "aria-labelledby": "alert-heading", role: "dialog" },
      }}
    >
      <div className="sheet-inner">
        <button className="sheet-handle" aria-label="Close" onClick={close}>
          <i />
        </button>
        <div className={"sheet-icon " + tone}>
          <Symbol size={36} strokeWidth={2.6} />
        </div>
        <h2 id="alert-heading">{heading}</h2>
        {message !== heading && (
          <p className="sheet-sub">
            {slot && !row
              ? "Deadline reminder"
              : review && review.status !== "pending"
                ? review.ownerName + " · Review history"
                : message}
          </p>
        )}
        {body}
        <div className="sheet-actions">{actions}</div>
      </div>
    </Drawer>
  );
}
