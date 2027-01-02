import {ShareFields} from './Activity'
import type {Share} from '../supabase/functions/_shared/social'
import { command, isBeta } from "./cloud";
import { stakeMoney } from "./currency";
import { useEffect, useRef, useState } from "react";
import {
  Button,
  TextField,
  MenuItem,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  IconButton,
  Chip,
} from "@mui/material";
import { Camera, X, Info } from "lucide-react";
import {
  clockNow,
  exceptionAllowance,
  requestException,
  reviewEvidence,
  submitEvidence,
  type EngineState,
  type PhotoRef,
} from "./engine";
import { discardPhoto, savePhoto } from "./photoStore";
import { EvidencePhoto } from "./EvidencePhoto";
export type VerificationFlowSelection = {
  kind: "proof" | "exception" | "history";
  goalId: string;
  occurrenceId?: string;
};
type Props = {
  flow: VerificationFlowSelection | null;
  state: EngineState;
  transact: (op: (s: EngineState) => EngineState) => Promise<boolean>;
  ready: boolean;
  error: string;
  onClose: () => void;
  onReviews: () => void;
};
export function VerificationFlow({
  flow,
  state,
  transact,
  ready,
  error,
  onClose,
  onReviews,
}: Props) {
  const goal = state.goals.find((g) => g.id === flow?.goalId);
  const open = state.occurrences.filter(
    (o) => o.goalId === goal?.id && o.status === "active",
  );
  const [selected, setSelected] = useState(
    flow?.occurrenceId ||
      open.find(
        (o) =>
          !state.evidence.some(
            (e) => e.occurrenceId === o.id && e.status === "pending",
          ) &&
          !state.requests.some(
            (r) => r.occurrenceId === o.id && r.status === "pending",
          ),
      )?.id ||
      open[0]?.id ||
      "",
  );
  const [share,setShare]=useState<Share>()
  const [text, setText] = useState(""),
    [photo, setPhoto] = useState<PhotoRef | undefined>(),
    [requestKind, setRequestKind] = useState<"excuse" | "extension">("excuse"),
    [simulation, setSimulation] = useState("accepted"),
    [localError, setLocalError] = useState(""),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false),
    [submitted, setSubmitted] = useState(false);
  const guard = useRef(false),
    requestId = useRef(crypto.randomUUID()),
    draftPhoto = useRef<PhotoRef | undefined>(undefined),
    committed = useRef(false);
  useEffect(
    () => () => {
      if (draftPhoto.current && !committed.current)
        void discardPhoto(draftPhoto.current.id).catch(() => {});
    },
    [],
  );
  const occurrence = state.occurrences.find((o) => o.id === selected),
    pending =
      state.evidence.some(
        (e) => e.occurrenceId === selected && e.status === "pending",
      ) ||
      state.requests.some(
        (r) => r.occurrenceId === selected && r.status === "pending",
      );
  const allowance = goal ? exceptionAllowance(state, goal.id) : null;
  const proofPending = state.evidence.some(
    (e) => e.occurrenceId === selected && e.status === "pending",
  );
  const [discard, setDiscard] = useState(false);
  const close = () => {
    if (!busy) {
      if (!submitted && (photo || text.trim())) setDiscard(true);
      else onClose();
    }
  };
  // A sync can close the selected slot while a draft is being written.
  // Keep the draft unassigned until its author explicitly selects a new slot.
  const selectionClosed = !open.some((o) => o.id === selected);
  const showPicker = open.length > 1 || (open.length === 1 && selectionClosed);
  const expired = !!occurrence && state.lastNow >= occurrence.dueAt;
  const required =
    flow?.kind === "exception" || goal?.evidence === "Written evidence";
  const missing = required
    ? text.trim().length < 5
    : goal?.evidence === "Photo evidence" && !photo;
  const canAct =
    !missing &&
    ready &&
    !busy &&
    occurrence?.status === "active" &&
    state.lastNow < occurrence.dueAt &&
    !submitted;
  const date = (at: number) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: state.timezone,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(at);
  const choosePhoto = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setLocalError("");
    try {
      const saved = await savePhoto(file);
      const previous = draftPhoto.current;
      draftPhoto.current = saved;
      setPhoto(saved);
      if (previous) void discardPhoto(previous.id).catch(() => {});
    } catch (e) {
      setLocalError(
        e instanceof Error ? e.message : "Unable to save the photo.",
      );
    } finally {
      setBusy(false);
    }
  };
  const submit = async () => {
    if (guard.current || !goal || !occurrence || !canAct) return;
    guard.current = true;
    setBusy(true);
    setFailed(false);
    setLocalError("");
    try {
      const ok = await transact(
        command(
          {
            type: flow?.kind === "exception" ? "exception" : "proof",
            occurrence: selected,share,
            text,
            photo,
            kind: requestKind,
            id: requestId.current,
          },
          (s) => {
            if (flow?.kind === "exception")
              return requestException(
                s,
                selected,
                requestKind,
                text,
                clockNow(s),
                requestId.current,
              );
            let next = submitEvidence(
              s,
              selected,
              { text, photo },
              clockNow(s),
              requestId.current,
            );
            if (
              goal.verification === "Simulated AI" &&
              simulation !== "pending"
            )
              next = reviewEvidence(
                next,
                requestId.current,
                simulation as "accepted" | "rejected" | "inconclusive",
                { kind: "ai" },
                next.lastNow,
                "Selected simulated verdict. No real AI analyzed this evidence.",
              );
            return next;
          },
        ),
      );
      if (ok) {
        committed.current = true;
        setSubmitted(true);
      } else setFailed(true);
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : "Unable to submit.");
    } finally {
      setBusy(false);
      guard.current = false;
    }
  };
  const records = state.evidence
      .filter((e) => e.goalId === goal?.id)
      .slice()
      .reverse(),
    requests = state.requests
      .filter((r) => r.goalId === goal?.id)
      .slice()
      .reverse();
  const receipt = [...state.evidence, ...state.requests].find(
    (r) => r.id === requestId.current,
  );
  return (
    <>
      <Dialog open={!!flow} onClose={close} fullWidth maxWidth="sm">
        <DialogTitle className="dialog-title">
          {goal?.title}
          <IconButton
            disabled={busy}
            aria-label="Close verification"
            onClick={close}
          >
            <X />
          </IconButton>
        </DialogTitle>
        <DialogContent key={submitted ? "sent" : "form"}>
          {goal && (
            <>
              {flow?.kind === "history" && <h2>Evidence & review history</h2>}
              {flow?.kind === "exception" && <h2>Request an exception</h2>}
              {flow?.kind !== "history" && !submitted && (
                <>
                  {showPicker && (
                    <TextField
                      select
                      fullWidth
                      label="Which deadline?"
                      sx={{ mt: 1 }}
                      value={selectionClosed ? "" : selected}
                      onChange={(e) => {
                        setSelected(e.target.value);
                        requestId.current = crypto.randomUUID();
                      }}
                      disabled={busy}
                    >
                      <MenuItem value="" disabled>
                        Choose a deadline
                      </MenuItem>
                      {open.map((o, i) => (
                        <MenuItem key={o.id} value={o.id}>
                          Due {date(o.dueAt)}
                          {open.filter((x) => x.dueAt === o.dueAt).length > 1
                            ? ` · Slot ${i + 1}`
                            : ""}
                        </MenuItem>
                      ))}
                    </TextField>
                  )}
                  <p className="muted">
                    {!showPicker &&
                      occurrence &&
                      "Due " + date(occurrence.dueAt) + " · "}
                    {goal.stake > 0 && stakeMoney(goal.stake) + " · "}
                    {goal.strictness}
                  </p>
                  {pending && (
                    <div className="demo-banner">
                      <Info size={18} />
                      <span>
                        A review is pending. A completion submission before the
                        deadline may replace a pending exception; duplicate
                        evidence and exception requests are blocked.
                      </span>
                    </div>
                  )}
                  {flow?.kind === "proof" ? (
                    <>
                      <div className="contract">
                        <b>What counts</b>
                        <p>{goal.proof}</p>
                      </div>
                      {goal.evidence === "Photo evidence" && (
                        <div className="upload-preview">
                          <Camera size={30} />
                          <b>Photo required</b>
                          <Button
                            component="label"
                            variant="outlined"
                            disabled={busy}
                          >
                            Choose photo
                            <input
                              aria-label="Photo evidence file"
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              hidden
                              onChange={(e) => {
                                void choosePhoto(e.target.files?.[0]);
                                e.target.value = "";
                              }}
                            />
                          </Button>
                          <small>
                            JPEG, PNG or WebP · Up to{" "}
                            {isBeta ? "25 MB · Compressed to 160 KiB" : "8 MB"}
                            {isBeta
                              ? " · Private for you and your reviewer"
                              : " · Kept in this browser"}
                          </small>
                        </div>
                      )}
                      {photo && <EvidencePhoto photo={photo} />}
                      <TextField
                        fullWidth
                        multiline
                        minRows={3}
                        helperText={
                          required ? "At least 5 characters" : "Optional"
                        }
                        label={required ? "Write proof" : "Photo note"}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        disabled={busy}
                        slotProps={{ htmlInput: { maxLength: 4000 } }}
                      />
                      {goal.verification === "Simulated AI" && (
                        <div className="contract">
                          <TextField
                            select
                            fullWidth
                            label="Simulated AI outcome"
                            value={simulation}
                            onChange={(e) => setSimulation(e.target.value)}
                            disabled={busy}
                          >
                            {[
                              ["accepted", "Accepted"],
                              ["rejected", "Rejected"],
                              ["inconclusive", "Inconclusive"],
                              ["pending", "Leave pending for later review"],
                            ].map(([v, label]) => (
                              <MenuItem key={v} value={v}>
                                {label}
                              </MenuItem>
                            ))}
                          </TextField>
                          <p>
                            No real AI is called. This control selects the POC
                            verdict; it does not judge photo content.
                          </p>
                        </div>
                      )}
                      <ShareFields goal={goal} value={share} onChange={setShare}/>
                      {goal.verification === "Friend" && (
                        <div className="contract">
                          Reviewers · {goal.friend}. One approval completes this
                          task.{" "}
                          {!isBeta &&
                            "Switch to their simulated role in the review center."}{" "}
                          {goal.stake > 0 &&
                            "Funds stay reserved while valid evidence awaits review, even after the deadline."}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <TextField
                        select
                        fullWidth
                        disabled={busy}
                        label="Exception request"
                        value={requestKind}
                        onChange={(e) =>
                          setRequestKind(e.target.value as typeof requestKind)
                        }
                        sx={{ my: 3 }}
                      >
                        <MenuItem value="excuse">
                          Skip this occurrence with an excuse
                        </MenuItem>
                        <MenuItem value="extension">
                          Extend this deadline by 24 hours
                        </MenuItem>
                      </TextField>
                      <TextField
                        fullWidth
                        multiline
                        minRows={3}
                        disabled={busy}
                        helperText="At least 5 characters"
                        label="Why do you need this exception?"
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        slotProps={{ htmlInput: { maxLength: 2000 } }}
                      />
                      <div className="contract">
                        <b>One approval required · {goal.friend}</b>
                        <p>
                          {goal.strictness === "Strict"
                            ? "Strict mode does not allow exceptions."
                            : allowance?.limit === null
                              ? "Flexible mode has no fixed request limit."
                              : `${allowance?.approved} of 2 approved this month · ${allowance?.pending} pending.`}
                        </p>
                        {occurrence && (
                          <p>
                            {requestKind === "extension"
                              ? `Requested deadline: ${date(occurrence.dueAt + 24 * 3600000)}.${goal.stake ? " The stake stays reserved." : ""}`
                              : "An approved excuse preserves your streak without counting as completed."}
                          </p>
                        )}
                        <small>
                          Unanswered exception requests expire 48 hours after
                          their original deadline.{" "}
                          {goal.stake > 0 &&
                            "An expired request forfeits the stake."}{" "}
                          Approval does not affect other occurrences.
                        </small>
                      </div>
                    </>
                  )}
                  {flow?.kind === "proof" && proofPending && (
                    <p className="muted">
                      Your proof is already with {goal.friend || "the reviewer"}
                      . Check your evidence history for updates.
                    </p>
                  )}
                  {busy ? (
                    <p role="status">
                      {guard.current
                        ? "Sending…"
                        : isBeta
                          ? "Compressing photo…"
                          : "Preparing photo…"}
                    </p>
                  ) : selectionClosed && showPicker ? (
                    <p role="alert">
                      That deadline closed. Choose another deadline to use this
                      draft.
                    </p>
                  ) : !occurrence ||
                    occurrence.status !== "active" ||
                    expired ? (
                    <p role="alert">
                      This deadline has passed or the task is closed.
                    </p>
                  ) : !ready ? (
                    <p role="status">
                      Waiting for a connection. Your draft is still here.
                    </p>
                  ) : null}
                </>
              )}
              {submitted && receipt && (
                <div className="contract" role="status">
                  <b>
                    {receipt.status === "pending"
                      ? "Sent to " + (goal.friend || "your reviewer")
                      : "Submission " + receipt.status}
                  </b>
                  <p>
                    {date(receipt.submittedAt)} ·{" "}
                    {receipt.status === "pending"
                      ? "Waiting for review"
                      : "Recorded"}
                  </p>
                  <p>Track this in your goal’s evidence history.</p>
                </div>
              )}
              {(localError || failed) && (
                <p role="alert" className="form-error">
                  {localError ||
                    error ||
                    "Unable to save this submission. Check your history before retrying."}
                </p>
              )}
              {(submitted || flow?.kind === "history") && (
                <>
                  <h3>Evidence submissions</h3>
                  {!records.length && (
                    <p className="muted">
                      No evidence submitted for this goal yet.
                    </p>
                  )}
                  {records.map((e) => (
                    <article className="review-history-entry" key={e.id}>
                      <Chip label={e.status} size="small" />
                      <p className="muted">
                        Submitted {date(e.submittedAt)} · Due{" "}
                        {date(e.deadlineAt)}
                      </p>
                      {e.photo && <EvidencePhoto photo={e.photo} deferred />}
                      <p className="evidence-text">{e.text}</p>
                      <p>
                        {e.feedback ||
                          (e.status === "pending"
                            ? "Waiting for " + (e.friend || "review")
                            : "")}
                      </p>
                      {e.reviewer && (
                        <small className="muted">
                          Reviewed by {e.reviewer}
                        </small>
                      )}
                    </article>
                  ))}
                  <h3>Exceptions & extensions</h3>
                  {!requests.length && (
                    <p className="muted">
                      No exception requests for this goal yet.
                    </p>
                  )}
                  {requests.map((r) => (
                    <article className="review-history-entry" key={r.id}>
                      <Chip label={`${r.kind} · ${r.status}`} size="small" />
                      <p className="evidence-text">{r.reason}</p>
                      <p className="muted">
                        Requested {date(r.submittedAt)} · Reviewer {r.friend}
                        {r.newDueAt
                          ? ` · Requested deadline ${date(r.newDueAt)}`
                          : ""}
                      </p>
                      <p>
                        {r.feedback ||
                          (r.status === "pending"
                            ? "Waiting for " + r.friend
                            : "")}
                      </p>
                    </article>
                  ))}
                </>
              )}
              {!isBeta && (
                <Button
                  onClick={() => {
                    onClose();
                    onReviews();
                  }}
                >
                  Open demo reviews
                </Button>
              )}
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={close}>
            Close
          </Button>
          {goal && !submitted && flow?.kind !== "history" && (
            <Button
              variant="contained"
              disabled={
                !canAct ||
                (flow?.kind === "exception" &&
                  (goal.strictness === "Strict" || pending)) ||
                (flow?.kind === "proof" &&
                  (goal.verification === "Self" || proofPending))
              }
              onClick={submit}
            >
              {busy
                ? guard.current
                  ? "Sending…"
                  : "Preparing…"
                : flow?.kind === "exception"
                  ? "Send request"
                  : "Submit evidence"}
            </Button>
          )}
        </DialogActions>
      </Dialog>
      <Dialog open={discard} onClose={() => setDiscard(false)}>
        <DialogTitle>Discard your draft?</DialogTitle>
        <DialogContent>Your unsent note or photo will be lost.</DialogContent>
        <DialogActions>
          <Button autoFocus onClick={() => setDiscard(false)}>
            Keep editing
          </Button>
          <Button color="error" onClick={onClose}>
            Discard
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
