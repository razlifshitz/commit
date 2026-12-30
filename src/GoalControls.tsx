import { useRef, useState, type PointerEvent } from "react";
import {
  Button,
  Dialog,
  DialogTitle,
  DialogActions,
  DialogContent,
  TextField,
  Checkbox,
  FormControlLabel,
} from "@mui/material";
import { PenLine } from "lucide-react";
import {
  reasons,
  signed,
  type Ink,
  type Manage,
} from "../supabase/functions/_shared/lifecycle";
import { money } from "./currency";
export function Signature({
  ink,
  setInk,
}: {
  ink: Ink;
  setInk: (v: Ink) => void;
}) {
  const active = useRef<number | null>(null);
  function draw(e: PointerEvent<SVGSVGElement>, start = false) {
    if (
      !Array.isArray(ink) ||
      !e.isPrimary ||
      (!start && active.current !== e.pointerId)
    )
      return;
    const el = e.currentTarget,
      b = el.getBoundingClientRect();
    if (start) {
      el.setPointerCapture(e.pointerId);
      active.current = e.pointerId;
    }
    const x = Math.max(
      0,
      Math.min(320, Math.round(((e.clientX - b.left) * 320) / b.width)),
    );
    const y = Math.max(
      0,
      Math.min(120, Math.round(((e.clientY - b.top) * 120) / b.height)),
    );
    if (
      ink.reduce((n, l) => n + l.length, 0) >= 3200 ||
      (start && ink.length >= 32)
    )
      return;
    if (start) setInk([...ink, [x, y]]);
    else if (ink.length) setInk([...ink.slice(0, -1), [...ink.at(-1)!, x, y]]);
  }
  return (
    <div className="signature">
      <div>
        <PenLine size={18} />
        Your signature
        <Button
          onClick={() =>
            setInk(Array.isArray(ink) ? [] : { method: "typed", name: "" })
          }
        >
          Clear
        </Button>
      </div>
      <div className="sign-mode" role="group" aria-label="Signature method">
        <Button
          aria-pressed={Array.isArray(ink)}
          onClick={() => {
            if (!Array.isArray(ink)) setInk([]);
          }}
        >
          Draw
        </Button>
        <Button
          aria-pressed={!Array.isArray(ink)}
          onClick={() => {
            if (Array.isArray(ink)) setInk({ method: "typed", name: "" });
          }}
        >
          Type name
        </Button>
      </div>
      {!Array.isArray(ink) ? (
        <TextField
          fullWidth
          label="Type your name to sign"
          value={ink.name}
          onChange={(e) => setInk({ method: "typed", name: e.target.value })}
          slotProps={{ htmlInput: { maxLength: 100 } }}
          helperText="Typing your name confirms the same terms as drawing your signature."
        />
      ) : (
        <svg
          aria-label="Draw your signature"
          viewBox="0 0 320 120"
          preserveAspectRatio="none"
          onPointerDown={(e) => draw(e, true)}
          onPointerMove={(e) => draw(e)}
          onLostPointerCapture={() => (active.current = null)}
          onPointerUp={() => (active.current = null)}
          onPointerCancel={() => (active.current = null)}
        >
          <path d="M16 96H304" stroke="#56604c" strokeDasharray="4 4" />
          {ink.map((points, i) => (
            <polyline
              key={i}
              points={points.join(" ")}
              fill="none"
              stroke="currentColor"
              strokeLinejoin="round"
              strokeLinecap="round"
              strokeWidth={2.4}
            />
          ))}
        </svg>
      )}
      <small aria-live="polite">
        {signed(ink)
          ? "Signed. Only the time of signing is saved."
          : Array.isArray(ink)
            ? "Sign with your finger, stylus or mouse."
            : "Your signature must include a letter."}
      </small>
    </div>
  );
}
const labels = {
  end: "End goal",
  quit: "Quit immediately",
  archive: "Archive goal",
  restore: "Restore goal",
  delete: "Delete goal",
};
export function Finish({
  title,
  request,
  close,
  submit,
  ready,
  error,
  friend,
}: {
  title: string;
  request: Manage;
  close: () => void;
  submit: (c: Manage) => Promise<boolean>;
  ready: boolean;
  error: string;
  friend?: string;
}) {
  const [ink, setInk] = useState<Ink>([]),
    [list, setList] = useState<string[]>([]),
    [note, setNote] = useState(""),
    [saving, setSaving] = useState(false);
  const type = request.type,
    amount = money((request.expectedStake || 0) / 100),
    needs = type === "end" || type === "quit";
  const valid =
    !needs ||
    (signed(ink) &&
      list.length > 0 &&
      (!list.includes("Other") || !!note.trim()));
  return (
    <Dialog fullWidth maxWidth="sm" open onClose={() => !saving && close()}>
      <DialogTitle>
        {labels[type]} · {title}
      </DialogTitle>
      <DialogContent>
        <p>
          {
            {
              end: !request.expectedStake
                ? "No new tasks will open. Existing deadlines and reviews still apply."
                : "No new tasks will open. " +
                  amount +
                  " stays reserved until open tasks are resolved. Existing deadlines and reviews still apply.",
              quit: !request.expectedStake
                ? "Open tasks will count as missed and open reviews will close. This cannot be undone."
                : "You will forfeit " +
                  amount +
                  " immediately. Open reviews will close. This cannot be undone.",
              archive:
                "Hide this goal from your list. Your history stays saved.",
              restore: "Return this goal to your list without restarting it.",
              delete: "This goal has no activity. Deleting it is permanent.",
            }[type]
          }
        </p>
        {needs && (
          <>
            <h3>Why are you finishing?</h3>
            <p className="muted">
              {friend
                ? "Your reasons and note will be shared with " + friend + "."
                : "Your explanation stays private."}
            </p>
            <div className="reason-list">
              {reasons.map((r) => (
                <FormControlLabel
                  key={r}
                  control={
                    <Checkbox
                      checked={list.includes(r)}
                      onChange={(_, on) =>
                        setList(on ? [...list, r] : list.filter((x) => x !== r))
                      }
                    />
                  }
                  label={r}
                />
              ))}
            </div>
            <TextField
              fullWidth
              multiline
              minRows={2}
              required={list.includes("Other")}
              label={
                list.includes("Other")
                  ? "Explain your reason"
                  : "Add a note (optional)"
              }
              value={note}
              onChange={(e) => setNote(e.target.value)}
              slotProps={{ htmlInput: { maxLength: 500 } }}
            />
            <Signature ink={ink} setInk={setInk} />
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </DialogContent>
      <DialogActions>
        <Button disabled={saving} onClick={close}>
          Go back
        </Button>
        <Button
          color={type === "quit" || type === "delete" ? "error" : "primary"}
          variant="contained"
          disabled={!valid || saving || !ready}
          onClick={async () => {
            setSaving(true);
            if (await submit({ ...request, ink, reasons: list, note })) close();
            else setSaving(false);
          }}
        >
          {labels[type]}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
