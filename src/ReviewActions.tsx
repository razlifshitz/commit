import {
  Button,
  TextField,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from "@mui/material";
import { useState } from "react";
import { useAccount, type BetaData } from "./cloud";
import { stakeMoney } from "./currency";

type Item = BetaData["inbox"][number];
export function ReviewActions({
  item: r,
  done,
}: {
  item: Item;
  done: (receipt: string) => void;
}) {
  const { data, busy, send } = useAccount()!;
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirm, setConfirm] = useState<{
    remaining: number;
    before: boolean;
  }>();
  const now = data.state.lastNow;
  const before = now < r.deadline;
  const expired = !!r.newDueAt && r.newDueAt <= now;
  const remaining = r.remainingReviewers ?? 1;
  const final = remaining === 1;
  const date = (t: number) =>
    new Date(t).toLocaleString("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: data.state.timezone,
    });
  const consequence = !final
    ? "Another reviewer can still approve. You won’t be able to change your decision."
    : before
      ? (r.kind === "proof"
          ? "They can submit again before "
          : "The original deadline still applies · ") +
        date(r.deadline) +
        "."
      : "The deadline has passed. A final rejection counts as a miss" +
        (r.stake > 0
          ? " and forfeits " + stakeMoney(r.stake) + " in virtual funds"
          : "") +
        ".";
  async function decide(yes: boolean) {
    if (busy || saving) return;
    const expected = confirm;
    setConfirm(undefined);
    setSaving(true);
    setFailed(false);
    const saved = await send({
      type: "action",
      command: {
        type: "review",
        ownerId: r.ownerId,
        id: r.id,
        kind: r.kind === "proof" ? "proof" : "exception",
        verdict: yes
          ? r.kind === "proof"
            ? "accepted"
            : "approved"
          : "rejected",
        feedback: note,
        ...(!yes && expected
          ? {
              expectedRemaining: expected.remaining,
              beforeDeadline: expected.before,
            }
          : {}),
      },
    });
    setSaving(false);
    if (saved)
      done(
        (yes ? "Approved" : final ? "Rejected" : "Declined") +
          " · " +
          r.ownerName +
          " · " +
          r.title,
      );
    else setFailed(true);
  }
  return (
    <>
      {before && (
        <p>
          Time left to submit · {Math.floor((r.deadline - now) / 3600000)}h{" "}
          {Math.floor(((r.deadline - now) % 3600000) / 60000)}m
        </p>
      )}
      {r.stake > 0 && <p>{stakeMoney(r.stake)} virtual stake</p>}
      {expired && (
        <p role="status">
          The proposed deadline has passed. You can decline or let this request
          expire at {date(r.reviewBy ?? r.deadline + 48 * 3600000)}.
        </p>
      )}
      <TextField
        fullWidth
        multiline
        label="Feedback (optional)"
        value={note}
        disabled={saving}
        onChange={(e) => setNote(e.target.value)}
        slotProps={{ htmlInput: { maxLength: 2000 } }}
        sx={{ my: 2 }}
      />
      {saving && <p role="status">Saving decision…</p>}
      {failed && (
        <div role="alert">
          Decision unconfirmed. Your note is here. Refresh the request before
          retrying.
          <Button
            disabled={busy}
            onClick={async () => {
              if (await send({ type: "sync" })) setFailed(false);
            }}
          >
            Refresh request
          </Button>
        </div>
      )}
      <div className="feedback-options">
        <Button
          variant="contained"
          disabled={busy || saving || failed || expired}
          onClick={() => decide(true)}
        >
          Approve {r.kind}
        </Button>
        <Button
          color="error"
          disabled={busy || saving || failed}
          onClick={() => setConfirm({ remaining, before })}
        >
          {final ? "Reject" : "Decline"}
        </Button>
      </div>
      <Dialog open={!!confirm} onClose={() => setConfirm(undefined)}>
        <DialogTitle>
          {final ? "Reject" : "Decline"} {r.ownerName}’s {r.kind}?
        </DialogTitle>
        <DialogContent>
          <b>{r.title}</b>
          <p>{consequence}</p>
          {confirm &&
            (confirm.remaining !== remaining || confirm.before !== before) && (
              <p role="alert">The review changed. Cancel and check it again.</p>
            )}
        </DialogContent>
        <DialogActions>
          <Button autoFocus onClick={() => setConfirm(undefined)}>
            Cancel
          </Button>
          <Button
            disabled={
              busy ||
              saving ||
              confirm?.remaining !== remaining ||
              confirm?.before !== before
            }
            color="error"
            onClick={() => decide(false)}
          >
            {final ? "Confirm rejection" : "Confirm decline"}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
