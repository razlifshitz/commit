import { duration } from "./duration";
import { goalIcon } from "../supabase/functions/_shared/goalIcon";
import { icons } from "./goalIcons";
import { Button } from "@mui/material";
import { Flame, UserPlus, Flag, CheckCircle2, NotebookPen } from "lucide-react";
import { Cheers } from "./Momentum";
import { useAccount } from "./cloud";
import { Heart } from "lucide-react";
import type { BetaData } from "./cloud";
export function Friends({
  data,
  owner,
  choose,
}: {
  data: BetaData;
  owner: string;
  choose: (v: string) => void;
}) {
  const connection = useAccount()!;
  const friends = data.friends;
  const profile = friends.find((f) => f.id === owner);
  const pending = data.inbox.filter((r) => r.status === "pending");
  const events = friends
    .filter((f) => !owner || f.id === owner)
    .flatMap((f) =>
      f.goals.flatMap((g) => {
        const base = {
          recipient: f.id,
          goal: g.id,
          who: f.name,
          title: g.title,
          key: f.id + g.id,
        };
        const items = [
          {
            ...base,
            at: g.created,
            action: "started",
            Icon: NotebookPen,
            detail: "",
          },
        ];
        if (g.last)
          items.push({
            ...base,
            at: g.last,
            action: "completed a task for",
            Icon: CheckCircle2,
            detail: g.done + " completed · " + g.open + " open",
          });
        if (g.ending)
          items.push({
            ...base,
            at: g.ending.at,
            action: g.ending.quit
              ? "quit"
              : g.open
                ? "is wrapping up"
                : "ended",
            Icon: Flag,
            detail: [
              g.ending.reasons.join(", "),
              g.ending.note,
              g.open ? g.open + " still due" : "",
            ]
              .filter(Boolean)
              .join(" · "),
          });
        return items;
      }),
    )
    .sort((a, b) => b.at - a.at);
  return (
    <section className="friends">
      <div className="intro">
        <p className="eyebrow">ACCOUNTABILITY</p>
        <div className="friends-title">
          <h1>Friends.</h1>
          {friends.length > 0 && (
            <Button
              variant="outlined"
              startIcon={<UserPlus size={18} />}
              href="#profile"
            >
              Invite
            </Button>
          )}
        </div>
        <p>
          Open a friend’s profile to see their goals. Only selected reviewers
          can see proof and ending explanations.
        </p>
      </div>
      <Cheers all />
      {!!friends.length && (
        <>
          <div className="friends-title">
            <h2>Your friends · {friends.length}</h2>
            <Button onClick={() => choose("")} disabled={!owner}>
              Show all
            </Button>
          </div>
          <div className="friend-grid">
            {friends.map((f) => {
              const n = pending.filter((r) => r.ownerId === f.id).length;
              return (
                <button
                  className="person"
                  key={f.id}
                  aria-pressed={owner === f.id}
                  onClick={() => choose(owner === f.id ? "" : f.id)}
                >
                  <span>{f.name[0]}</span>
                  <div>
                    <b>
                      {f.name}
                      {friends.filter((x) => x.name === f.name).length > 1
                        ? " · " + f.id.slice(0, 5)
                        : ""}
                    </b>
                    <small>
                      {f.goals.length} goals ·{" "}
                      {f.goals.reduce((a, g) => a + g.done, 0)} completed tasks
                    </small>
                    {f.streak && (
                      <small>
                        Show-up streak · {duration(f.streak.current)}
                      </small>
                    )}
                  </div>
                  {n > 0 && <strong>{n} to review</strong>}
                </button>
              );
            })}
          </div>
          {profile && (
            <section aria-label="Friend profile">
              <div className="friends-title">
                <h2>{profile.name}’s goals</h2>
                <Button onClick={() => choose("")}>Close profile</Button>
              </div>
              {profile.streak && (
                <p className="friend-run">
                  <Flame size={19} /> Show-up streak ·{" "}
                  {duration(profile.streak.current)} · Best{" "}
                  {duration(profile.streak.best)}
                </p>
              )}
              <div className="friend-grid">
                {profile.goals.map((g) => {
                  const Icon = icons[goalIcon(g.title)];
                  const decided = g.done + g.missed;
                  return (
                    <article className="friend-goal" key={g.id}>
                      <div>
                        <Icon size={20} />
                        <b>{g.title}</b>
                      </div>
                      <small>
                        {g.frequency} ·{" "}
                        {g.ending
                          ? g.open
                            ? "Ending"
                            : "Ended"
                          : g.paused
                            ? "Paused"
                            : g.open
                              ? g.open + " open"
                              : "No open tasks"}
                      </small>
                      {g.streak && (
                        <small className="friend-run">
                          Streak · {duration(g.streak.current, g.frequency)} ·
                          Best {duration(g.streak.best, g.frequency)}
                        </small>
                      )}
                      {decided > 0 && (
                        <progress
                          aria-label="Success rate"
                          max={decided}
                          value={g.done}
                        />
                      )}
                      <small>
                        {g.done} completed · {g.missed} missed · {g.excused}{" "}
                        excused
                        {decided
                          ? " · " +
                            Math.round((100 * g.done) / decided) +
                            "% success"
                          : ""}
                      </small>
                      {g.ending && g.ending.reasons.length > 0 && (
                        <p>
                          {[...g.ending.reasons, g.ending.note]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
              {!profile.goals.length && <p className="muted">No goals yet.</p>}
            </section>
          )}
          <div className="friends-title">
            <h2>Latest activity</h2>
            {pending.length > 0 && (
              <Button
                onClick={() => {
                  choose("");
                  document.getElementById("pending-reviews")?.scrollIntoView();
                }}
              >
                Review ({pending.length}) ↓
              </Button>
            )}
          </div>
          <div className="activity">
            {!events.length && (
              <p className="muted">
                Your friends’ goal updates will appear here.
              </p>
            )}
            {events.map(({ Icon, ...e }) => (
              <article key={e.key + e.action}>
                <Icon size={20} />
                <div>
                  <b>{e.who}</b> {e.action} <b>{e.title}</b>
                  {e.detail && <p>{e.detail}</p>}
                  <small>
                    {new Date(e.at).toLocaleString("en-GB", {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: data.state.timezone,
                    })}
                  </small>
                  {Icon === CheckCircle2 &&
                    (() => {
                      const rows = (data.state.cheers ?? []).filter(
                        (c) => c.recipient === e.recipient,
                      );
                      const sent = rows.some(
                        (c) =>
                          c.goal === e.goal &&
                          c.win === e.at &&
                          data.state.lastNow - c.at < 30 * 86400000,
                      );
                      const limit =
                        rows.filter((c) => data.state.lastNow - c.at < 86400000)
                          .length >= 3;
                      return (
                        <Button
                          className="send-cheer"
                          startIcon={
                            <Heart
                              size={16}
                              fill={sent ? "currentColor" : "none"}
                            />
                          }
                          disabled={connection.busy || sent || limit}
                          onClick={() =>
                            connection.send({
                              type: "cheer",
                              recipient: e.recipient,
                              goal: e.goal,
                              win: e.at,
                            })
                          }
                        >
                          {sent
                            ? "Cheered"
                            : limit
                              ? "3 cheers sent in 24h"
                              : "Send cheer"}
                        </Button>
                      );
                    })()}
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
