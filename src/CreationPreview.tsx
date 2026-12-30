import { Signature } from "./GoalControls";
import {
  signed,
  effectiveDate,
  type Ink,
} from "../supabase/functions/_shared/lifecycle";
import type { Goal } from "./engine";
import { icons } from "./goalIcons";
import { goalIcon } from "../supabase/functions/_shared/goalIcon";
import { useAccount } from "./cloud";
import { money, stakeMoney } from "./currency";
import { useState, useRef } from "react";
import {
  Button,
  TextField,
  MenuItem,
  Radio,
  Checkbox,
  FormControlLabel,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from "@mui/material";
import {
  Wallet,
  Camera,
  FileText,
  ShieldCheck,
  UserRound,
  Info,
} from "lucide-react";
import {
  addDays,
  localDate,
  weekday,
  weekStart,
  wallTime,
  validateInput,
  type GoalInput,
} from "./engine";
import type { Frequency, Verification } from "./data";
const days = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const strictCopy = {
  Flexible:
    "Unlimited requests for legitimate excuses or deadline extensions, approved by a friend.",
  Balanced: "Up to two friend-approved exceptions per calendar month.",
  Strict:
    "No excuses, extensions, or exceptions. Missing a deadline results in forfeiture.",
};
export function CreationPreview({
  drafts,
  draftKey,
  now,
  timezone,
  available,
  onCreate,
  edit,
  enabled,
  saveError,
}: {
  drafts: Map<string, Record<string, unknown>>;
  draftKey: string;
  now: number;
  timezone: string;
  available: number;
  edit?: Goal;
  onCreate: (
    input: GoalInput,
    ink: Ink,
    reviewerIds?: string[], reviewGroup?:string,sharedGroups?:string[],
  ) => Promise<boolean>;
  enabled: boolean;
  saveError: string;
}) {
  const account = useAccount()?.data;
  const groups=account?.social?.groups??[]
  const eligible=groups.filter(g=>g.members.length>1)
  const solo = account && !account.partner && !eligible.length;
  // Unsigned fields live only in this mounted account, never in browser storage.
  function useField<T>(key: string, initial: T) {
    const [value, update] = useState<T>(
      () => (drafts.get(draftKey)?.[key] as T | undefined) ?? initial,
    );
    return [
      value,
      (next: T) => {
        drafts.set(draftKey, { ...drafts.get(draftKey), [key]: next });
        update(next);
      },
    ] as const;
  }
  const saveGuard = useRef(false);
  const [ink, setInk] = useState<Ink>([]);
  const [proof, setProof] = useField("proof", edit?.proof ?? "");
  const [saving, setSaving] = useState(false),
    [formError, setFormError] = useState("");
  const today = localDate(now, timezone);
  const choices = account
    ? account.friends.map((f) => ({
        id: f.id,
        name: f.name,
        label:
          account.friends.filter((x) => x.name === f.name).length > 1
            ? f.name + " · " + f.id.slice(0, 5)
            : f.name,
      }))
    : ["Alex", "Sam"].map((name) => ({ id: name, name, label: name }));
  const [title, setTitle] = useField("title", edit?.title ?? ""),
    [kind, setKind] = useField("kind", "Recurring"),
    [schedule, setSchedule] = useField<string>(
      "schedule",
      edit?.frequency ?? ("Specific days" as string),
    ),
    [chosen, setChosen] = useField("chosen", edit?.days ?? [0, 2, 4]),
    [target, setTarget] = useField("target", edit?.weeklyTarget ?? 3),
    [staked, setStaked] = useField("staked", !!edit?.stake),
    [stake, setStake] = useField("stake", String(edit?.stake || 25)),
    [duration, setDuration] = useField(
      "duration",
      edit?.endDate ? "Fixed end date" : "Indefinite",
    ),
    [end, setEnd] = useField("end", edit?.endDate ?? addDays(today, 30)),
    [date, setDate] = useField("date", today),
    [time, setTime] = useField("time", edit?.time ?? "20:00"),
    [evidence, setEvidence] = useField(
      "evidence",
      (edit?.evidence as string) ||
        (solo ? "Self verification" : "Photo evidence"),
    ),
    [verifier, setVerifier] = useField(
      "verifier",
      (edit?.verification as string) ||
        (account ? (solo ? "Self" : "Friend") : "Simulated AI"),
    ),
    [strict, setStrict] = useField<"Flexible" | "Balanced" | "Strict">(
      "strict",
      edit?.strictness || (solo ? "Strict" : "Balanced"),
    ),
    [reviewers, setReviewers] = useField<string[]>(
      "reviewers",
      edit?.reviewerIds?.length
        ? edit.reviewerIds
        : [
            choices.find((f) => f.name === edit?.friend)?.id ||
              (choices.length === 1 || !account ? choices[0]?.id : ""),
          ].filter(Boolean),
    ),
    [review, setReview] = useState(false);
  const [circle,setCircle]=useField('circle',edit?.reviewGroup??'')
  const [shared,setShared]=useField<string[]>('shared',edit?.sharedGroups??[])
  const group=verifier==='Friend'?eligible.find(g=>g.id===circle):undefined
  const friend = group?.name||choices
    .filter((f) => reviewers.includes(f.id))
    .map((f) => f.label)
    .join(", ");
  const needsFriend = verifier === "Friend" || strict !== "Strict";
  const draft: GoalInput = {
    title,
    frequency: (kind === "One-time" ? "One-time" : schedule) as Frequency,
    days: chosen,
    weeklyTarget: target,
    date,
    time,
    endDate: kind === "Recurring" && duration === "Fixed end date" ? end : null,
    mode: staked ? "stake" : "commitment",
    stake: staked ? Number(stake) : 0,
    verification: verifier as Verification,
    strictness: strict,
    friend: needsFriend ? friend : "",
    evidence: evidence as GoalInput["evidence"],
    proof:
      proof.trim() ||
      (evidence === "Self verification"
        ? "Confirm you completed this commitment."
        : evidence === "Photo evidence"
          ? "Submit a photo demonstrating completion before the deadline."
          : "Describe what you completed before the deadline."),
  };
  let validation = "";
  try {
    validateInput(draft, now, timezone);
  } catch (e) {
    validation = e instanceof Error ? e.message : "Check your settings.";
  }
  if (solo && (verifier === "Friend" || strict !== "Strict"))
    validation =
      "Invite a friend in Profile, or choose Self and Strict for now.";
  if (
    !validation &&
    kind === "Recurring" &&
    duration === "Fixed end date" &&
    !end
  )
    validation = "Choose an end date.";
  const firstDay =
    kind === "One-time"
      ? date
      : schedule === "Flexible weekly"
        ? [addDays(weekStart(today), 6), draft.endDate]
            .filter(Boolean)
            .sort()[0]!
        : today;
  const opensNow =
    kind === "One-time" ||
    (!validation &&
      (schedule !== "Specific days" || chosen.includes(weekday(today))) &&
      !!time &&
      wallTime(firstDay, time, timezone) > now);
  const reserveNow =
    !edit && opensNow
      ? (Math.round(draft.stake * 100) *
          (draft.frequency === "Flexible weekly" ? target : 1)) /
        100
      : 0;
  if (!validation && reserveNow > available)
    validation =
      "This schedule needs " +
      money(reserveNow) +
      " now. Lower the stake or top up your wallet.";
  const save = async () => {
    if (saveGuard.current) return;
    saveGuard.current = true;
    setSaving(true);
    setFormError("");
    const ok = await onCreate(draft, ink, needsFriend&&!group ? reviewers : undefined,group?.id,shared);
    setSaving(false);
    saveGuard.current = false;
    if (!ok) setFormError("Could not save this goal. Please try again.");
  };
  const n = draft.stake,
    valid =
      enabled &&
      !validation &&
      title.trim().length > 0 &&
      (!staked || n > 0) &&
      Number.isFinite(n) &&
      time !== "" &&
      (kind !== "One-time" || !!date) &&
      (kind === "One-time" || duration !== "Fixed end date" || !!end) &&
      (kind === "One-time" ||
        schedule !== "Specific days" ||
        chosen.length > 0);
  const count =
    kind === "One-time"
      ? 1
      : schedule === "Daily"
        ? 7
        : schedule === "Specific days"
          ? chosen.length
          : target;
  const exposure = (Math.round(n * 100) * count) / 100;
  const GoalIcon = icons[goalIcon(title)];
  return (
    <section className="creation-card">
      <h1>{edit ? "Edit future schedule" : "New commitment"}</h1>
      {edit && (
        <p>
          From {effectiveDate(edit, schedule, today)}, this signed schedule
          replaces the old one. Current tasks stay due and previous results
          remain in your history.
        </p>
      )}
      <p className="muted">
        Choose your schedule, accountability mode and proof.{" "}
        {account ? "Saved to your account." : "Saved on this device."}
      </p>
      <div className="field-section">
        {!edit && (
          <div className="starter">
            <small>Quick start · edit before signing</small>
            {["Read 10 pages", "Walk for 15 minutes", "Gym 3 times a week"].map(
              (label, i) => (
                <Button
                  key={label}
                  variant="outlined"
                  onClick={() => {
                    setTitle(i === 2 ? "Gym" : label);
                    setKind("Recurring");
                    setSchedule(i === 2 ? "Flexible weekly" : "Daily");
                    setTarget(3);
                  }}
                >
                  {label}
                </Button>
              ),
            )}
          </div>
        )}
        <label htmlFor="commitment-title">What are you committing to?</label>
        <TextField
          id="commitment-title"
          fullWidth
          slotProps={{
            input: {
              startAdornment: (
                <GoalIcon
                  aria-hidden
                  size={21}
                  style={{
                    color: "var(--lime, #D8F878)",
                    marginRight: 10,
                    flexShrink: 0,
                  }}
                />
              ),
            },
            htmlInput: { maxLength: 120 },
          }}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Enter your goal"
        />
      </div>
      <div className="field-section">
        <label>Frequency</label>
        <div className="segmented">
          {["One-time", "Recurring"].map((k) => (
            <Button
              key={k}
              disabled={!!edit}
              aria-pressed={kind === k}
              className={kind === k ? "chosen" : ""}
              onClick={() => setKind(k)}
            >
              {k}
            </Button>
          ))}
        </div>
      </div>
      {kind === "Recurring" ? (
        <>
          <div className="schedule-options" aria-label="Recurring schedule">
            {["Daily", "Specific days", "Flexible weekly"].map((k) => (
              <Button
                key={k}
                aria-pressed={schedule === k}
                variant={schedule === k ? "contained" : "outlined"}
                onClick={() => setSchedule(k)}
              >
                {k}
              </Button>
            ))}
          </div>
          {schedule === "Specific days" && (
            <div className="day-picker" aria-label="Days of the week">
              {[6, 0, 1, 2, 3, 4, 5].map((i) => (
                <Button
                  key={days[i]}
                  aria-label={days[i]}
                  aria-pressed={chosen.includes(i)}
                  className={chosen.includes(i) ? "chosen" : ""}
                  onClick={() =>
                    setChosen(
                      chosen.includes(i)
                        ? chosen.filter((x) => x !== i)
                        : [...chosen, i],
                    )
                  }
                >
                  {days[i][0]}
                </Button>
              ))}
            </div>
          )}
          {schedule === "Flexible weekly" && (
            <TextField
              fullWidth
              select
              label="Completions per week"
              helperText="Sunday through Saturday"
              value={target}
              onChange={(e) => setTarget(Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <MenuItem key={n} value={n}>
                  {n} times per week
                </MenuItem>
              ))}
            </TextField>
          )}
          <div className="creation-two">
            <TextField
              select
              fullWidth
              label="Recurring duration"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
            >
              {["Indefinite", "Fixed end date"].map((v) => (
                <MenuItem key={v} value={v}>
                  {v}
                </MenuItem>
              ))}
            </TextField>
            {duration === "Fixed end date" && (
              <TextField
                fullWidth
                label="End date"
                type="date"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                onInput={(e) => setEnd((e.target as HTMLInputElement).value)}
                slotProps={{
                  inputLabel: { shrink: true },
                  htmlInput: { min: today },
                }}
              />
            )}
          </div>
        </>
      ) : (
        <div className="field-section">
          <TextField
            fullWidth
            label="Deadline date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            onInput={(e) => setDate((e.target as HTMLInputElement).value)}
            slotProps={{
              inputLabel: { shrink: true },
              htmlInput: { min: today },
            }}
          />
        </div>
      )}
      <div className="field-section">
        <TextField
          fullWidth
          label="Deadline time"
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          onInput={(e) => setTime((e.target as HTMLInputElement).value)}
          slotProps={{ inputLabel: { shrink: true } }}
        />
      </div>
      <div className="field-section">
        <div
          className="mode-picker"
          role="group"
          aria-label="Accountability mode"
        >
          <b>How do you want to stay accountable?</b>
          <button
            type="button"
            aria-pressed={!staked}
            onClick={() => setStaked(false)}
          >
            <ShieldCheck />
            <span>
              <b>No money</b>
              <small>Build a streak and share progress with friends.</small>
            </span>
          </button>
          <button
            type="button"
            aria-pressed={staked}
            onClick={() => setStaked(true)}
          >
            <Wallet />
            <span>
              <b>Virtual stake</b>
              <small>Risk virtual shekels for each missed task.</small>
            </span>
          </button>
        </div>
        {staked && (
          <>
            <label>How much will you risk per missed completion?</label>
            <div className="stake-presets">
              {[5, 10, 25, 50, 100].map((v) => (
                <Button
                  key={v}
                  aria-pressed={stake === String(v)}
                  className={stake === String(v) ? "chosen" : ""}
                  onClick={() => setStake(String(v))}
                >
                  {stakeMoney(v)}
                </Button>
              ))}
            </div>
            <TextField
              fullWidth
              label="Custom stake · virtual ILS"
              type="number"
              value={stake}
              onChange={(e) => setStake(e.target.value)}
              error={!Number.isFinite(n) || n <= 0}
              helperText={
                n <= 0 ? "Enter a positive stake." : "Custom amounts supported."
              }
              slotProps={{ htmlInput: { min: 0.01, step: 0.01 } }}
            />
          </>
        )}
      </div>
      <fieldset className="evidence-options">
        <legend>How will you prove it?</legend>
        <p className="muted">
          Photo or written proof needs a reviewer. Choosing self verification
          makes you the reviewer.
        </p>
        {[
          { name: "Photo evidence", icon: Camera },
          { name: "Written evidence", icon: FileText },
          { name: "Self verification", icon: ShieldCheck },
        ].map(({ name, icon: Icon }) => (
          <label key={name}>
            <Radio
              checked={evidence === name}
              onChange={() => {
                setEvidence(name);
                if (name === "Self verification") setVerifier("Self");
                else if (verifier === "Self")
                  setVerifier(account ? "Friend" : "Simulated AI");
              }}
              name="evidence"
              value={name}
            />
            <Icon size={20} />
            <span>{name}</span>
          </label>
        ))}
      </fieldset>
      <div className="accountability">
        <h2>Accountability rules</h2>
        <p className="muted">
          Switching from self verification to a reviewer selects photo proof.
          You can choose written proof above.
        </p>
        <div className="creation-two">
          <TextField
            select
            fullWidth
            label="Who verifies completion?"
            value={group?'Group':verifier}
            onChange={(e) => {
              setCircle(e.target.value==='Group'?eligible[0].id:'')
              setVerifier(e.target.value==='Group'?'Friend':e.target.value);
              if (e.target.value === "Self") setEvidence("Self verification");
              else if (evidence === "Self verification")
                setEvidence("Photo evidence");
            }}
          >
            {(account
              ? ["Self", "Friend",...(eligible.length?["Group"]:[])]
              : ["Simulated AI", "Self", "Friend"]
            ).map((v) => (
              <MenuItem key={v} value={v}>
                {v}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            fullWidth
            label="How strict is this commitment?"
            value={strict}
            onChange={(e) => setStrict(e.target.value as typeof strict)}
          >
            {["Flexible", "Balanced", "Strict"].map((v) => (
              <MenuItem key={v} value={v}>
                {v}
                {v === "Balanced" ? " · Recommended" : ""}
              </MenuItem>
            ))}
          </TextField>
        </div>
        <TextField
          fullWidth
          multiline
          minRows={2}
          label="Proof requirements"
          value={proof}
          onChange={(e) => setProof(e.target.value)}
          helperText="Describe what counts as completion. Leave blank to use the default for your evidence type."
          slotProps={{ htmlInput: { maxLength: 2000 } }}
        />
        <p className="rule-copy">
          <ShieldCheck size={18} />
          {!staked && strict === "Strict"
            ? "No exceptions. A missed deadline counts as a miss."
            : strictCopy[strict]}
        </p>
        {(verifier === "Friend" || strict !== "Strict") && (
          <fieldset className="reviewer-options">
            <legend>
              {verifier === "Friend"
                ? "Choose reviewers"
                : "Choose exception approvers"}
            </legend>
            {group&&<div className="social-choice"><label>Review group
            <select value={group?.id??''} onChange={e=>setCircle(e.target.value)}>{eligible.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label></div>}
            {group?<p>Any other member at submission can approve. The group sees your proof, stake and any exception request.</p>:choices.map((f) => (
              <FormControlLabel
                key={f.id}
                label={f.label}
                control={
                  <Checkbox
                    checked={reviewers.includes(f.id)}
                    onChange={(_, checked) =>
                      setReviewers(
                        !account
                          ? [f.id]
                          : checked
                            ? [...reviewers, f.id]
                            : reviewers.filter((id) => id !== f.id),
                      )
                    }
                  />
                }
              />
            ))}
            {account && !group && (
              <p className="muted">
                {choices.length?'Any selected friend can approve. A request is rejected only if everyone declines.':eligible.length?'Choose Group above for group verification, or invite a friend from Profile.':'Invite a friend in Profile to review your requests.'}
              </p>
            )}
          </fieldset>
        )}
        {!!groups.length&&<fieldset className="reviewer-options"><legend>Share progress with groups</legend>
        {groups.map(g=><FormControlLabel key={g.id} label={g.name} control={<Checkbox checked={group?.id===g.id||shared.includes(g.id)} disabled={group?.id===g.id} onChange={(_,on)=>setShared(on?[...shared,g.id]:shared.filter(i=>i!==g.id))}/>}/>)}
        <p className="muted">Choose as many as you like. Proof is private unless you share it or select group verification.</p></fieldset>}
        <div className="contract">
          <b>Your accountability contract</b>
          <p>
            Completion verified by{" "}
            {verifier === "Friend"
              ? friend
              : verifier === "Self"
                ? "you"
                : "simulated AI"}
            .{" "}
            {!staked && strict === "Strict"
              ? "No exceptions. A missed deadline counts as a miss."
              : strictCopy[strict]}
          </p>
          <small>
            {strict === "Strict"
              ? "Exception requests are unavailable in Strict mode."
              : "A friend can excuse a task or extend it by 24 hours. Requests expire 48 hours after the deadline."}
          </small>
        </div>
      </div>
      <div className="creation-summary">
        {!staked ? (
          <div>
            <span>Commitment</span>
            <strong>
              {kind === "One-time" ? "One time" : count + "× per week"}
            </strong>
            <small>No money at risk</small>
          </div>
        ) : (
          <div>
            <span>
              {kind === "One-time"
                ? "Maximum one-time loss"
                : "Maximum weekly loss"}
            </span>
            <strong>
              {Number.isFinite(exposure) ? stakeMoney(exposure) : "—"}
            </strong>
            <small>
              {count} {count === 1 ? "completion" : "completions"} ×{" "}
              {stakeMoney(Number(stake) || 0)} per missed completion
            </small>
          </div>
        )}
        <Button
          variant="contained"
          disabled={!valid || saving}
          onClick={() => {
            setFormError("");
            setInk([]);
            setReview(true);
          }}
        >
          {staked
            ? "Review " + stakeMoney(Number.isFinite(n) ? n : 0) + "/task"
            : "Review & sign"}
        </Button>
      </div>
      {validation && (
        <p className="muted" role="status">
          {validation}
        </p>
      )}
      <p className="preview-footnote">
        <Info size={15} />{" "}
        {staked && "Available virtual balance " + money(available) + " · "}
        {timezone}
      </p>
      <Dialog
        open={review}
        onClose={() => !saving && setReview(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Confirm your commitment</DialogTitle>
        <DialogContent>
          <h2>{title}</h2>
          <p>
            {kind === "One-time"
              ? date
              : schedule === "Specific days"
                ? chosen
                    .slice()
                    .sort((a, b) => ((a + 1) % 7) - ((b + 1) % 7))
                    .map((i) => days[i])
                    .join(", ")
                : schedule === "Daily"
                  ? "Every day"
                  : `${target} times per week`}{" "}
            · {time}
          </p>
          <p>
            {kind === "Recurring"
              ? duration +
                (duration === "Fixed end date" ? ` · Ends ${end}` : "")
              : "One-time commitment"}
          </p>
          {staked ? (
            <p>
              {stakeMoney(n)} per missed completion · {stakeMoney(exposure)}{" "}
              maximum {kind === "One-time" ? "one-time" : "weekly"} loss
            </p>
          ) : (
            <p>No money · Misses count toward your progress and streaks.</p>
          )}
          <p>
            {evidence} · {verifier === "Friend" ? friend : verifier} · {strict}
          </p>
          <p className="proof-rule">
            <b>What counts</b> · {draft.proof}
          </p>
          {validation && <p className="form-error">{validation}</p>}
          {formError && (
            <p role="alert" className="form-error">
              {saveError || formError}
            </p>
          )}
          {staked && (
            <>
              <p className="muted">
                <b>
                  {money(reserveNow)} reserved now ·{" "}
                  {money(available - reserveNow)} left available
                </b>
              </p>
              <p className="muted">
                Pausing stops future tasks. Quitting immediately forfeits open
                stakes.
              </p>
            </>
          )}
          {edit && (
            <p>
              New schedule starts {effectiveDate(edit, schedule, today)}. Open
              tasks keep their original terms.
            </p>
          )}
          {account && (
            <p>
              Connected friends can see your title and progress. {groups.filter(g=>g.id===group?.id||shared.includes(g.id)).length>0&&'Also shared with '+groups.filter(g=>g.id===group?.id||shared.includes(g.id)).map(g=>g.name).join(', ')+'. '}
              {needsFriend && (
                <>
                  {group ? group.name+' members can review proof and exception requests.' : friend+' will receive review requests and your ending explanation.'}
                </>
              )}
            </p>
          )}
          <Signature ink={ink} setInk={setInk} />
        </DialogContent>
        <DialogActions>
          <Button disabled={saving} onClick={() => setReview(false)}>
            Keep editing
          </Button>
          <Button
            variant="contained"
            disabled={saving || !valid || !signed(ink)}
            onClick={save}
          >
            {saving ? "Saving…" : "Create commitment"}
          </Button>
        </DialogActions>
      </Dialog>
    </section>
  );
}
