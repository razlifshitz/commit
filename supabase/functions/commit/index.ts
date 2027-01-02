import { avatar } from "./avatar.ts";
import { cleanup, disconnect, signal } from "./safety.ts";
import {
  byToken,
  checkInAlerts,
  groupsFor,
  mutateGroup,
  socialAlerts,
} from "./groups.ts";
import {
  groupView,
  onlyGroup,
  recordSocial,
  roster,
  sharing,
} from "../_shared/social.ts";
import { streaks } from "../_shared/streaks.ts";
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import {
  applyCommand,
  checkId,
  cheer,
  type Command,
  DAY,
  decide,
  fresh,
  inbox,
  MAX_PHOTO,
  nextWake,
  progress,
  receivedCheers,
  selectedReviewers,
} from "../_shared/beta.ts";
import { assertState, type EngineState, reconcile } from "../_shared/engine.ts";
import { deliver, notify, setupPush } from "./push.ts";

const env = (k: string) => Deno.env.get(k) || "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});
const files = db.storage.from("commit-proof");
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Cache-Control": "no-store",
};
const json = (body: unknown, status = 200) =>
  Response.json(body, { headers, status });
type Account = {
  id: string;
  name: string;
  partner: string | null;
  friends: string[];
  invite: string | null;
  expires: string | null;
  revision: number;
  snapshot: EngineState;
};
const accounts = () => db.from("commit_accounts");
function ok<T>(r: { data: T; error: unknown }) {
  if (r.error) throw Error("Database unavailable. Please retry.");
  return r.data;
}
function version(revision: number, peers: { id: string; revision: number }[]) {
  return [
    revision,
    ...peers
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((p) => p.id + "@" + p.revision),
  ].join(":");
}
async function get(id: string): Promise<Account> {
  const a = ok(await accounts().select().eq("id", id).single()) as Account;
  assertState(a.snapshot);
  return a;
}
async function save(a: Account, next: EngineState) {
  next.revision = a.revision + 1;
  assertState(next);
  const changed = ok(
    await accounts()
      .update({
        wake_at: new Date().toISOString(),
        snapshot: next,
        revision: next.revision,
      })
      .eq("id", a.id)
      .eq("revision", a.revision)
      .select("id"),
  );
  if (!changed?.length) {
    throw Error("Data changed on another device. Refresh and try again.");
  }
  a.snapshot = next;
  a.revision = next.revision;
}
async function tick(a: Account, now: number) {
  const s = a.snapshot,
    n = reconcile(s, now);
  if (
    n.ledger.length !== s.ledger.length ||
    n.occurrences.length !== s.occurrences.length ||
    n.occurrences.some((o, i) => o.status !== s.occurrences[i].status) ||
    n.goals.some((g, i) => g.cursor !== s.goals[i].cursor)
  ) {
    await save(a, n);
  } else a.snapshot = n;
}
async function housekeeping(now: number) {
  const queue = ok(
    await db.from("commit_deletions").select("id").order("requested").limit(20),
  );
  for (const row of queue ?? []) await cleanup(db, row.id);
  let after = "";
  while (true) {
    const query = accounts()
      .select()
      .lte("wake_at", new Date(now).toISOString())
      .order("id")
      .limit(25);
    const rows = ok(await (after ? query.gt("id", after) : query)) as Account[];
    for (const a of rows) {
      try {
        await tick(a, now);
        const old = a.snapshot.evidence.filter(
          (e) =>
            e.photo &&
            !e.photo.expired &&
            e.status !== "pending" &&
            e.reviewedAt &&
            e.reviewedAt < now - 90 * DAY,
        );
        if (old.length) {
          const { error } = await files.remove(
            old.map((e) => a.id + "/" + e.photo!.id),
          );
          if (!error) {
            for (const e of old) e.photo!.expired = true;
            await save(a, a.snapshot);
          }
        }
        await notify(db, a, now);
        ok(
          await accounts()
            .update({ wake_at: nextWake(a.snapshot, now) })
            .eq("id", a.id)
            .eq("revision", a.revision),
        );
      } catch {
        await signal(db, "scheduled");
      }
    }
    if (rows.length < 25) break;
    after = rows[rows.length - 1].id;
  }
  const pending = ok(
    await db
      .from("commit_alerts")
      .select("owner")
      .eq("sent", false)
      .gte("created", new Date(now - 900000).toISOString()),
  );
  for (const owner of new Set((pending || []).map((r) => r.owner))) {
    await deliver(db, owner, now);
  }
  await db
    .from("commit_alerts")
    .delete()
    .lt("created", new Date(now - 30 * DAY).toISOString());
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method === "GET" && new URL(req.url).pathname.endsWith("/health")) {
    const { data, error } = await db.from("commit_health").select(
      "code,last_seen",
    );
    const healthy = !error && data?.some((r) =>
      r.code === "heartbeat" &&
      Date.parse(r.last_seen) > Date.now() - 20 * 60000
    ) && !data.some((r) =>
      r.code !== "heartbeat" && Date.parse(r.last_seen) > Date.now() - 3600000
    );
    return json({ healthy: !!healthy }, healthy ? 200 : 503);
  }
  if (req.method !== "POST") return json({ error: "POST required" }, 405);
  try {
    const now = Date.now();
    if (req.headers.has("x-commit-cron")) {
      const secret = ok(
        await db
          .from("commit_config")
          .select("value")
          .eq("key", "cron")
          .single(),
      );
      if (!secret?.value || req.headers.get("x-commit-cron") !== secret.value) {
        return json({ error: "Denied" }, 403);
      }
      await housekeeping(now);
      await signal(db, "heartbeat");
      return json({ ok: true });
    }
    const ticket = new URL(req.url).searchParams.get("displayed");
    if (ticket) {
      await db.rpc("commit_displayed", { ticket: checkId(ticket) });
      return json({ ok: true });
    }
    const token = req.headers.get("Authorization")?.replace(/^Bearer /, "");
    if (!token) return json({ error: "Please sign in." }, 401);
    const {
      data: { user },
      error,
    } = await db.auth.getUser(token);
    if (
      error ||
      !user?.email_confirmed_at ||
      user.app_metadata.provider !== "google"
    ) {
      return json({ error: "Sign in with Google to continue." }, 401);
    }
    const id = user.id;
    const body = await req.json();
    const { type } = body;
    if (type === "clientError") {
      await signal(db, "client");
      return json({ ok: true });
    }
    const cutoff = new Date(now - 30 * DAY).toISOString();
    async function alerts() {
      const rows = [];
      for (let start = 0;; start += 500) {
        const page = ok(
          await db
            .from("commit_alerts")
            .select("key,message,created,read_at")
            .eq("owner", id)
            .gte("created", cutoff)
            .order("created", { ascending: false })
            .order("key")
            .range(start, start + 499),
        ) ?? [];
        rows.push(...page);
        if (page.length < 500) return rows;
      }
    }
    if (type === "readAlerts") {
      const keys = body.keys;
      if (
        !Array.isArray(keys) ||
        !keys.length ||
        keys.length > 100 ||
        !keys.every(
          (k) => typeof k === "string" && /^[a-zA-Z0-9:_-]{1,250}$/.test(k),
        )
      ) {
        throw Error("Invalid alert selection.");
      }
      const update = db
        .from("commit_alerts")
        .update({
          read_at: body.unread === true ? null : new Date(now).toISOString(),
        })
        .eq("owner", id)
        .gte("created", cutoff)
        .in("key", keys);
      ok(await (body.unread === true ? update : update.is("read_at", null)));
      return json({ ok: true });
    }
    // Skip fetching proof, private conversations and snapshots for unchanged sessions.
    const groupVersion = (rows: { id: string; revision: number }[]) =>
      rows.map((g) => "@" + g.id + "-" + g.revision).join("");
    if (type === "sync" && body.version && !body.join && !body.token) {
      const [head, summary] = await Promise.all([
        accounts().select("revision,friends").eq("id", id).maybeSingle(),
        db
          .from("commit_groups")
          .select("id,revision,members")
          .contains("members", [id])
          .order("id"),
      ]);
      const record = ok(head),
        memberships = ok(summary) ?? [];
      if (record) {
        const ids = [
          ...new Set([
            ...record.friends,
            ...memberships.flatMap((g) => g.members),
          ]),
        ].filter((member) => member !== id);
        const versions = ids.length
          ? ok(await accounts().select("id,revision").in("id", ids).order("id"))
          : [];
        if (
          body.version ===
            version(record.revision, versions || []) + groupVersion(memberships)
        ) {
          return json({ unchanged: true, now, alerts: await alerts() });
        }
      }
    }
    let groups = await groupsFor(db, id);
    if (type === "sync") {
      const name = String(
        user.identities?.find((i) => i.provider === "google")?.identity_data
          ?.given_name ||
          user.user_metadata.name ||
          "Member",
      )
        .trim()
        .slice(0, 60) || "Member";
      ok(
        await accounts().upsert(
          { id, name, snapshot: fresh(now) },
          { onConflict: "id", ignoreDuplicates: true },
        ),
      );
    }
    let me = await get(id);
    if (type === "profilePhoto") {
      me.snapshot.avatar = avatar(body.avatar);
      await save(me, me.snapshot);
    }
    const removing = [
      "deleteGroup",
      "deleteAccount",
      "leaveGroup",
      "removeMember",
      "unfriend",
    ]
      .includes(type);
    if (removing) {
      if (
        body.version &&
        (String(body.version).split(/[:@]/)[0] !== String(me.revision) ||
          !String(body.version).endsWith(groupVersion(groups)))
      ) {
        throw Error("Your memberships changed. Refresh and try again.");
      }
      await disconnect(db, me, groups, body, now);
      if (type === "deleteAccount") return json({ deleted: true });
      me = await get(id);
      groups = await groupsFor(db, id);
    }
    if (type === "invite" || type === "revoke") {
      const invite = type === "invite" ? crypto.randomUUID() : null;
      ok(
        await accounts()
          .update({
            invite,
            expires: new Date(now + DAY).toISOString(),
            revision: me.revision + 1,
          })
          .eq("id", id)
          .eq("revision", me.revision)
          .select()
          .single(),
      );
      me = await get(id);
    } else if (type === "accept") {
      const { error } = await db.rpc("commit_pair", {
        member: id,
        token: checkId(body.token),
      });
      if (error) {
        throw Error(
          "Invite expired, already used, or account already connected.",
        );
      }
      me = await get(id);
    }
    if (type === "friend") {
      const peer = checkId(body.peer);
      const op = body.operation;
      if (!["request", "accept", "decline", "cancel"].includes(op)) {
        throw Error("Unknown friend action.");
      }
      const result = await db.rpc("commit_friend_action", {
        actor: id,
        peer,
        operation: op,
      });
      if (result.error) {
        throw Error(
          "That request is unavailable. Refresh People and try again.",
        );
      }
      if (op === "request" || op === "accept") {
        const key = (op === "request" ? "request:" : "friend:") + id;
        const push = deliver(db, peer, now, undefined, key).catch(() =>
          signal(db, "delivery")
        );
        const runtime = (globalThis as typeof globalThis & {
          EdgeRuntime?: { waitUntil(p: Promise<void>): void };
        }).EdgeRuntime;
        if (runtime) runtime.waitUntil(push);
        else await push;
      }
      me = await get(id);
    }
    if (type === "group") {
      await mutateGroup(db, me, body, now, groups);
      groups = await groupsFor(db, id);
    }
    if (type === "sharing") {
      const goal = me.snapshot.goals.find((g) => g.id === body.goal);
      if (!goal) throw Error("Goal unavailable.");
      const ids = sharing(groups, body.groups);
      if (goal.reviewGroup && !ids.includes(goal.reviewGroup)) {
        throw Error("The signed review group must stay selected.");
      }
      goal.sharedGroups = ids;
      await save(me, me.snapshot);
    }
    const peers = me.friends.length
      ? (ok(
        await accounts().select().in("id", me.friends).order("id"),
      ) as Account[])
      : [];
    if (peers.some((p) => !p.friends.includes(id))) {
      throw Error("Invalid connection.");
    }
    const missing = [
      ...new Set(
        groups.flatMap((g) => [
          ...g.members,
          ...(g.owner === id ? g.details.requests : []),
        ]),
      ),
    ].filter((m) => m !== id && !me.friends.includes(m));
    const extra = missing.length
      ? (ok(await accounts().select().in("id", missing)) as Account[])
      : [];
    const all = [me, ...peers, ...extra];
    const owners = all.filter(
      (p) =>
        p.id !== id &&
        (me.friends.includes(p.id) ||
          groups.some((g) => g.members.includes(p.id))),
    );
    const visible = (p: Account) =>
      inbox(p.snapshot, me.name, id, p.partner).filter((r) => {
        const row = (
          r.kind === "proof" ? p.snapshot.evidence : p.snapshot.requests
        ).find((e) => e.id === r.id)!;
        const group = p.snapshot.goals.find(
          (g) => g.id === row.goalId,
        )?.reviewGroup;
        return group
          ? groups.some((g) => g.id === group && g.members.includes(p.id))
          : me.friends.includes(p.id);
      });
    const project = () => groups.map((g) => groupView(g, all, id, now));
    if (type === "photo") {
      const pid = checkId(body.id);
      const owner = !body.ownerId && me.snapshot.evidence.some((e) =>
          e.photo?.id === pid
        )
        ? me
        : owners.find(
          (p) =>
            (!body.ownerId || p.id === body.ownerId) &&
            (visible(p).some((e) => e.photo?.id === pid) ||
              project().some((g) =>
                g.posts.some(
                  (post) =>
                    post.owner === p.id && post.proof?.photo?.id === pid,
                )
              )),
        );
      if (!owner) throw Error("Photo unavailable.");
      const link = ok(await files.createSignedUrl(owner.id + "/" + pid, 60));
      if (!link) throw Error("Photo unavailable.");
      // The CLI's Kong DNS name only resolves inside the Docker network.
      // Never derive the destination of a signed URL from a caller's headers.
      const signed = new URL(link.signedUrl);
      if (signed.origin === "http://kong:8000") {
        signed.host = "127.0.0.1:54321";
      }
      return json({ url: signed.href });
    }
    if (type === "subscribe" || type === "unsubscribe") {
      const sub = body.subscription;
      const u = new URL(sub.endpoint);
      if (
        u.protocol !== "https:" ||
        u.port ||
        u.username ||
        u.password ||
        !/^(fcm\.googleapis\.com|(?:[\w-]+\.)*push\.apple\.com|(?:[\w-]+\.)*push\.services\.mozilla\.com)$/
          .test(
            u.hostname,
          ) ||
        JSON.stringify(sub).length > 4096
      ) {
        throw Error("Unsupported push provider.");
      }
      if (type === "unsubscribe") {
        ok(
          await db
            .from("commit_devices")
            .delete()
            .eq("owner", id)
            .eq("endpoint", sub.endpoint),
        );
      } else {
        ok(
          await db
            .from("commit_devices")
            .upsert({ owner: id, endpoint: sub.endpoint, subscription: sub }),
        );
        await notify(db, me, now, sub.endpoint);
      }
    }
    if (type === "cheer") {
      const next = cheer(me, peers, body, now);
      if (next !== me.snapshot) {
        await save(me, next);
        await socialAlerts(db, now, [
          {
            owner: body.recipient,
            key: "cheer:" + id + ":" + crypto.randomUUID(),
            message: me.name + " cheered you on!",
          },
        ]);
      }
    } else if (type === "action") {
      const c: Command = body.command;
      const target = c.type === "review"
        ? owners.find(
          (p) =>
            p.id === c.ownerId &&
            visible(p).some(
              (r) =>
                r.id === c.id &&
                (r.kind === "proof" ? "proof" : "exception") === c.kind,
            ),
        )
        : me;
      const circle = c.type === "create" && c.reviewGroup
        ? onlyGroup(groups, c.reviewGroup)
        : null;
      const selected = circle
        ? roster(circle, id).map((id) => ({ id, name: circle.name }))
        : c.type === "create" &&
            (c.draft.verification === "Friend" ||
              c.draft.strictness !== "Strict")
        ? selectedReviewers(c.reviewerIds, peers)
        : [];
      if (!target) throw Error("Connect a friend first.");
      let bytes: Uint8Array | undefined,
        path = "";
      if (c.type === "proof" && c.photo) {
        if (typeof body.image !== "string" || body.image.length > 220000) {
          throw Error("Choose a smaller photo.");
        }
        bytes = Uint8Array.from(atob(body.image), (v) => v.charCodeAt(0));
        if (
          bytes.length > MAX_PHOTO ||
          bytes[0] !== 255 ||
          bytes[1] !== 216 ||
          bytes[2] !== 255 ||
          bytes.at(-2) !== 255 ||
          bytes.at(-1) !== 217
        ) {
          throw Error("Invalid JPEG.");
        }
        c.photo = {
          type: "image/jpeg",
          size: bytes.length,
          id: checkId(c.photo.id),
          name: "proof.jpg",
        };
        path = id + "/" + c.photo.id;
      }
      const next = c.type === "review"
        ? decide(target.snapshot, c, now, me, target.partner)
        : applyCommand(
          me.snapshot,
          c,
          now,
          circle?.name || selected.map((p) => p.name).join(", ") || null,
        );
      if (c.type === "create") {
        next.goals.at(-1)!.reviewerIds = selected.map((p) => p.id);
      }
      const replay = (c.type === "proof" &&
        me.snapshot.evidence.some((row) => row.id === c.id)) ||
        (c.type === "complete" &&
          me.snapshot.occurrences.some(
            (o) => o.id === c.id && o.status === "completed",
          ));
      if (c.type !== "review" && !replay) recordSocial(next, c, groups, id);
      let uploaded = false;
      if (
        bytes &&
        c.type === "proof" &&
        !target.snapshot.evidence.some((e) => e.photo?.id === c.photo?.id)
      ) {
        const { error } = await files.upload(path, bytes, {
          contentType: "image/jpeg",
          upsert: false,
        });
        if (error) {
          throw Error("Photo upload failed. Please select the photo again.");
        }
        uploaded = true;
      }
      try {
        await save(target, next);
      } catch (err) {
        // Only remove an upload on a confirmed revision conflict, never on an ambiguous timeout.
        if (
          uploaded &&
          err instanceof Error &&
          err.message.startsWith("Data changed")
        ) {
          await files.remove([path]);
        }
        throw err;
      }
      if (!replay && (c.type === "proof" || c.type === "complete")) {
        await checkInAlerts(db, me, groups, now, c.type + ":" + c.id).catch(
          () => signal(db, "enqueue"),
        );
      }
      if (
        c.type === "proof" ||
        c.type === "exception" ||
        c.type === "review" ||
        c.type === "quit" ||
        c.type === "end"
      ) {
        // Only committed actions can trigger alerts. The scheduled scan recovers
        // interrupted work without making the submission depend on a push provider.
        const work = notify(
          db,
          target,
          now,
          undefined,
          c.type === "end" || c.type === "quit"
            ? { type: c.type, id: c.id }
            : (c as Extract<
              Command,
              { type: "proof" | "exception" | "review" }
            >),
        ).catch(() => signal(db, "delivery"));
        const runtime = (
          globalThis as typeof globalThis & {
            EdgeRuntime?: { waitUntil(work: Promise<void>): void };
          }
        ).EdgeRuntime;
        if (runtime) runtime.waitUntil(work);
        else await work;
      }
    } else if (
      !removing && ![
        "profilePhoto",
        "friend",
        "sync",
        "group",
        "sharing",
        "accept",
        "invite",
        "revoke",
        "subscribe",
        "unsubscribe",
      ].includes(type)
    ) {
      throw Error("Unknown request.");
    }
    await tick(me, now);
    const inviter = body.token && type === "sync"
      ? ok(
        await accounts()
          .select("name")
          .eq("invite", checkId(body.token))
          .neq("id", id)
          .gt("expires", new Date().toISOString())
          .maybeSingle(),
      )
      : null;
    const preview = body.join && type === "sync"
      ? await byToken(db, body.join, now)
      : null;
    const requests = groups.length
      ? ok(
        await db.from("commit_friend_requests").select("sender,recipient").or(
          "sender.eq." + id + ",recipient.eq." + id,
        ),
      ) ?? []
      : [];
    return json({
      social: {
        incoming: requests.filter((r) => r.recipient === id).map((r) =>
          r.sender
        ),
        outgoing: requests.filter((r) => r.sender === id).map((r) =>
          r.recipient
        ),
        me: id,
        groups: project(),
        preview: preview
          ? {
            name: preview.name,
            count: preview.members.length,
            approval: preview.details.approval,
            joined: preview.members.includes(id),
            requested: preview.details.requests.includes(id),
          }
          : undefined,
      },
      alerts: await alerts(),
      vapid: await setupPush(db),
      state: me.snapshot,
      name: me.name,
      partner: peers[0]?.name || null,
      friends: peers.map((p) => {
        const runs = streaks(p.snapshot);
        return {
          name: p.name,
          id: p.id,
          avatar: p.snapshot.avatar,
          cheers: receivedCheers(p.snapshot, id, me.snapshot, now),
          streak: runs.personal,
          goals: progress(p.snapshot, id, p.partner, runs),
        };
      }),
      inbox: owners
        .flatMap((p) =>
          visible(p).map((r) => ({ ...r, ownerId: p.id, ownerName: p.name }))
        )
        .sort((a, b) => b.submittedAt - a.submittedAt),
      version: version(me.revision, owners) + groupVersion(groups),
      invite: me.expires && Date.parse(me.expires) > now ? me.invite : null,
      inviter: inviter?.name,
    });
  } catch (e) {
    if (
      !(e instanceof Error) || e instanceof TypeError ||
      /Database unavailable|Photo upload failed|Unable to load groups/.test(
        e.message,
      ) || req.headers.has("x-commit-cron")
    ) {
      await signal(db, "server");
      return json({ error: "Service unavailable. Please try again." }, 500);
    }
    return json(
      { error: e instanceof Error ? e.message : "Request failed." },
      400,
    );
  }
});
