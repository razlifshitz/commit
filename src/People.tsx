import { useState } from "react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Popover,
} from "@mui/material";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Ellipsis,
  UserPlus,
  X,
} from "lucide-react";
import { type BetaData, useAccount } from "./cloud";
import { ConfirmChange } from "./Safety";
import { Partner } from "./Invitation";
import { duration } from "./duration";
import type { Person } from "../supabase/functions/_shared/social";
import "./people.css";

function mutual(data: BetaData, id: string) {
  return data.social?.groups.filter((g) =>
    g.members.some((m) => m.id === id)
  ) ?? [];
}
function Portrait({ person }: { person: Person }) {
  return (
    <span className="face">
      {person.avatar
        ? <img className="commit-photo" src={person.avatar} alt="" />
        : Array.from(person.name)[0]}
    </span>
  );
}
export function FriendAction({ person }: { person: Person }) {
  const { data, busy, send, error } = useAccount()!;
  const [open, show] = useState(false), [failed, fail] = useState(false);
  const [working, setWorking] = useState("");
  const incoming = data.social?.incoming?.includes(person.id);
  const outgoing = data.social?.outgoing?.includes(person.id);
  const action = outgoing ? "cancel" : incoming ? "accept" : "request";
  const title = outgoing
    ? "Cancel request"
    : incoming
    ? "Accept request"
    : "Send request";
  async function run(op: string) {
    fail(false);
    setWorking(op);
    if (await send({ type: "friend", peer: person.id, operation: op })) {
      show(false);
    } else fail(true);
    setWorking("");
  }
  return (
    <>
      <Button
        variant={incoming ? "contained" : "outlined"}
        onClick={() => {
          fail(false);
          show(true);
        }}
      >
        {outgoing ? "Requested" : incoming ? "Respond" : "Add friend"}
      </Button>
      <Dialog
        open={open}
        onClose={() => show(false)}
        aria-labelledby="friend-title"
        maxWidth="xs"
        fullWidth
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
        <DialogTitle id="friend-title">
          {outgoing
            ? "Cancel your request to "
            : incoming
            ? "Accept a friend request from "
            : "Add "}
          <bdi>{person.name}</bdi>
          {outgoing || incoming ? "?" : " as a friend?"}
        </DialogTitle>
        <DialogContent>
          {outgoing
            ? "You’ll still see each other’s shared group activity."
            : (
              <>
                As friends, you’ll both see each other’s goal titles, progress
                and streaks, including past goals. Your wallet stays private.
                Friendship alone doesn’t grant access to proof or make you a
                reviewer.
              </>
            )}
          {working && (
            <p role="status">
              {working === "request"
                ? "Sending…"
                : working === "decline"
                ? "Declining…"
                : working === "cancel"
                ? "Cancelling…"
                : "Accepting…"}
            </p>
          )}
          {failed && (
            <p role="alert">{error || "Refresh People and try again."}</p>
          )}
        </DialogContent>
        <DialogActions
          sx={{ p: 2, pt: 0, flexWrap: "wrap", gap: 1 }}
          disableSpacing
        >
          <Button autoFocus onClick={() => show(false)}>
            {outgoing ? "Keep request" : "Back"}
          </Button>
          {incoming && (
            <Button disabled={busy} onClick={() => run("decline")}>
              Decline
            </Button>
          )}
          <Button
            variant="contained"
            disabled={busy}
            onClick={() => run(action)}
          >
            {title}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export function PersonHeader(
  { person, friend, back, removed }: {
    person: Person;
    friend: boolean;
    back: () => void;
    removed: () => void;
  },
) {
  const { data } = useAccount()!;
  const [anchor, set] = useState<HTMLElement | null>(null);
  const groups = mutual(data, person.id);
  return (
    <div className="person-heading">
      <div className="soc-row">
        <Button onClick={back} startIcon={<ArrowLeft size={18} />}>Back</Button>
        {friend && (
          <IconButton
            aria-label="Friend options"
            aria-expanded={!!anchor}
            onClick={(e) => set(e.currentTarget)}
          >
            <Ellipsis />
          </IconButton>
        )}
        <Popover
          anchorEl={anchor}
          open={!!anchor}
          onClose={() => set(null)}
          anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
          transformOrigin={{ vertical: "top", horizontal: "right" }}
        >
          <ConfirmChange change={{ type: "unfriend", person }} done={removed} />
        </Popover>
      </div>
      <div className="identity-row">
        <Portrait person={person} />
        <div>
          <h2>
            <bdi>{person.name}</bdi>
          </h2>
          {friend
            ? (
              <span className="friend-label">
                <Check size={15} />Friends
              </span>
            )
            : <small>Group member</small>}
        </div>
        {!friend && <FriendAction person={person} />}
      </div>
      <div className="mutual">
        <small>Mutual groups · {groups.length}</small>
        {friend &&
          groups.map((g) => (
            <a key={g.id} href={"#reviews/group/" + g.id}>
              <bdi>{g.name}</bdi>
              <ChevronRight size={14} />
            </a>
          ))}
      </div>
    </div>
  );
}
export function People({ choose }: { choose: (id: string) => void }) {
  const { data } = useAccount()!;
  const { me, groups, incoming = [] } = data.social!;
  const [invite, show] = useState(false);
  const members = [
    ...new Map(groups.flatMap((g) => g.members).map((m) => [m.id, m])).values(),
  ].filter((m) => m.id !== me && !data.friends.some((f) => f.id === m.id));
  const requests = members.filter((m) => incoming.includes(m.id));
  const others = members.filter((m) => !incoming.includes(m.id));
  function member(m: Person) {
    return (
      <div className="people-row" key={m.id}>
        <button onClick={() => choose("member/" + m.id)}>
          <Portrait person={m} />
          <span>
            <bdi>{m.name}</bdi>
            <small>{mutual(data, m.id).map((g) => g.name).join(" · ")}</small>
          </span>
          <ChevronRight size={16} style={{ flexShrink: 0 }} />
        </button>
        <FriendAction person={m} />
      </div>
    );
  }
  return (
    <div className="people-list">
      {!!requests.length && (
        <section>
          <h2>Friend requests · {requests.length}</h2>
          {requests.map(member)}
        </section>
      )}
      <section>
        <div className="soc-row">
          <h2>My friends · {data.friends.length}</h2>
          <Button
            variant="outlined"
            startIcon={<UserPlus size={16} />}
            onClick={() => show(true)}
          >
            Invite
          </Button>
        </div>
        <Dialog
          open={invite}
          onClose={() => show(false)}
          aria-label="Invite a friend"
          maxWidth="xs"
          fullWidth
        >
          <DialogActions>
            <IconButton
              aria-label="Close invitation"
              onClick={() => show(false)}
            >
              <X />
            </IconButton>
          </DialogActions>
          <DialogContent sx={{ p: 1, pt: 0 }}>
            <Partner expanded />
          </DialogContent>
        </Dialog>
        {data.friends.length === 0 && (
          <p>
            Invite someone you know or add a group member. Friends can see each
            other’s goal progress.
          </p>
        )}
        {data.friends.map((f) => (
          <div className="people-row" key={f.id}>
            <button onClick={() => choose(f.id)}>
              <Portrait person={f} />
              <span>
                <bdi>{f.name}</bdi>{" "}
                <span className="friend-label">
                  <Check size={14} />Friends
                </span>
                <small>
                  {f.goals.length} {f.goals.length === 1 ? "goal" : "goals"} ·
                  {" "}
                  {duration(f.streak?.current ?? 0)} streak
                </small>
              </span>
              <ChevronRight size={18} />
            </button>
          </div>
        ))}
      </section>
      {!!others.length && (
        <section>
          <h2>People in your groups · {others.length}</h2>
          <p>Group members only see what you share in your groups.</p>
          {others.map(member)}
        </section>
      )}
    </div>
  );
}
