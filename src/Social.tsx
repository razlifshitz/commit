import { Identity } from "./Identity";
import {
  weekStart,
  localDate,
  addDays,
  goalViews,
  type GoalView,
} from "./engine";
import { useState, useEffect, useRef, type ReactNode } from "react";
import {
  Drawer,
  Snackbar,
  Button,
  TextField,
  Checkbox,
  FormControlLabel,
} from "@mui/material";
import {
  Heart,
  MessageCircle,
  Send,
  LockKeyhole,
  Check,
  Users,
  Plus,
  X,
  Link2,
  ChevronRight,
  ArrowLeft,
  Flame,
  Share2,
} from "lucide-react";
import { useAccount } from "./cloud";
import { Friends } from "./Friends";
import { ActivityCard } from "./Activity";
import { EvidencePhoto } from "./EvidencePhoto";
import { ReviewActions } from "./ReviewActions";
import type {
  Circle,
  FeedPost,
  Person,
} from "../supabase/functions/_shared/social";
import { goalIcon } from "../supabase/functions/_shared/goalIcon";
import { icons } from "./goalIcons";
import { streaks } from "../supabase/functions/_shared/streaks";

function Avatar({ who }: { who: Person }) {
  return (
    <span
      className="face"
      style={{
        background: ["#d8f878", "#ffbf97", "#c1d6fa", "#dcc8fc"][
          who.name.charCodeAt(0) % 4
        ],
      }}
    >
      {who.avatar?<img className="commit-photo" alt="" src={who.avatar}/>:Array.from(who.name)[0].toUpperCase()}
    </span>
  );
}
function Badge({ group: g }: { group: Circle }) {
  const kind = goalIcon(g.name),
    Icon = kind === "target" ? Users : icons[kind];
  return (
    <span className={"club-icon act-" + kind}>
      {g.avatar?<img className="commit-photo" alt="" src={g.avatar}/>:<Icon size={21} />}
    </span>
  );
}
function ago(at: number) {
  const mins = Math.max(0, Math.floor((Date.now() - at) / 60000));
  return mins < 1
    ? "Just now"
    : mins < 60
      ? mins + " min ago"
      : mins < 1440
        ? Math.floor(mins / 60) + "h ago"
        : new Date(at).toLocaleDateString(undefined, {
            day: "numeric",
            month: "short",
          });
}
function Invite({ g }: { g: Circle }) {
  const { send, busy } = useAccount()!,
    a = g.admin!;
  const [approval, change] = useState(a.approval),
    [max, limit] = useState(String(a.max)),
    [days, expire] = useState(7),
    [note, set] = useState("");
  const url = location.origin + "/?join=" + a.token;
  const invalid = !/^\d+$/.test(max) || Number(max) > 1000;
  const active =
    a.token && a.expires > Date.now() && (!a.max || a.uses < a.max);
  const act = async (action: string, member?: string) => {
    set("");
    if (
      await send({
        type: "group",
        group: g.id,
        action,
        approval,
        days,
        max: Number(max),
        member,
      })
    )
      set(
        action === "renew"
          ? "New link ready. Previous link disabled."
          : action === "revoke"
            ? "Link revoked."
            : "Request updated.",
      );
  };
  return (
    <div className="circle-form">
      <h3>Invite to {g.name}</h3>
      {a.requests.map((r) => (
        <div className="soc-row" key={r.id}>
          <Avatar who={r} />
          <b>{r.name}</b>
          <Button disabled={busy} onClick={() => act("accept", r.id)}>
            Accept
          </Button>
          <Button disabled={busy} onClick={() => act("reject", r.id)}>
            Decline
          </Button>
        </div>
      ))}
      {active ? (
        <>
          <p>
            {a.approval
              ? "Admin approval required"
              : "Anyone with the link can join"}{" "}
            · Expires {new Date(a.expires).toLocaleDateString()} · {a.uses}
            {a.max ? " of " + a.max : ""} uses
          </p>
          <input
            aria-label="Group invitation link"
            readOnly
            value={url}
            onFocus={(e) => e.target.select()}
          />
          <div className="soc-row">
            <Button
              variant="contained"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  set("Invitation copied.");
                } catch {
                  set("Select the link above to copy it.");
                }
              }}
            >
              Copy link
            </Button>
            {navigator.share !== undefined && (
              <Button
                startIcon={<Share2 />}
                onClick={() =>
                  navigator
                    .share({
                      title: g.name,
                      text: "Join " + g.name + " on Commit",
                      url,
                    })
                    .catch(() => set("Use Copy link to share it manually."))
                }
              >
                Share
              </Button>
            )}
            <Button disabled={busy} onClick={() => act("revoke")}>
              Revoke
            </Button>
          </div>
        </>
      ) : (
        <p>There’s no active link. Create one to invite more people.</p>
      )}
      <p role="status">{note}</p>
      <details open={!active}>
        <summary>
          {active ? "Replace link and change access" : "Link settings"}
        </summary>
        <div className="invite-options">
          <FormControlLabel
            label="Require admin approval"
            control={
              <Checkbox
                checked={approval}
                onChange={(e) => change(e.target.checked)}
              />
            }
          />
          <label>
            Expires after
            <select value={days} onChange={(e) => expire(+e.target.value)}>
              {[1, 7, 30].map((n) => (
                <option key={n} value={n}>
                  {n} days
                </option>
              ))}
            </select>
          </label>
          <label>
            Maximum uses (0 for unlimited)
            <input
              type="number"
              min="0"
              max="1000"
              aria-invalid={invalid}
              aria-describedby="limit-note"
              value={max}
              onChange={(e) => limit(e.target.value)}
            />
          </label>
          <small id="limit-note" role={invalid ? "alert" : undefined}>
            {invalid
              ? "Use a whole number from 0 to 1,000."
              : "Each join or request uses one place."}
          </small>
          <Button
            disabled={busy || invalid}
            variant="outlined"
            onClick={() => act("renew")}
          >
            {active ? "Disable old link and replace" : "Create link"}
          </Button>
        </div>
      </details>
    </div>
  );
}
export function SocialProfile() {
  const { data } = useAccount()!,
    groups = data.social?.groups ?? [];
  return (
    <section className="social profile-social">
      <div className="soc-row">
        <Avatar who={{ name: data.name, id: "", avatar:data.state.avatar }} />
        <div>
          <h1>{data.name}</h1>
          <small>
            <Flame size={15} /> {streaks(data.state).personal.current} day
            streak · {data.state.timezone}
          </small>
        </div>
      </div>
      <Identity/>
      <div className="profile-links">
        {[
          [
            data.friends.length === 1 ? "Close friend" : "Close friends",
            data.friends.length,
            "people",
          ],
          [groups.length === 1 ? "Group" : "Groups", groups.length, "groups"],
          [
            "To review",
            data.inbox.filter((i) => i.status === "pending").length,
            "pending",
          ],
        ].map(([title, n, path]) => (
          <a key={path} href={"#reviews/" + path}>
            <b>{n}</b>
            {title}
          </a>
        ))}
      </div>
      {groups.map((g) => (
        <a key={g.id} className="club-row" href={"#reviews/group/" + g.id}>
          <Badge group={g} />
          <b>{g.name}</b>
          <small>{g.members.length} members</small>
          <ChevronRight size={18} />
        </a>
      ))}
      <div className="soc-row">
        <Button href="#reviews/new" startIcon={<Plus />}>
          Create group
        </Button>
        <Button href="#reviews">Open feed</Button>
      </div>
    </section>
  );
}
type Layer = {
  kind: "fans" | "comments" | "private" | "review";
  key: string;
  group: string;
  peer?: string;
};
export function Social({
  route,
  children,
  owner,
  checkIn,
}: {
  checkIn: (goal: GoalView) => void;
  route: string;
  children: ReactNode;
  choose: (v: string) => void;
  owner: string;
}) {
  const { data, send, busy, error, socialDrafts: drafts } = useAccount()!,
    social = data.social!,
    { groups, me } = social;
  const [start, gid, focusKind, actor, postKey] = route.split("/");
  const tab =
    start === "pending"
      ? "Reviews"
      : start === "people" || owner
        ? "People"
        : start === "new" || start === "groups" || start === "invite"
          ? "Groups"
          : start === "replies"
            ? "Replies"
            : "Feed";
  const scope = start === "group" ? gid : "",
    [layer, open] = useState<Layer>(),
    person = start === "member" ? gid : "",
    invite = start === "invite" ? gid : "",
    creating = start === "new",
    [name, rename] = useState(""),
    [receipt, setReceipt] = useState("");
  const [failed, setFailed] = useState("");
  const [message, write] = useState("");
  const draftKey = (l: Layer) => [l.kind, l.group, l.key, l.peer].join("/");
  const [picking, pick] = useState(false);
  const available = goalViews(data.state).filter(
    (v) =>
      v.occurrence?.status === "active" &&
      v.occurrence.dueAt > data.state.lastNow &&
      !v.engineStatus.startsWith("Pending"),
  );
  const current = groups.find((g) => g.id === scope),
    admin = groups.find((g) => g.id === invite && g.admin);
  const posts = groups.flatMap((g) => g.posts).sort((a, b) => b.at - a.at);
  const group = (id: string) => groups.find((g) => g.id === id)!;
  const who = (id: string) =>
    groups.flatMap((g) => g.members).find((m) => m.id === id) ?? {
      name: "Member",
      id,
    };
  const personName = (id: string) => (id === me ? "You" : who(id).name);
  const check = posts.find(
    (p) => p.key === layer?.key && p.group === layer.group,
  );
  const review = (p: FeedPost) =>
    data.inbox.find(
      (r) =>
        r.ownerId === p.owner &&
        r.id === p.evidence &&
        r.kind === "proof" &&
        r.status === "pending",
    );
  const item = check && review(check);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (layer?.kind === "private")
      end.current?.scrollIntoView({ block: "nearest" });
  }, [layer, check?.replies.length]);
  function navigate(path: string) {
    const hash = "#reviews" + (path ? "/" + path : "");
    if (location.hash !== hash) {
      history.replaceState(
        { ...history.state, socialScroll: window.scrollY },
        "",
      );
      location.hash = hash;
      history.replaceState({ fromSocial: true }, "");
    }
  }
  useEffect(() => {
    const top = history.state?.socialScroll;
    if (top) requestAnimationFrame(() => window.scrollTo(0, top));
    if (start === "group" && current?.unread)
      void send({ type: "group", action: "seen", group: current.id });
  }, [route]);
  function jump(t: string, g = "") {
    navigate(
      g
        ? "group/" + g
        : t === "Feed"
          ? ""
          : t === "Reviews"
            ? "pending"
            : t.toLowerCase(),
    );
  }
  function profile(id: string) {
    navigate("member/" + id);
    open(undefined);
  }
  const act = async (p: FeedPost, action: string, params: object = {}) => {
    const key = layer ? draftKey(layer) : "";
    setFailed("");
    const ok = await send({
      type: "group",
      action,
      group: p.group,
      post: p.key,
      ...params,
    });
    if (!ok && key) setFailed(key);
    return ok;
  };
  function sheet(p: FeedPost, kind: Layer["kind"], peer?: string) {
    setFailed("");
    const next = { kind, key: p.key, group: p.group, peer };
    write(drafts.get(draftKey(next)) || "");
    open(next);
    if (
      kind === "private" &&
      p.replies.some((m) => m.author === peer && m.to === me && !m.read)
    )
      void act(p, "readThread", { to: peer });
  }
  const focused = current?.posts.find((p) => p.key === postKey);
  const openedKey = useRef("");
  useEffect(() => {
    if (!focused || openedKey.current === route) return;
    openedKey.current = route;
    if (
      focusKind === "private" &&
      focused.replies.some((m) => m.author === actor && m.to === me)
    )
      sheet(focused, "private", actor);
    else if (focusKind === "comments" || focusKind === "fans")
      sheet(focused, focusKind);
    else if (focusKind === "post")
      requestAnimationFrame(() =>
        document
          .getElementById("checkin-" + focused.key)
          ?.scrollIntoView({ block: "center" }),
      );
  }, [route, focused]);
  const threads = posts
    .flatMap((p) =>
      Array.from(
        new Set(p.replies.map((r) => (r.author === me ? r.to! : r.author))),
      ).map((peer) => ({
        p,
        peer,
        last: p.replies
          .filter((r) => r.author === peer || r.to === peer)
          .at(-1)!,
      })),
    )
    .sort((a, b) => b.last.at - a.last.at);
  const threadList = (
    <div className="social-block">
      <h3>Private replies</h3>
      {!threads.length && (
        <p>Reply privately to a check-in to start a conversation.</p>
      )}
      {threads.map(({ p, peer, last }) => (
        <button
          key={p.group + p.key + peer}
          className="club-row"
          onClick={() => sheet(p, "private", peer)}
        >
          <Avatar who={who(peer)} />
          <span>
            <b>
              {personName(peer)} · {p.title}
            </b>
            <small>
              {group(p.group).name} ·{" "}
              {new Date(p.at).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                timeZone: data.state.timezone,
              })}
            </small>
            <small>
              {personName(last.author)} · {last.text.slice(0, 65)}
            </small>
          </span>
          {last.author !== me && !last.read && <i className="unread" />}
        </button>
      ))}
    </div>
  );
  const directory = (
    <div className="social-block">
      <div className="soc-row">
        <h3>My groups</h3>
        <Button onClick={() => jump("People")}>
          Close friends · {data.friends.length}
        </Button>
      </div>
      {gid === "requested" && (
        <p role="status">
          Request sent. You’ll be notified when the admin accepts.
        </p>
      )}
      {gid === "created" && (
        <p role="status">Group created. Open it to invite friends.</p>
      )}
      {groups.map((g) => (
        <button
          className="club-row"
          key={g.id}
          onClick={() => jump("Feed", g.id)}
        >
          <Badge group={g} />
          <span>
            <b>{g.name}</b>
            <small>
              {g.members.length} members
              {g.admin?.requests.length
                ? " · " + g.admin.requests.length + " join requests"
                : ""}
            </small>
          </span>
          {g.unread > 0 ? <em>{g.unread}</em> : <ChevronRight size={17} />}
        </button>
      ))}
      {!groups.length && (
        <p>
          Create a group or open an invite link from a friend. You can cheer
          people on without sharing a goal.
        </p>
      )}
      <Button
        fullWidth
        variant="outlined"
        startIcon={<Plus />}
        onClick={() => {
          navigate("new");
        }}
      >
        Create group
      </Button>
    </div>
  );
  function card(p: FeedPost) {
    const liked = p.likes.includes(me),
      g = group(p.group);
    return (
      <article
        id={current ? "checkin-" + p.key : undefined}
        className="social-block feed-post"
        key={p.group + p.key}
      >
        <div className="soc-row">
          <button className="author" onClick={() => profile(p.owner)}>
            <Avatar who={who(p.owner)} />
            <span>
              {personName(p.owner)}
              <small>{ago(p.at)}</small>
            </span>
          </button>
          <button className="group-link" onClick={() => jump("Feed", g.id)}>
            {g.name}
          </button>
        </div>
        <h2>{p.title}</h2>
        {p.caption && <p dir="auto">{p.caption}</p>}
        <ActivityCard title={p.title} metrics={p.metrics} at={p.at} />
        {p.proof ? (
          <>
            {p.proof.photo && (
              <EvidencePhoto
                lazy
                photo={p.proof.photo}
                ownerId={p.owner === me ? undefined : p.owner}
              />
            )}{" "}
            {p.proof.text && <blockquote dir="auto">{p.proof.text}</blockquote>}
          </>
        ) : (
          <small>
            <LockKeyhole size={13} /> Group sees progress only
          </small>
        )}
        {review(p) ? (
          <div className="soc-row decision">
            <small>You can review proof</small>
            <Button variant="contained" onClick={() => sheet(p, "review")}>
              Review proof →
            </Button>
          </div>
        ) : (
          <div className="decision">
            {["accepted", "completed"].includes(p.status) ? (
              <>
                <Check size={17} />
                {p.reviewer
                  ? "Approved by " + p.reviewer
                  : p.status === "accepted"
                    ? "Approved"
                    : "Completed"}
              </>
            ) : p.status === "pending" ? (
              "Waiting for review"
            ) : (
              "Check-in shared"
            )}
          </div>
        )}
        <div className="social-actions">
          <button
            aria-label={liked ? "Unlike" : "Like"}
            aria-pressed={liked}
            disabled={busy}
            onClick={() => act(p, "like", { on: !liked })}
          >
            <Heart fill={liked ? "currentColor" : "none"} />
          </button>
          <button
            aria-label={"Liked by " + p.likes.length}
            onClick={() => sheet(p, "fans")}
          >
            {p.likes.length}
          </button>
          <button
            aria-label={"Comments · " + p.comments.length}
            onClick={() => sheet(p, "comments")}
          >
            <MessageCircle />
            {p.comments.length}
          </button>
          {p.owner !== me && (
            <button
              className="private-btn"
              onClick={() => sheet(p, "private", p.owner)}
            >
              <Send size={17} /> Private reply
            </button>
          )}
        </div>
        {[...p.comments]
          .sort((a, b) => b.likes.length - a.likes.length || b.at - a.at)
          .slice(0, 2)
          .map((c) => (
            <button
              key={c.id}
              className="snippet"
              onClick={() => sheet(p, "comments")}
            >
              <span>
                <b>{personName(c.author)}</b>{" "}
                {c.author === p.owner && (
                  <span className="post-author">Author</span>
                )}{" "}
                {c.text}
              </span>
            </button>
          ))}
        {p.comments.length > 2 && (
          <button className="all-comments" onClick={() => sheet(p, "comments")}>
            View all {p.comments.length} comments
          </button>
        )}
      </article>
    );
  }
  const today = localDate(data.state.lastNow, data.state.timezone),
    sunday = weekStart(today);
  const days = new Set(
    current?.posts
      .filter((p) => ["accepted", "completed"].includes(p.status))
      .map((p) => localDate(p.at, data.state.timezone))
      .filter((day) => weekStart(day) === sunday),
  );
  function encourage(g: Circle, to?: string, goal?: string) {
    const sent = g.cheers?.some(
      (c) =>
        c.week === sunday &&
        c.author === me &&
        c.recipient === to &&
        c.goal === goal,
    );
    return (
      <Button
        className="cheer-action"
        disabled={sent || busy}
        startIcon={<Heart size={16} fill={sent ? "currentColor" : "none"} />}
        onClick={() =>
          send({ type: "group", action: "encourage", group: g.id, to, goal })
        }
      >
        {sent
          ? "Cheered this week"
          : to
            ? "You’ve got this"
            : "Cheer the group"}
      </Button>
    );
  }
  const visible = current ? current.posts : posts;
  const peer = layer?.peer;
  const content = person ? (
    <div className="social-block">
      <button
        onClick={() =>
          history.state?.fromSocial ? history.back() : jump("Feed")
        }
      >
        <ArrowLeft /> Back
      </button>
      <div className="soc-row">
        <Avatar who={who(person)} />
        <h2>{personName(person)}</h2>
      </div>
      {groups
        .filter((g) => g.members.some((m) => m.id === person))
        .map((g) => {
          const m = g.members.find((m) => m.id === person)!;
          return (
            <section key={g.id}>
              <button className="group-link" onClick={() => jump("Feed", g.id)}>
                {g.name} <ChevronRight size={16} />
              </button>
              {!m.goals.length && <p>No goals shared here yet.</p>}
              {m.goals.map((goal) => (
                <div key={goal.id} className="goal-week">
                  <b>{goal.title}</b>
                  <small>
                    {goal.ended
                      ? "Ended"
                      : goal.done + " / " + goal.target + " this week"}{" "}
                    · {goal.streak} {goal.weekly ? "week" : "task"} streak
                  </small>
                  <progress
                    max={goal.target}
                    value={goal.done}
                    aria-label={goal.title}
                  />
                  {person !== me &&
                    !goal.ended &&
                    goal.done < goal.target &&
                    encourage(g, person, goal.id)}
                </div>
              ))}
            </section>
          );
        })}
      {data.friends.some((f) => f.id === person) && (
        <Button
          onClick={() => {
            navigate(person);
          }}
        >
          See full friend profile
        </Button>
      )}
      <h3>Recent check-ins</h3>
      {posts
        .filter((p) => p.owner === person)
        .slice(0, 5)
        .map((p) => (
          <button
            className="club-row"
            key={p.key + p.group}
            onClick={() => sheet(p, "comments")}
          >
            {p.title} · {group(p.group).name}
            <small>{ago(p.at)}</small>
          </button>
        ))}
    </div>
  ) : admin ? (
    <>
      <button onClick={() => jump("Feed", admin.id)}>
        <ArrowLeft /> {admin.name}
      </button>
      <Invite g={admin} key={admin.id} />
    </>
  ) : creating ? (
    <form
      className="circle-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await send({ type: "group", action: "create", name })) {
          rename("");
          navigate("groups/created");
        }
      }}
    >
      <h3>Create group</h3>
      <TextField
        autoFocus
        label="Group name"
        required
        value={name}
        onChange={(e) => rename(e.target.value)}
        slotProps={{ htmlInput: { maxLength: 48 } }}
      />
      <p>
        Start with just you. New members will need your approval by default.
      </p>
      <Button disabled={busy || !name.trim()} type="submit" variant="contained">
        Create group
      </Button>
      <Button onClick={() => jump("Groups")}>Cancel</Button>
    </form>
  ) : tab === "Groups" ? (
    directory
  ) : tab === "Replies" ? (
    threadList
  ) : tab === "Reviews" ? (
    children
  ) : tab === "People" ? (
    <Friends
      data={data}
      owner={owner}
      choose={(id) => navigate(id || "people")}
    />
  ) : (
    <>
      <div className="filters">
        {[{ id: "", name: "All" }, ...groups].map((g) => (
          <button
            key={g.id}
            aria-pressed={scope === g.id}
            onClick={() => jump("Feed", g.id)}
          >
            {g.name}
          </button>
        ))}
      </div>
      {current && (
        <section className="social-block">
          <div className="soc-row">
            <Badge group={current} />
            <h2 className="club-heading">{current.name}</h2>
          </div>
          <div className="soc-row">
            <Identity key={current.id} group={current}/>
            {current.admin && (
              <Button
                onClick={() => navigate("invite/" + current.id)}
                startIcon={<Link2 />}
              >
                Invite
                {current.admin.requests.length
                  ? " (" + current.admin.requests.length + ")"
                  : ""}
              </Button>
            )}
          </div>
          <div className="filters">
            {current.members.map((m) => (
              <button key={m.id} onClick={() => profile(m.id)}>
                <Avatar who={m} />
                {personName(m.id)}
              </button>
            ))}
          </div>
          <div
            className="week-strip"
            aria-label="Days with at least one completed check-in"
          >
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, i) => {
              const date = addDays(sunday, i);
              return (
                <div
                  key={day}
                  aria-current={date === today ? "date" : undefined}
                >
                  {day}
                  <span className={days.has(date) ? "won" : ""}>
                    {days.has(date) ? (
                      <Check size={16} aria-label="Completed" />
                    ) : (
                      "·"
                    )}
                  </span>
                </div>
              );
            })}
          </div>
          <details className="group-week">
            <summary>
              Weekly recap · {days.size} {days.size === 1 ? "day" : "days"} with
              completed posts
            </summary>
            <small>
              The strip counts days with completed group posts. Below is each
              member’s overall progress on shared goals.
            </small>
            {current.members.map((m) => (
              <button
                key={m.id}
                className="club-row"
                onClick={() => profile(m.id)}
              >
                <Avatar who={m} />
                <span>
                  <b>{personName(m.id)}</b>
                  <small>
                    {m.goals.length
                      ? m.goals
                          .map((g) => g.title + " " + g.done + "/" + g.target)
                          .join(" · ")
                      : "Here to cheer you on"}
                  </small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
            {current.cheers
              ?.filter((c) => c.week === sunday && c.author !== me)
              .map((c) => (
                <p key={c.author + (c.goal || "")}>
                  {personName(c.author)} cheered{" "}
                  {c.recipient ? "you" : "everyone"} on!
                </p>
              ))}
            {current.members.length > 1 && encourage(current)}
          </details>
          <details>
            <summary>My shared goals</summary>
            {data.state.goals
              .filter((g) => !g.archived && !g.ending)
              .map((g) => (
                <div key={g.id}>
                  <FormControlLabel
                    label={g.title}
                    control={
                      <Checkbox
                        disabled={busy || g.reviewGroup === current.id}
                        checked={!!g.sharedGroups?.includes(current.id)}
                        onChange={(_, on) =>
                          send({
                            type: "sharing",
                            goal: g.id,
                            groups: on
                              ? [...(g.sharedGroups ?? []), current.id]
                              : g.sharedGroups?.filter((i) => i !== current.id),
                          })
                        }
                      />
                    }
                  />
                </div>
              ))}
            <p>
              Changes apply to your profile and future check-ins. Existing posts
              stay in the group.
            </p>
            <Button href="#create">New goal</Button>
          </details>
        </section>
      )}
      {!visible.length && (
        <div className="social-block">
          <h3>
            {groups.length ? "No check-ins here yet." : "Who’s in your corner?"}
          </h3>
          <p>
            {groups.length
              ? "Complete a goal and choose this group when you check in."
              : "Bring friends together around the goals each of you chooses."}
          </p>
          <Button onClick={() => jump("Groups")}>My groups</Button>
          <Button onClick={() => jump("People")}>View friends</Button>
        </div>
      )}
      {postKey && !focused && (
        <p role="status">
          This check-in is no longer available.{" "}
          <Button onClick={() => jump("Feed", current?.id)}>
            Back to feed
          </Button>
        </p>
      )}
      {visible.map(card)}
    </>
  );
  return (
    <section className="social">
      <div className="soc-row social-title">
        <h1>Friends.</h1>
        <button
          aria-label="View friends"
          aria-pressed={tab === "People"}
          className="people-link"
          onClick={() => jump("People")}
        >
          <Users size={19} />
        </button>
        <Button
          variant="outlined"
          startIcon={<Plus />}
          onClick={() => pick(true)}
        >
          Check in
        </Button>
      </div>
      <div className="social-tabs">
        {["Feed", "Groups", "Replies", "Reviews"].map((t) => {
          const n =
            t === "Reviews"
              ? data.inbox.filter((i) => i.status === "pending").length
              : t === "Replies"
                ? threads.filter((x) => x.last.author !== me && !x.last.read)
                    .length
                : 0;
          return (
            <button key={t} aria-pressed={t === tab} onClick={() => jump(t)}>
              {t}
              {n > 0 && <em>{n}</em>}
            </button>
          );
        })}
      </div>
      <Snackbar
        open={!!receipt}
        message={receipt}
        anchorOrigin={{ horizontal: "center", vertical: "top" }}
        autoHideDuration={4200}
        onClose={() => setReceipt("")}
      />
      <div className="social-grid">
        <div>{content}</div>
        <aside>
          {tab !== "Groups" && directory}
          {tab !== "Replies" && threadList}
        </aside>
      </div>
      <Drawer
        anchor="bottom"
        open={picking}
        onClose={() => pick(false)}
        slotProps={{
          paper: {
            className: "social social-sheet",
            role: "dialog",
            "aria-label": "Check in",
          },
        }}
      >
        <div className="soc-handle" />
        <div className="sheet-top">
          <h3>Check in</h3>
          <button aria-label="Close" onClick={() => pick(false)}>
            <X />
          </button>
        </div>
        <div className="sheet-body">
          {available.length ? (
            <p>Choose a goal, then select who sees your check-in.</p>
          ) : (
            <p>
              You have no open tasks to check in for. Start a goal or visit
              Today for your next deadline.
            </p>
          )}
          {available.map((v) => {
            const Icon = icons[v.icon];
            return (
              <button
                className="club-row"
                key={v.id}
                onClick={() => {
                  pick(false);
                  checkIn(v);
                }}
              >
                <Icon />
                <b>{v.title}</b>
                <small>{v.due}</small>
                <ChevronRight />
              </button>
            );
          })}
          <Button href="#create">New goal</Button>
          <Button href="#today">Today</Button>
        </div>
      </Drawer>
      <Drawer
        anchor="bottom"
        open={!!check}
        onClose={() => open(undefined)}
        slotProps={{
          paper: {
            className: "social social-sheet",
            role: "dialog",
            "aria-label": layer?.kind,
          },
        }}
      >
        {check && layer && (
          <>
            <div className="soc-handle" />
            <div className="sheet-top">
              <h3>
                {layer.kind === "comments"
                  ? "Comments · " + check.comments.length
                  : layer.kind === "fans"
                    ? "Liked by · " + check.likes.length
                    : peer
                      ? personName(peer) + " · Private"
                      : "Review proof"}
              </h3>
              <button aria-label="Close" onClick={() => open(undefined)}>
                <X />
              </button>
            </div>
            <small className="audience">
              {personName(check.owner)} · {check.title} ·{" "}
              {group(check.group).name}
            </small>
            {failed === draftKey(layer) && (
              <p role="alert">
                {error || "Couldn’t save this change. Please retry."}
                {error?.includes("changed") && (
                  <Button onClick={() => send({ type: "sync" })}>
                    Refresh group
                  </Button>
                )}
              </p>
            )}
            <div className="sheet-body">
              {layer.kind === "fans" ? (
                check.likes.length ? (
                  check.likes.map((id) => (
                    <button
                      key={id}
                      className="club-row"
                      onClick={() => profile(id)}
                    >
                      <Avatar who={who(id)} />
                      <b>{personName(id)}</b>
                      <ChevronRight />
                    </button>
                  ))
                ) : (
                  <p>No likes yet.</p>
                )
              ) : layer.kind === "review" ? (
                item ? (
                  <>
                    <p>{item.proof}</p>
                    <ActivityCard title={item.title} metrics={check.metrics} />
                    {item.photo && (
                      <EvidencePhoto
                        ownerId={item.ownerId}
                        photo={item.photo}
                      />
                    )}
                    <blockquote>{item.text}</blockquote>
                    <ReviewActions
                      item={item}
                      done={(msg) => {
                        open(undefined);
                        setReceipt(msg);
                      }}
                    />
                  </>
                ) : (
                  <p>This review is closed.</p>
                )
              ) : peer ? (
                <>
                  <blockquote>
                    <b>{check.title}</b>
                    <br />
                    {check.caption}
                    <small>
                      <LockKeyhole size={14} /> Only you and {personName(peer)}
                    </small>
                  </blockquote>
                  {check.replies
                    .filter((m) => m.to === peer || m.author === peer)
                    .map((m) => (
                      <div
                        key={m.id}
                        className={
                          "bubble-text " + (m.author === me ? "mine" : "")
                        }
                      >
                        <small>
                          {personName(m.author)} · {ago(m.at)}
                        </small>
                        <div dir="auto">{m.text}</div>
                      </div>
                    ))}
                  <div ref={end} />
                </>
              ) : (
                <>
                  {!check.comments.length && <p>Start the conversation.</p>}
                  {check.comments.map((c) => (
                    <div className="comment-row" key={c.id}>
                      <button
                        onClick={() => profile(c.author)}
                        aria-label={personName(c.author)}
                      >
                        <Avatar who={who(c.author)} />
                      </button>
                      <div>
                        <div className="comment-meta">
                          <b dir="auto">{personName(c.author)}</b>
                          {c.author === check.owner && (
                            <span className="post-author">Author</span>
                          )}
                          <small>{ago(c.at)}</small>
                        </div>
                        <div dir="auto">{c.text}</div>
                      </div>
                      <button
                        disabled={busy}
                        aria-label={
                          (c.likes.includes(me) ? "Unlike" : "Like") +
                          " comment by " +
                          personName(c.author)
                        }
                        aria-pressed={c.likes.includes(me)}
                        onClick={() =>
                          act(check, "like", {
                            comment: c.id,
                            on: !c.likes.includes(me),
                          })
                        }
                      >
                        <Heart
                          size={17}
                          fill={c.likes.includes(me) ? "currentColor" : "none"}
                        />
                        {c.likes.length}
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
            {(peer || layer.kind === "comments") && (
              <form
                className="soc-row composer"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!message.trim() || message.length > 500 || busy) return;
                  if (
                    await act(check, peer ? "reply" : "comment", {
                      text: message,
                      to: peer,
                    })
                  ) {
                    drafts.delete(draftKey(layer));
                    write("");
                    requestAnimationFrame(() => {
                      const box = document.querySelector(
                        ".social-sheet .sheet-body",
                      );
                      if (box) box.scrollTop = box.scrollHeight;
                    });
                  }
                }}
              >
                <div className="social-compose-field">
                  <textarea
                    rows={1}
                    ref={(field) => {
                      if (!field) return;
                      field.style.height = "auto";
                      field.style.height = field.scrollHeight + 2 + "px";
                    }}
                    dir="auto"
                    aria-invalid={message.length > 500}
                    aria-label={peer ? "Private reply" : "Add a comment"}
                    placeholder={
                      peer
                        ? "Reply privately…"
                        : "Comment in " + group(check.group).name + "…"
                    }
                    value={message}
                    onChange={(e) => {
                      drafts.set(draftKey(layer), e.target.value);
                      write(e.target.value);
                    }}
                    disabled={busy}
                  />
                  {message.length >= 440 && (
                    <small role="status">
                      {message.length > 500
                        ? "Remove " +
                          (message.length - 500) +
                          (message.length === 501
                            ? " character"
                            : " characters")
                        : 500 - message.length + " characters left"}
                    </small>
                  )}
                </div>
                <Button
                  disabled={!message.trim() || message.length > 500 || busy}
                  type="submit"
                >
                  {peer ? "Send" : "Post"}
                </Button>
              </form>
            )}
          </>
        )}
      </Drawer>
    </section>
  );
}
