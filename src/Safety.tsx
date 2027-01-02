import { useState } from "react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
} from "@mui/material";
import { useAccount } from "./cloud";

type Person = { id: string; name: string };
type Change =
  | { type: "deleteAccount" }
  | { type: "unfriend"; person: Person }
  | {
    type: "leaveGroup" | "removeMember" | "deleteGroup";
    group: string;
    name: string;
    person?: Person;
    successor?: string;
    owner?: boolean;
  };

export function ConfirmChange(
  { change, done }: { change: Change; done?: () => void },
) {
  const { send, busy, error, data } = useAccount()!;
  const [open, setOpen] = useState(false),
    [confirmation, type] = useState(""),
    [failed, fail] = useState(false),
    [saving, save] = useState(false);
  const account = change.type === "deleteAccount";
  const destructive = account || change.type === "deleteGroup";
  const [label, title, detail] = change.type === "deleteAccount"
    ? [
      "Delete account",
      "Delete your Commit account?",
      "This permanently removes your goals, signatures, virtual wallet, proof, photos, messages and connections. Your groups pass to another member or close if empty. Other people may still have alerts or copies. You can’t undo this.",
    ]
    : change.type === "unfriend"
    ? [
      "Remove close friend",
      "Remove " + change.person.name + " as a close friend?",
      "You’ll both lose access to each other’s full profile and direct reviews. You’ll still see what you share in groups. To reconnect, send a new invite.",
    ]
    : change.type === "deleteGroup"
    ? [
      "Delete group",
      "Delete " + change.name + " for everyone?",
      "This permanently removes the group, its feed, comments and private replies for all members. Personal goal histories stay in each member’s account. You can’t undo this.",
    ]
    : change.type === "leaveGroup"
    ? [
      "Leave group",
      "Leave " + change.name + "?",
      "Your posts and replies here will disappear. You’ll lose access to this group and its reviews. " +
      (change.owner
        ? (change.successor
          ? change.successor + " will become admin."
          : "The empty group will close.")
        : "You can rejoin with a new invitation."),
    ]
    : [
      "Remove member",
      "Remove " + change.person?.name + " from " + change.name + "?",
      "They’ll lose access to this group and its reviews. Their posts and replies here will disappear. Other groups and close friendships stay the same.",
    ];
  const close = () => {
    if (!saving) setOpen(false);
  };
  async function confirm() {
    save(true);
    fail(false);
    const ok = await send({
      type: change.type,
      member: "person" in change ? change.person?.id : undefined,
      group: "group" in change ? change.group : undefined,
      confirmation,
      version: data.version,
    });
    save(false);
    if (ok) {
      setOpen(false);
      done?.();
    } else fail(true);
  }
  return (
    <>
      <Button
        color="error"
        sx={{ minHeight: 44, color: "#ff9991" }}
        aria-label={change.type === "removeMember"
          ? label + " " + change.person?.name
          : label}
        onClick={() => {
          type("");
          fail(false);
          setOpen(true);
        }}
      >
        {label}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        fullWidth
        maxWidth="xs"
        aria-labelledby="change-title"
        aria-describedby="change-effect"
        slotProps={{
          paper: {
            sx: {
              m: 2,
              width: "calc(100% - 32px)",
              overflowWrap: "anywhere",
              backgroundImage: "none",
            },
          },
        }}
      >
        <DialogTitle
          id="change-title"
          sx={{ fontWeight: 700, lineHeight: 1.25 }}
        >
          {title}
        </DialogTitle>
        <DialogContent>
          <div id="change-effect" style={{ lineHeight: 1.5 }}>
            {detail}
            <p>
              {account
                ? "If you’re the last required reviewer for someone else’s goal, it ends and their open stakes return to their wallet."
                : "Goals that lose their last required reviewer will end. Open stakes return to each goal owner without a penalty."}
            </p>
            {!account && (
              <p>
                Existing {change.type === "unfriend" ? "friend" : "group"}{" "}
                invite links will stop working.
              </p>
            )}
          </div>
          {destructive && (
            <TextField
              label="Type DELETE to confirm"
              fullWidth
              autoComplete="off"
              value={confirmation}
              onChange={(e) => type(e.target.value)}
              sx={{ mt: 1 }}
            />
          )}
          {failed && (
            <p role="alert">
              {error || "Couldn’t save. Refresh and try again."}
            </p>
          )}
        </DialogContent>
        <DialogActions
          sx={{ flexWrap: "wrap", gap: 1, p: 2, pt: 0 }}
          disableSpacing
        >
          <Button autoFocus disabled={saving} onClick={close}>Cancel</Button>
          <Button
            variant="contained"
            sx={{
              backgroundColor: "#bc3028",
              color: "#fff",
              "&:hover": { backgroundColor: "#a82720" },
              "&.Mui-disabled": {
                backgroundColor: "#363933",
                color: "#b6baae",
              },
            }}
            color="error"
            disabled={busy || saving ||
              (destructive && confirmation !== "DELETE")}
            onClick={confirm}
          >
            {saving ? "Saving…" : label}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
export function GroupSafety(
  { group }: {
    group: {
      name: string;
      id: string;
      members: Person[];
      owner: string;
      successor?: string;
    };
  },
) {
  const owner = group.owner === useAccount()!.data.social?.me;
  const others = group.members.filter((m) => m.id !== group.owner);
  return (
    <div className="membership">
      <ConfirmChange
        change={{
          type: "leaveGroup",
          group: group.id,
          name: group.name,
          owner,
          successor: others.find((m) => m.id === group.successor)?.name,
        }}
        done={() => location.hash = "reviews/groups"}
      />
      {owner && (
        <ConfirmChange
          change={{ type: "deleteGroup", group: group.id, name: group.name }}
          done={() => location.hash = "reviews/groups"}
        />
      )}
      {owner && others.length > 0 && <h3>Members</h3>}
      {owner &&
        others.map((person) => (
          <div
            key={person.id}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              overflowWrap: "anywhere",
            }}
          >
            <strong>{person.name}</strong>
            <ConfirmChange
              change={{
                type: "removeMember",
                person,
                group: group.id,
                name: group.name,
              }}
            />
          </div>
        ))}
    </div>
  );
}
