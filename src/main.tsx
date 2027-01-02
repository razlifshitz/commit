import {SocialProfile} from "./Social"
import {ShareFields} from './Activity'
import type {Share} from '../supabase/functions/_shared/social'
import { NotificationCenter, NotificationSheet } from "./NotificationCenter";
import { completionTime } from "./engine";
import {
  setPlanning,
  suggestions,
  type PlanCommand,
} from "../supabase/functions/_shared/planning";
import { Switch, FormControlLabel } from "@mui/material";
import { Finish } from "./GoalControls";
import { Ellipsis } from "lucide-react";
import {
  signGoal,
  manage,
  options,
  type Ink,
  type Manage,
} from "../supabase/functions/_shared/lifecycle";
import { Beta, SignOut, Partner, PartnerReviews, Notifications } from "./Beta";
import { command, useAccount, isBeta } from "./cloud";
import { money, stakeMoney } from "./currency";
import { Insights, StreakCard } from "./Insights";
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ThemeProvider,
  CssBaseline,
  Button,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  MenuItem,
  Chip,
} from "@mui/material";
import {
  House,
  Target,
  Plus,
  ChartNoAxesCombined,
  UserRound,
  Wallet,
  ChevronRight,
  Check,
  ShieldCheck,
  Clock3,
  X,
  Info,
  Bell,
  Camera, FileText,
} from "lucide-react";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import { WalletScreen } from "./WalletScreen";
import { DesignLibrary } from "./DesignLibrary";
import { CreationPreview } from "./CreationPreview";
import {
  VerificationFlow,
  type VerificationFlowSelection,
} from "./VerificationFlow";
import { ReviewCenter, reviewRoles } from "./ReviewCenter";
import { EngineTools } from "./EngineTools";
import { useEngine } from "./useEngine";
import {
  cancellationStake,
  changeGoal,
  releaseOccurrence,
  clockNow,
  getWallet,
  hasWallet,
  goalViews,
  localDate,
  weekStart,
  type GoalInput,
  type GoalView,
} from "./engine";
import { theme } from "./theme";
import type { Commitment } from "./data";
import "./styles.css";
import "./commitment.css";
import "./refinements.css";
import {Challenge,Cheers,NextStep} from "./Momentum";
import {CommitmentToday} from "./CommitmentToday";
const nav = [
  { id: "today", label: "Today", icon: House },
  { id: "goals", label: "Goals", icon: Target },
  { id: "create", label: "Create", icon: Plus },
  { id: "insights", label: "Insights", icon: ChartNoAxesCombined },
  { id: "profile", label: "Profile", icon: UserRound },
];
import { icons } from "./goalIcons";
function DemoApp() {
  const store = useEngine();
  return <App store={store} />;
}
function App({ store }: { store: ReturnType<typeof useEngine> }) {
  const { state, error, ready, transact } = store;
  const connection = useAccount(),
    account = connection?.data;

  const drafts=React.useRef(new Map<string,Record<string,unknown>>())
  const [page, setPage] = useState(location.hash.slice(1) || "today"),
    [selectedId, setSelectedId] = useState<string | null>(null),
    [flow, setFlow] = useState<VerificationFlowSelection | null>(null),
    [notice, setNotice] = useState(""),
    [filter, setFilter] = useState("All"),
    [role, setRole] = useState("Owner");
  const [request, setRequest] = useState<Manage | null>(null),
    [menu, setMenu] = useState(false);
  const [sharing,setSharing]=useState<Share>()
  const [action, setAction] = useState<{
      id: string;
      expectedStake?: number;
      type: "pause" | "resume" | "complete";
    } | null>(null),
    [acting, setActing] = useState(false);
  React.useEffect(()=>setSharing(undefined),[action?.id])
  React.useEffect(() => {
    const update = () => {
      setPage(location.hash.slice(1) || "today");
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  const go = (id: string) => {
    location.hash = id;
    setPage(id);
    window.scrollTo(0, 0);
  };
  const decision = /^decision\/([a-f0-9-]{36})$/i.exec(page)?.[1];
  const [inboxKey,setInboxKey] = React.useState("");
  const routedKey=decision?"decision:"+decision:/^alert\/([a-zA-Z0-9:_-]{1,250})$/.exec(page)?.[1];
  const alertKey=routedKey||(page==="notifications"?inboxKey:"");
  const unread=account?.alerts?.some(a=>!a.read_at);
  const needsRead=!!account?.alerts?.some(a=>a.key===alertKey&&!a.read_at);
  React.useEffect(()=>{
    if(alertKey&&needsRead) void connection?.markRead([alertKey]);
  },[alertKey,needsRead]);
  React.useEffect(()=>{if(page!=="notifications")setInboxKey("")},[page]);
  const closeAlert=()=>{
    setInboxKey("");
    if(routedKey){
      history.replaceState(history.state,"","#today");
      setPage("today");
    }
  };
  const allGoals = goalViews(state),
    goals = allGoals.filter((t) => !t.goal.archived),
    listed = allGoals.filter((t) =>
      filter === "Archived"
        ? t.goal.archived
        : !t.goal.archived &&
          (filter === "All" || t.status === filter.toLowerCase()),
    ),
    edit = allGoals.find((t) => page === "edit/" + t.id)?.goal,
    wallet = getWallet(state),
    showWallet = hasWallet(state),
    showProgress = !goals.some(t=>t.stake>0&&(t.pendingCount>0||t.goal.state==="active"&&!t.goal.ending&&(t.dueAt!==null||(t.occurrence?.resolvedAt && localDate(t.occurrence.resolvedAt,state.timezone)===localDate(state.lastNow,state.timezone))))),

    selected = allGoals.find((g) => g.id === selectedId);
  const controls = selected && options(state, selected.goal);
  const ask = (type: Manage["type"]) =>
    selected &&
    setRequest({
      type,
      id: selected.id,
      expectedStake: cancellationStake(state, selected.id),
    });
  const credited = completionTime(state);
  const today = localDate(state.lastNow, state.timezone),
    todayRows = state.occurrences.filter(
      (o) => localDate(o.status === "completed" ? credited(o) : o.dueAt, state.timezone) === today,
    ),
    completed = todayRows.filter((o) => o.status === "completed").length,
    remaining = todayRows.filter((o) => o.status === "active").length,
    missed = todayRows.filter((o) => o.status === "missed").length,
    total = todayRows.filter((o) => o.status !== "unfunded").length;
  const pendingProofs = new Set(
    state.evidence
      .filter((e) => e.status === "pending")
      .map((e) => e.occurrenceId),
  );
  const pendingToday = todayRows.filter(
    (o) =>
      o.status === "active" &&
      (pendingProofs.has(o.id) || o.dueAt <= state.lastNow),
  ).length;
  const unfundedToday = todayRows.filter(
    (o) =>
      o.status === "unfunded" &&
      o.dueAt > state.lastNow &&
      state.goals.some((g) => g.id === o.goalId && g.state === "active"),
  ).length;
  const skippedToday = todayRows.filter((o) => o.status === "excused").length;
  const resolvedToday = (g: GoalView) =>
    g.occurrence?.resolvedAt !== undefined &&
    localDate(credited(g.occurrence), state.timezone) === today;
  const excused = goals.filter(
    (g) => g.status === "excused" && resolvedToday(g),
  );
  const pendingReviews = account
    ? account.inbox.filter((i) => i.status === "pending").length
    : state.evidence.filter((e) => e.status === "pending").length +
      state.requests.filter((r) => r.status === "pending").length;
  const prompts = suggestions(state, goals);
  const flexible = prompts.filter((item) => item.days > 1);
  const planned = flexible.filter((item) => item.choice === "plan");
  const suggested = flexible.filter((item) => !item.choice);
  const skipped = flexible.filter((item) => item.choice === "skip");
  const active = goals.filter((g) => g.status === "active");
  const done = goals.filter(
    (g) => g.status === "completed" && resolvedToday(g),
  );
  const partial = goals
    .filter((g) => !done.includes(g))
    .flatMap((task) => {
      const count = state.occurrences.filter(
        (row) =>
          row.goalId === task.id &&
          row.status === "completed" &&
          row.resolvedAt !== undefined &&
          localDate(credited(row), state.timezone) === today,
      ).length;
      return count ? [{ task, count }] : [];
    });
  const upcoming = goals
    .filter(
      (g) =>
        g.status === "upcoming" &&
        !flexible.some((item) => item.task.id === g.id),
    )
    .sort((a, b) => (a.dueAt || Infinity) - (b.dueAt || Infinity));
  const updatePlanning = (payload: PlanCommand) =>
    transact(command(payload, (s) => setPlanning(s, payload, clockNow(s))));
  const plan = (task: GoalView, choice: "plan" | "skip" | "clear") =>
    void updatePlanning({
      type: "plan",
      id: task.id,
      occurrence: task.occurrence!.id,
      date: today,
      choice,
    });
  const disabled = !ready || !!connection?.busy;
  const create = async (draft: GoalInput, ink: Ink, reviewerIds?: string[],reviewGroup?:string,sharedGroups?:string[]) => {
    const id = crypto.randomUUID();
    const ok = await transact(
      command(
        { type: "create", id, draft, ink, reviewerIds,reviewGroup,sharedGroups, editId: edit?.id },
        (s) => signGoal(s, draft, clockNow(s), id, ink, edit?.id),
      ),
    );
    if (ok) {
      drafts.current.delete(page);
      setFilter("All");
      go("goals");
      setNotice(
        draft.stake?"Commitment saved. Stakes are reserved as each scheduled task opens.":"Commitment signed. Your progress starts here.",
      );
    }
    return ok;
  };
  const apply = async () => {
    if (!action || acting) return;
    setActing(true);
    const ok = await transact(
      command({...action,share:sharing}, (s) =>
        action.type === "complete"
          ? releaseOccurrence(s, action.id, clockNow(s), "self")
          : changeGoal(
              s,
              action.id,
              action.type,
              clockNow(s),
              action.expectedStake,
            ),
      ),
    );
    setActing(false);
    if (ok) {
      setAction(null);
      setSelectedId(null);
    }
  };
  function TaskCard({ task }: { task: GoalView }) {
    const Icon = icons[task.icon];
    const suggestion =
      page === "today"
        ? prompts.find((item) => item.task.id === task.id)
        : undefined;
    const waiting =
      state.evidence.filter(
        (e) => e.goalId === task.id && e.status === "pending",
      ).length +
      state.requests.filter(
        (r) => r.goalId === task.id && r.status === "pending",
      ).length;
    const locked =
      task.occurrence &&
      (task.occurrence.dueAt <= state.lastNow ||
        task.engineStatus === "Pending verification");
    const lastEvidence = state.evidence
      .filter((e) => e.occurrenceId === task.occurrence?.id)
      .at(-1);
    const week = state.occurrences.filter(
      (o) =>
        o.goalId === task.id &&
        weekStart(localDate(o.opensAt, state.timezone)) === weekStart(today),
    );
    const finished = week.filter((o) => o.status === "completed").length;
    const target =
      task.frequency === "Flexible weekly"
        ? task.goal.weeklyTarget
        : task.frequency === "Specific days"
          ? task.goal.days.length
          : task.frequency === "Daily"
            ? 7
            : 1;
    return (
      <article
        className={
          "commitment-card " + (task.status === "completed" ? "done" : "")
        }
      >
        <div className="task-heading">
          <button
            className="task"
            onClick={() => {
              setMenu(false);
              setSelectedId(task.id);
            }}
            aria-label={"View details: " + task.title}
          >
            <span className="task-icon">
              {task.status === "completed" ? (
                <Check size={24} />
              ) : (
                <Icon size={26} />
              )}
            </span>
            <span className="task-copy">
              <strong>{task.title}</strong>
              <span
                className={"due " + (task.status === "active" ? "urgent" : "")}
              >
                {task.status === "completed" ? (
                  <Check size={14} />
                ) : (
                  <Clock3 size={14} />
                )}{" "}
                {task.due}
              </span>
            </span>
            {task.stake>0&&<span className="stake">
              <strong>{stakeMoney(task.stake)}</strong>
              <small>
                {task.status === "completed" ? "saved" : "per occurrence"}
              </small>
            </span>}
          </button>
          <IconButton
            aria-label={"Manage " + task.title}
            onClick={() => {
              setMenu(true);
              setSelectedId(task.id);
            }}
          >
            <Ellipsis />
          </IconButton>
        </div>
        {task.frequency !== "One-time" && (
          <div className="weekly-progress">
            <div
              className="segments"
              role="img"
              aria-label={`${finished} of ${target} completed this week`}
            >
              {Array.from({ length: target }, (_, i) => (
                <span key={i} className={i < finished ? "filled" : ""} />
              ))}
            </div>
            <p>
              {finished}/{target} completed this week
              {!suggestion && task.pendingCount > 1 && (
                <small> {task.pendingCount} open occurrences</small>
              )}
            </p>
          </div>
        )}
        {suggestion && (
          <div className="plan-strip">
            <div className="plan-pace">
              <strong className={"pace-" + suggestion.urgency}>
                {suggestion.hint}
              </strong>
              <span>
                {suggestion.left} {suggestion.left === 1 ? "session" : "sessions"} left · Due{" "}
                {suggestion.days === 1 ? "today" : new Date(suggestion.task.occurrence!.dueAt).toLocaleDateString("en-US",{weekday:"long",timeZone:state.timezone})}
              </span>
            </div>
            {suggestion.days > 1 &&
              (suggestion.choice === "plan" ? (
                <Button disabled={disabled} onClick={() => plan(task, "clear")}>
                  Remove from today’s plan
                </Button>
              ) : (
                <div className="plan-actions">
                  <Button
                    disabled={disabled}
                    variant="contained"
                    startIcon={<Plus size={16} />}
                    onClick={() => plan(task, "plan")}
                  >
                    Plan for today
                  </Button>
                  <Button
                    disabled={disabled}
                    onClick={() => plan(task, "skip")}
                  >
                    Not today
                  </Button>
                </div>
              ))}
          </div>
        )}
        <div className="card-rules">
          <span>{task.verification} verification</span>
          <span>{task.strictness}</span>
          <span>
            {task.engineStatus.charAt(0).toUpperCase() +
              task.engineStatus.slice(1)}
          </span>
        </div>
        {lastEvidence &&
          ["rejected", "inconclusive"].includes(lastEvidence.status) &&
          task.occurrence?.status === "active" && (
            <div className="demo-banner">
              <Info size={18} />
              <span>
                {lastEvidence.status}: {lastEvidence.feedback} Submit new
                evidence before the deadline.
              </span>
            </div>
          )}
        {task.engineStatus === "Unfunded" && (
          <p className="form-error">
            Top up your wallet before this deadline to fund the task. Unfunded
            tasks carry no penalty.
          </p>
        )}
        {waiting > 0 && (
          <Button
            className="review-link"
            onClick={() => setFlow({kind:"history",goalId:task.id})}
          >
            {waiting} awaiting review · View submission status
          </Button>
        )}
        {task.occurrence?.status === "active" && !locked && (
          <div className="card-actions">
            <Button
              fullWidth
              variant="outlined"
              startIcon={
                task.verification === "Self" ? (
                  <Check size={18} />
                ) : (
                  task.goal.evidence==="Written evidence" ? <FileText size={18}/> : <Camera size={18} />
                )
              }
              onClick={() =>
                task.verification === "Self" && task.occurrence
                  ? setAction({ id: task.occurrence.id, type: "complete" })
                  : setFlow({
                      kind: "proof",
                      goalId: task.id,
                      occurrenceId: task.occurrence?.id,
                    })
              }
            >
              {task.verification === "Self"
                ? "Confirm completion"
                : task.goal.evidence==="Written evidence" ? "Write proof" : "Add photo"}
            </Button>
            {task.strictness !== "Strict" &&
              task.engineStatus !== "Pending exception" && (
                <button
                  className="exception-link"
                  onClick={() =>
                    setFlow({
                      kind: "exception",
                      goalId: task.id,
                      occurrenceId: task.occurrence?.id,
                    })
                  }
                >
                  Request an exception
                </button>
              )}
          </div>
        )}
        <Button
          size="small"
          onClick={() => setFlow({ kind: "history", goalId: task.id })}
        >
          Evidence & review history
        </Button>
      </article>
    );
  }
  const startTask=(g:GoalView)=>{const occurrenceId=g.occurrence!.id;if(g.verification==="Self")setAction({id:occurrenceId,type:"complete"});else setFlow({kind:"proof",goalId:g.id,occurrenceId})}
  const intro = (eyebrow: string, title: string, sub: string) => (
    <div className="intro">
      <p className="eyebrow">{eyebrow}</p>
      <h1>
        {title}
        <span>.</span>
      </h1>
      <p>{sub}</p>
    </div>
  );
  const dateLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: state.timezone,
    weekday: "long",
    month: "long",
    day: "numeric",
  })
    .format(state.lastNow)
    .toUpperCase();
  const summary = (
    <div className="today-summary">
      <div>
        <span>AT RISK TODAY</span>
        <strong>{money(wallet.atRisk)}</strong>
      </div>
      <div>
        <b>
          {total
            ? completed + " of " + total + " completed"
            : planned.length
              ? planned.length + " planned today"
              : suggested.length
                ? suggested.length +
                  " flexible goal" +
                  (suggested.length === 1 ? "" : "s")
                : "Nothing due today"}
        </b>
        <span>
          {total
            ? remaining - pendingToday + " left today"
            : planned.length || suggested.length
              ? "No deadlines today"
              : "No open tasks"}
          {total > 0 &&
            planned.length > 0 &&
            " · " + planned.length + " planned"}
          {pendingToday ? ` · ${pendingToday} in review` : ""}
          {skippedToday ? ` · ${skippedToday} excused` : ""}
          {missed ? ` · ${missed} missed` : ""}
        </span>
        {total > 0 && (
          <div
            className="mini-progress"
            aria-label={`${total ? Math.round((completed / total) * 100) : 0} percent complete`}
          >
            <span
              style={{ width: `${total ? (completed / total) * 100 : 0}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
  return (
    <>
      <div className={"app"+(showProgress&&(page==="today"||routedKey)?" progress-home":"")+(page==="notifications"?" showing-alerts":"")}>
        <div className="main-wrap">
          <header>
            <a href="#today" className="brand">
              commit.
            </a>
            <div className="header-actions">
              {showWallet&&<button
                className="wallet-pill"
                onClick={() => go("wallet")}
                aria-label={`Open wallet, ${money(wallet.available)} available`}
              >
                <Wallet size={18} />
                <b>{money(wallet.available)}</b>
                <span>available</span>
              </button>}
              <Button
                className="review-header"
                onClick={() => go(account&&pendingReviews?"reviews/pending":"reviews")}
                aria-label={`Friends and review center, ${pendingReviews} pending`}
              >
                {account?"Friends":"Reviews"}
                {!!pendingReviews&&<small>{pendingReviews} {pendingReviews===1?"review":"reviews"}</small>}
              </Button>
              <IconButton
                className={account?"notification-bell":""}
                aria-label={account?(unread?"Notifications, unread":"Notifications"):"Deadline reminders"}
                onClick={() =>
                  account
                    ? go("notifications")
                    : setNotice(
                        "Deadlines are checked every 15 seconds while open and when you return. Push notifications are not enabled.",
                      )
                }
              >
                <Bell size={22} />{unread&&<i/>}
              </IconButton>
              <button
                className="avatar"
                onClick={() => go("profile")}
                aria-label="Open profile"
              >
                {account?.state.avatar ? <img className="commit-photo" alt="" src={account.state.avatar}/> : account?.name[0] || "R"}
              </button>
            </div>
          </header>
          <main id="main-content" key={page}>
            <div className="engine-status">
              <span>{account ? "Friends beta" : "Local demo"}</span>
              <span>
                {new Intl.DateTimeFormat("en-US", {
                  timeZone: state.timezone,
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                }).format(state.lastNow)}{" "}
                · {state.timezone}
              </span>
            </div>
            {error && (
              <div className="form-error engine-error" role="alert">
                {error} {account ? "Check the latest status before trying again." : "Existing saved data is retained."}
              </div>
            )}
            {!ready && !account && (
              <Demo text="Waiting for safe local storage access. Creation and goal changes are unavailable until storage is ready." />
            )}
            {page==="notifications"&&account?<NotificationCenter back={()=>go("today")} open={setInboxKey}/>:(page === "today" || routedKey)&&showProgress ? (
              <>
              <CommitmentToday state={state} goals={goals} dateLabel={dateLabel} disabled={disabled}
               go={go} pendingReviews={pendingReviews} plan={plan}
               details={id=>{setMenu(false);setSelectedId(id)}}
               complete={startTask}/>
              {account&&<Notifications compact/>}
              </>
            ) : page === "today" || routedKey ? (
              <>
                {intro(
                  dateLabel,
                  "Show up for yourself",
                  "Your promises. Your money. Your progress.",
                )}

                <div className="dashboard-grid">
                  <div className="dashboard-primary">
                    <Cheers/>
                    <NextStep state={state} disabled={disabled} complete={startTask} plan={g=>plan(g,"plan")}/>
                    <section className="risk-card">
                      <p className="eyebrow">TOTAL MONEY ON THE LINE</p>
                      <div className="risk-amount">
                        {money(wallet.reserved)}
                      </div>
                      <div className="financial-history">
                        <div>
                          <span>Money protected</span>
                          <b>{money(state.protectedCents / 100)}</b>
                        </div>
                        <div>
                          <span>Money forfeited</span>
                          <b>{money(state.forfeitedCents / 100)}</b>
                        </div>
                      </div>
                      <small>
                        Virtual ILS{!account && " · Includes demo history"}
                      </small>
                    </section>
                    {summary}
                    {account && <Notifications compact />}


                    {account && !account.partner && (
                      <div className="demo-banner">
                        <Info size={18} />
                        <span>
                          Invite a friend to unlock partner reviews, excuses and
                          extensions.{" "}
                          <Button onClick={() => go("profile")}>
                            Invite a friend
                          </Button>
                        </span>
                      </div>
                    )}
                    {unfundedToday > 0 && (
                      <div className="demo-banner">
                        <Info size={18} />
                        <span>
                          {unfundedToday} unfunded today. Add virtual funds
                          before the deadline to participate.{" "}
                          <Button onClick={() => go("wallet")}>
                            Open wallet
                          </Button>
                        </span>
                      </div>
                    )}
                    {active.length > 0 && (
                      <>
                        <div className="section-heading">
                          <h2>
                            Due today{" "}
                            <span>{remaining - pendingToday} remaining</span>
                          </h2>
                          <Button
                            onClick={() => go("create")}
                            startIcon={<Plus size={16} />}
                          >
                            New goal
                          </Button>
                        </div>
                        <div className="task-list">
                          {active.map((task) => (
                            <TaskCard key={task.id} task={task} />
                          ))}
                        </div>
                      </>
                    )}
                    {planned.length > 0 && (
                      <>
                        <div className="section-heading">
                          <h2>
                            Planned for today <span>{planned.length}</span>
                          </h2>
                        </div>
                        <p className="planning-note">
                          Change your plans anytime. Only the original deadline
                          counts.
                        </p>
                        <div className="task-list">
                          {planned.map(({ task }) => (
                            <TaskCard key={task.id} task={task} />
                          ))}
                        </div>
                      </>
                    )}
                    {suggested.length > 0 && (
                      <>
                        <div className="section-heading">
                          <h2>
                            Flexible this week <span>{suggested.length}</span>
                          </h2>
                        </div>
                        <p className="planning-note">
                          Want to do one today? Planning is optional and adds no
                          penalty.
                        </p>
                        <div className="task-list">
                          {suggested.map(({ task }) => (
                            <TaskCard key={task.id} task={task} />
                          ))}
                        </div>
                      </>
                    )}
                    {skipped.length > 0 && (
                      <details className="plan-skipped">
                        <summary>Not today ({skipped.length})</summary>
                        {skipped.map(({ task }) => (
                          <div key={task.id}>
                            <span>{task.title}</span>
                            <Button
                              disabled={disabled}
                              onClick={() => plan(task, "clear")}
                            >
                              Show again
                            </Button>
                          </div>
                        ))}
                      </details>
                    )}
                    {(done.length > 0 || partial.length > 0) && (
                      <>
                        <div className="section-heading">
                          <h2>Completed today</h2>
                        </div>
                        <div className="task-list">
                          {partial.map(({ task, count }) => (
                            <button
                              className="plan-done"
                              key={task.id}
                              onClick={() =>
                                setFlow({ kind: "history", goalId: task.id })
                              }
                            >
                              <Check size={18} />
                              <strong>{task.title}</strong>
                              <span>{count} completed</span>
                            </button>
                          ))}
                          {done.map((task) => (
                            <TaskCard key={task.id} task={task} />
                          ))}
                        </div>
                      </>
                    )}
                    {!(
                      active.length ||
                      flexible.length ||
                      done.length ||
                      partial.length ||
                      excused.length ||
                      upcoming.length
                    ) && (
                      <div className="panel">
                        <h2>No open deadlines today.</h2>
                        <Button
                          onClick={() => go(missed ? "insights" : "create")}
                        >
                          {missed ? "View insights" : "Create a goal"}
                        </Button>
                      </div>
                    )}
                    {excused.length > 0 && (
                      <>
                        <div className="completed-heading">
                          EXCUSED · NOT COMPLETED
                        </div>
                        <div className="task-list">
                          {excused.map((t) => (
                            <TaskCard key={t.id} task={t} />
                          ))}
                        </div>
                      </>
                    )}
                    {upcoming.length > 0 && (
                      <>
                        <div className="section-heading upcoming-heading">
                          <h2>Upcoming</h2>
                          <button
                            className="text-link"
                            onClick={() => go("goals")}
                          >
                            View all <ChevronRight size={15} />
                          </button>
                        </div>
                        <div className="task-list">
                          {upcoming.map((task) => (
                            <TaskCard key={task.id} task={task} />
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                  <aside className="right-column">
                    <section className="panel wallet-card">
                      <div className="panel-heading">
                        <span className="eyebrow">YOUR WALLET</span>
                        <Wallet size={19} />
                      </div>
                      <p className="balance">{money(wallet.available)}</p>
                      <p className="muted">Available to back yourself</p>
                      <div className="wallet-divider" />
                      <div className="stat-line">
                        <span>Reserved in commitments</span>
                        <b>{money(wallet.reserved)}</b>
                      </div>
                      <div className="wallet-bar">
                        <span
                          style={{
                            width: `${wallet.total ? (wallet.available / wallet.total) * 100 : 0}%`,
                          }}
                        />
                      </div>
                      <div className="stat-line small">
                        <span>Virtual balance</span>
                        <span>{money(wallet.total)}</span>
                      </div>
                      <Button
                        fullWidth
                        variant="outlined"
                        onClick={() => go("wallet")}
                      >
                        View wallet
                      </Button>
                    </section>
                    <StreakCard state={state} go={go} />
                    <Challenge state={state}/>
                  </aside>
                </div>
                {!account && <EngineTools state={state} transact={transact} />}
              </>
            ) : page === "goals" ? (
              <>
                {intro(
                  "YOUR PROMISES",
                  "Goals",
                  "Manage your goals and deadlines.",
                )}
                <div className="toolbar">
                  <div className="goal-filters">
                    {["All","Active","Completed"].map(f=>(
                      <Button key={f} aria-pressed={filter===f} variant={filter===f?"contained":"text"} onClick={()=>setFilter(f)}>{f}</Button>
                    ))}
                    <select aria-label="More goal filters" value={["All","Active","Completed"].includes(filter)?"":filter} onChange={e=>setFilter(e.target.value)}>
                      <option value="" disabled>More</option>
                      {["Upcoming","Inactive","Excused","Archived"].map(f=><option key={f}>{f}</option>)}
                    </select>
                  </div>
                </div>
                <div className="task-list">
                  {listed.map((t) => (
                    <TaskCard key={t.id} task={t} />
                  ))}
                </div>
                {!listed.length && (
                  <p className="muted">
                    No {filter === "All" ? "" : filter.toLowerCase()} goals yet.{" "}
                    {filter !== "All" && (
                      <Button onClick={() => setFilter("All")}>
                        Show all goals
                      </Button>
                    )}
                  </p>
                )}
                <Demo text={showWallet?"Pausing stops future tasks. Existing deadlines and stakes remain.":"Open a goal to change its schedule, request an exception or view its history."} />
                {!account && <EngineTools state={state} transact={transact} />}
              </>
            ) : page === "create" || edit ? (
              <CreationPreview
                drafts={drafts.current}
                draftKey={page}
                edit={edit}
                key={page}
                now={state.lastNow}
                timezone={state.timezone}
                available={wallet.available}
                enabled={ready}
                saveError={error}
                onCreate={create}
              />
            ) : page === "design" && !account ? (
              <DesignLibrary navigate={go} />
            ) : page === "reviews" || page.startsWith("reviews/") ? (
              account ? (
                <PartnerReviews checkIn={startTask} key={page} initialOwner={page.split("/").slice(1).join("/")} />
              ) : (
                <ReviewCenter
                  state={state}
                  role={role}
                  setRole={setRole}
                  ready={ready}
                  error={error}
                  transact={transact}
                />
              )
            ) : page === "wallet" && showWallet ? (
              <WalletScreen
                state={state}
                ready={ready}
                transact={transact}
                error={error}
                onGoal={(id) => {
                  setMenu(false);
                  setSelectedId(id);
                }}
              />
            ) : page === "insights" ? (
              <>
                <Insights
                  state={state}
                  go={go}
                  onGoal={(id) => {
                    setMenu(false);
                    setSelectedId(id);
                  }}
                />
                {!account && <EngineTools state={state} transact={transact} />}
              </>
            ) : page === "profile" ? (
              account ? (
                <>
                  <div className="account-wrap"><SocialProfile/>
                  <Partner />
                  <Notifications />
                  <section className="panel planning-settings">
                    <h2>Planning reminders</h2>
                    <p className="muted">
                      On devices with notifications enabled · {state.timezone}
                    </p>
                    {(["morning", "evening"] as const).map((id) => (
                      <FormControlLabel
                        key={id}
                        labelPlacement="start"
                        label={
                          id === "morning"
                            ? "8 AM · Daily overview"
                            : "6 PM · Unfinished plans"
                        }
                        control={
                          <Switch
                            checked={state.planning?.[id] !== false}
                            disabled={disabled}
                            onChange={(_, enabled) =>
                              void updatePlanning({
                                type: "planningAlert",
                                id,
                                enabled,
                              })
                            }
                          />
                        }
                      />
                    ))}
                  </section>

                  <div className="account-actions">{showWallet&&<Button onClick={() => go("wallet")}>View wallet</Button>}<SignOut/></div></div>
                </>
              ) : (
                <>
                  {intro(
                    "YOUR ACCOUNTABILITY SPACE",
                    "Hey, Raz",
                    "Your goals. Your rules. Your responsibility.",
                  )}
                  <section className="panel profile-panel">
                    <div className="profile-person">
                      <span className="avatar large">R</span>
                      <div>
                        <h2>Raz</h2>
                        <p className="muted">
                          Local demo account · Saved in this browser
                        </p>
                      </div>
                    </div>
                    <div className="stat-line ledger">
                      <span>Currency</span>
                      <b>Virtual ILS</b>
                    </div>
                    <div className="stat-line ledger">
                      <span>Schedule timezone</span>
                      <b>{state.timezone}</b>
                    </div>
                    <TextField
                      select
                      fullWidth
                      label="Simulated role"
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                    >
                      {reviewRoles.map((r) => (
                        <MenuItem key={r} value={r}>
                          {r}
                        </MenuItem>
                      ))}
                    </TextField>
                    <Demo text="Switch roles to review proof or exceptions on this device. Decisions affect your virtual wallet. No invitations are sent." />
                    <Button variant="contained" onClick={() => go("reviews")}>
                      Friends and reviews ({pendingReviews} pending)
                    </Button>
                    <Button variant="outlined" onClick={() => go("wallet")}>
                      Open wallet
                    </Button>
                    <Button onClick={() => go("design")}>
                      Open design library
                    </Button>
                    <Button
                      onClick={() => {
                        const raw = localStorage.getItem("commit.engine.v2");
                        const a = document.createElement("a");
                        a.href = URL.createObjectURL(
                          new Blob([raw || JSON.stringify(state)], {
                            type: "application/json",
                          }),
                        );
                        a.download = "commit-backup.json";
                        a.click();
                        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                      }}
                    >
                      Export data (without photos)
                    </Button>
                  </section>
                  {!account && (
                    <EngineTools state={state} transact={transact} />
                  )}
                </>
              )
            ) : (
              <>
                {intro(
                  "TAKE A BREATH",
                  "Page not found",
                  "Your commitments are right where you left them.",
                )}
                <Button onClick={() => go("today")}>Back to Today</Button>
              </>
            )}
            <footer>
              <span>commit. to yourself.</span>
              <span>
                {showWallet?"VIRTUAL ILS · ":""}{account ? "FRIENDS BETA" : "LOCAL DEMO"}
              </span>
            </footer>
          </main>
        </div>
      </div>
      <nav className="bottom-nav" aria-label="Main navigation">
        {nav.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            aria-label={id === "create" ? "Create commitment" : label}
            aria-current={page === id ? "page" : undefined}
            className={`${page === id ? "active" : ""} ${id === "create" ? "central-create" : ""}`}
            onClick={() => go(id)}
          >
            <Icon size={22} />
            {id !== "create" && <span>{label}</span>}
          </button>
        ))}
      </nav>
      <Dialog
        open={!!selected}
        onClose={() => setSelectedId(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle className="dialog-title">
          {menu ? "Manage goal" : "Commitment details"}
          <IconButton
            aria-label="Close details"
            onClick={() => setSelectedId(null)}
          >
            <X />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          {selected && controls && menu && (
            <div className="goal-controls">
              <h2>{selected.title}</h2>
              {selected.goal.archived ? (
                <Button onClick={() => ask("restore")}>Restore goal</Button>
              ) : (
                <>
                  {controls.recurring && (
                    <>
                      <Button
                        onClick={() => {
                          setSelectedId(null);
                          go("edit/" + selected.id);
                        }}
                      >
                        Edit future schedule
                      </Button>
                      <Button
                        onClick={() =>
                          setAction({
                            id: selected.id,
                            type:
                              selected.goal.state === "paused"
                                ? "resume"
                                : "pause",
                          })
                        }
                      >
                        {selected.goal.state === "paused"
                          ? "Resume goal"
                          : "Pause future occurrences"}
                      </Button>
                      <Button onClick={() => ask("end")}>End goal</Button>
                    </>
                  )}
                  {controls.open && (
                    <Button color="error" onClick={() => ask("quit")}>
                      Quit immediately{selected.stake>0&&" · forfeit "+money(cancellationStake(state, selected.id) / 100)}
                    </Button>
                  )}
                  {controls.canDelete && (
                    <Button color="error" onClick={() => ask("delete")}>
                      Delete goal
                    </Button>
                  )}
                  {controls.canArchive && (
                    <Button onClick={() => ask("archive")}>Archive goal</Button>
                  )}
                </>
              )}
              <Button onClick={() => setMenu(false)}>View details</Button>
            </div>
          )}
          {selected && !menu && (
            <>
              <Chip label={selected.engineStatus} size="small" />
              <h2>{selected.title}</h2>
              <p className="muted">{selected.due}</p>
              {selected.goal.signedAt && (
                <p>
                  Signed {new Date(selected.goal.signedAt).toLocaleString()}
                </p>
              )}
              {selected.goal.ending && (
                <p>
                  Signed off{" "}
                  {new Date(selected.goal.ending.at).toLocaleString()} ·{" "}
                  {selected.goal.ending.reasons.join(", ")}{" "}
                  {selected.goal.ending.note}
                </p>
              )}
              {selected.stake>0?<div className="detail-stake">
                {stakeMoney(selected.stake)}
                <span> virtual stake per occurrence</span>
              </div>:<p>Commitment · No money</p>}
              {[
                ["Schedule", selected.schedule],
                [
                  "Duration",
                  selected.goal.endDate
                    ? `Through ${selected.goal.endDate}`
                    : selected.duration,
                ],
                ["Verification", selected.verification],
                ["Strictness", selected.strictness],
                ["Timezone", selected.goal.timezone],
                ["Friend", selected.goal.friend],
              ].map(([k, v]) => (
                <div className="stat-line ledger" key={k}>
                  <span>{k}</span>
                  <b>{v}</b>
                </div>
              ))}
              <Button
                onClick={() => {
                  setFlow({ kind: "history", goalId: selected.id });
                  setSelectedId(null);
                }}
              >
                Evidence & review history
              </Button>
              <h3>Proof requirements</h3>
              <p className="muted">{selected.proof}</p>
              <Demo
                text={
                  selected.strictness === "Strict"
                    ? "Strict mode has no exceptions. Submit proof or self-verify according to the configured method."
                    : !selected.stake?"A selected friend must approve an excuse or extension.": "Exceptions require the assigned friend. Pending exceptions keep funds reserved for up to 48 hours after the deadline; timely completion evidence stays reserved while awaiting a decision."
                }
              />
              {selected.occurrence?.status === "active" &&
                selected.occurrence.dueAt > state.lastNow &&
                selected.engineStatus !== "Pending verification" &&
                selected.verification === "Self" && (
                  <Button
                    fullWidth
                    variant="contained"
                    disabled={!ready}
                    onClick={() =>
                      setAction({
                        id: selected.occurrence!.id,
                        type: "complete",
                      })
                    }
                  >
                    Confirm self-verified completion
                  </Button>
                )}
              {selected.occurrence?.status === "active" &&
                selected.occurrence.dueAt > state.lastNow &&
                selected.engineStatus !== "Pending verification" &&
                selected.verification !== "Self" && (
                  <Button
                    fullWidth
                    variant="contained"
                    onClick={() => {
                      setFlow({
                        kind: "proof",
                        goalId: selected.id,
                        occurrenceId: selected.occurrence?.id,
                      });
                      setSelectedId(null);
                    }}
                  >
                    {selected.goal.evidence==="Written evidence" ? "Write proof" : "Add photo"}
                  </Button>
                )}
              {selected.occurrence?.status==="active"&&selected.occurrence.dueAt>state.lastNow&&selected.strictness!=="Strict"&&!selected.engineStatus.startsWith("Pending")&&<Button fullWidth onClick={()=>{setFlow({kind:"exception",goalId:selected.id,occurrenceId:selected.occurrence!.id});setSelectedId(null)}}>Request an exception</Button>}
              <Button onClick={() => setMenu(true)}>Manage goal</Button>
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelectedId(null)}>Close</Button>
        </DialogActions>
      </Dialog>
      {request && selected && (
        <Finish
          request={request}
          title={selected.title}
          friend={
            selected.goal.verification === "Friend" ||
            selected.goal.strictness !== "Strict"
              ? selected.goal.friend
              : undefined
          }
          ready={ready}
          error={error}
          close={() => setRequest(null)}
          submit={async (c) => {
            const ok = await transact(
              command(c, (s) => manage(s, c, clockNow(s))),
            );
            if (ok) {
              setSelectedId(null);
              setRequest(null);
            }
            return ok;
          }}
        />
      )}
      <Dialog open={!!action} onClose={() => !acting && setAction(null)}>
        <DialogTitle>
          {action?.type === "complete"
            ? "Confirm this completion?"
            : action?.type === "pause"
              ? "Pause future occurrences?"
              : "Resume this goal?"}
        </DialogTitle>
        <DialogContent>
          <p>
            {action?.type === "complete"
              ? !state.occurrences.find(o=>o.id===action.id)?.stakeCents?"This completion will count toward your progress and streaks.":"Confirm you completed this occurrence. Its stake will be released to available funds; total wallet value will not increase. This completion stays in your saved history."
              : action?.type === "pause"
                ? "No new occurrences will be generated while paused. Existing deadlines still apply."
                : "Scheduling resumes from the current day or week. Paused dates will not be backfilled. Existing occurrences will not be duplicated."}
          </p>
          {action?.type==='complete'&&<ShareFields goal={state.goals.find(g=>g.id===state.occurrences.find(o=>o.id===action.id)?.goalId)} value={sharing} onChange={setSharing}/>}
          {error && <p className="form-error" role="alert">{error}</p>}
        </DialogContent>
        <DialogActions>
          <Button disabled={acting} onClick={() => setAction(null)}>
            Keep goal unchanged
          </Button>
          <Button
            variant="contained"
            disabled={acting || !ready}
            onClick={apply}
          >
            {acting ? "Saving…" : "Confirm"}
          </Button>
        </DialogActions>
      </Dialog>
      {alertKey && account && <NotificationSheet key={alertKey} alertKey={alertKey} close={closeAlert}
        go={dest=>{closeAlert();go(dest)}}
        historyFor={goalId=>{closeAlert();setFlow({kind:"history",goalId})}}
        plan={(id,choice)=>{const task=goals.find(t=>t.id===id);if(task)plan(task,choice)}}
        submit={o=>{closeAlert();if(state.goals.find(g=>g.id===o.goalId)?.verification==="Self")setAction({type:"complete",id:o.id});else setFlow({kind:"proof",goalId:o.goalId,occurrenceId:o.id})}}/>}
      <VerificationFlow
        key={flow?.kind + String(flow?.goalId)}
        flow={flow}
        state={state}
        ready={ready}
        error={error}
        transact={transact}
        onClose={() => setFlow(null)}
        onReviews={() => go("reviews")}
      />
      <Dialog open={!!notice} onClose={() => setNotice("")}>
        <DialogTitle>Commit.</DialogTitle>
        <DialogContent>
          <p>{notice}</p>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setNotice("")}>Got it</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
function Demo({ text }: { text: string }) {
  return (
    <div className="demo-banner">
      <Info size={18} />
      <span>{text}</span>
    </div>
  );
}
if (isBeta && "serviceWorker" in navigator)
  void navigator.serviceWorker.register("/sw.js");
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {isBeta ? (
        <Beta>{(store) => <App store={store} />}</Beta>
      ) : import.meta.env.DEV || import.meta.env.VITE_LOCAL_DEMO === "true" ? (
        <DemoApp />
      ) : (
        <main>
          <h1>Commit is not configured.</h1>
          <p>Connect the beta project before inviting friends.</p>
        </main>
      )}
    </ThemeProvider>
  </React.StrictMode>,
);
