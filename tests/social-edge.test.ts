import assert from "node:assert/strict";
import { fresh, applyCommand } from "../supabase/functions/_shared/beta.ts";
import { localDate } from "../supabase/functions/_shared/engine.ts";

// Run the production handler against an in-memory Auth/PostgREST transport.
Deno.test(
  "group links, consent, private threads and first approval across four signed-in sessions",
  async () => {
    const now = Date.UTC(2026, 11, 30, 8);
    const clock = Date.now;
    Date.now = () => now;
    const people = ["A", "B", "C", "D"].map((name) => ({
      id: crypto.randomUUID(),
      name,
      revision: 0,
      snapshot: fresh(now),
      partner: null,
      friends: [] as string[],
    }));
    const [a, b, c, d] = people;

    const groups: import("../supabase/functions/_shared/social.ts").Group[] =
      [];
    const alerts: { owner: string; message: string }[] = [];
    const original = globalThis.fetch,
      serve = Deno.serve;
    const url = "https://example.invalid";
    const previous = [
      Deno.env.get("SUPABASE_URL"),
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
    ];
    Deno.env.set("SUPABASE_URL", url);
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test");
    let handler!: (req: Request) => Promise<Response>;
    Object.assign(Deno, {
      serve: (h: typeof handler) => {
        handler = h;
      },
    });
    globalThis.fetch = async (input, init) => {
      const req = new Request(input, init),
        u = new URL(req.url);
      assert.equal(u.origin, url);
      if (u.pathname === "/auth/v1/user")
        return Response.json({
          id: req.headers.get("authorization")!.slice(7),
          user_metadata: { name: "Test" },
          app_metadata: { provider: "google" },
          email_confirmed_at: "2026-01-01",
        });
      if (u.pathname.endsWith("commit_config"))
        return Response.json([{ value: { publicKey: "test" } }]);

      if (u.pathname.endsWith("commit_devices")) return Response.json([]);
      if (u.pathname.endsWith("commit_alerts")) {
        if (req.method === "POST") alerts.push(...[await req.json()].flat());
        return Response.json(
          alerts.filter((a) => u.searchParams.get("owner") === "eq." + a.owner),
        );
      }
      if (u.pathname.endsWith("commit_groups")) {
        if (req.method === "POST")
          groups.push({
            ...(await req.json()),
            id: crypto.randomUUID(),
            revision: 1,
          });
        const rows = groups.filter((g) =>
          ["members", "token", "id", "revision"].every((k) => {
            const val = u.searchParams.get(k);
            if (!val) return true;
            return k === "members"
              ? g.members.some((m) => val.includes(m))
              : val === "eq." + g[k as "id" | "revision" | "token"];
          }),
        );
        if (req.method === "PATCH" && rows.length)
          Object.assign(rows[0], await req.json());
        return Response.json(rows);
      }
      if(u.pathname.endsWith("commit_friend_requests"))return Response.json([]);
      assert(u.pathname.endsWith("commit_accounts"));
      if (req.method === "POST") return new Response(null, { status: 201 });
      const ids = u.searchParams.get("id")!;
      const rows = people.filter((p) => ids.includes(p.id));
      if (req.method === "PATCH") {
        assert.equal(u.searchParams.get("revision"), "eq." + rows[0].revision);
        Object.assign(rows[0], await req.json());
      }
      return Response.json(
        req.headers.get("accept")?.includes("object+json") ? rows[0] : rows,
      );
    };
    try {
      await import("../supabase/functions/commit/index.ts");
      const call = async (person: typeof a, body: object, status = 200) => {
        const response = await handler(
          new Request(url, {
            method: "POST",
            headers: { Authorization: "Bearer " + person.id },
            body: JSON.stringify(body),
          }),
        );
        const result = await response.json();
        assert.equal(response.status, status, result.error);
        return result;
      };

      const sync = { type: "sync" };
      const group = (action: string, fields = {}) => ({
        type: "group",
        action,
        ...fields,
      });
      const action = (command: object) => ({ type: "action", command });
      const created = await call(a, group("create", { name: "Run club" }));
      const first = created.social.groups[0],
        token = first.admin.token,
        g = first.id;
      const preview = await call(b, { ...sync, join: token });
      assert.equal(preview.social.preview.count, 1);
      assert.equal(preview.social.groups.length, 0);
      const request = group("join", { token });
      assert.equal((await call(b, request)).social.groups.length, 0);
      await call(b, group("accept", { group: g, member: b.id }), 400);
      await call(a, group("accept", { group: g, member: b.id }));
      await call(b, group("revoke", { group: g }), 400);
      await call(
        a,
        group("renew", { group: g, days: 1, max: 1, approval: false }),
      );
      await call(c, request, 400);
      const direct = group("join", { token: groups[0].token });
      assert.equal((await call(c, direct)).social.groups[0].admin, undefined);
      await call(d, direct, 400);
      const id = crypto.randomUUID();
      const create = {
        type: "create",
        id,
        reviewGroup: g,
        ink: [[1, 2, 30, 10, 45, 9]],
        draft: {
          title: "Morning run",
          frequency: "Flexible weekly",
          days: [],
          weeklyTarget: 3,
          date: localDate(now, a.snapshot.timezone),
          time: "23:59",
          endDate: null,
          stake: 10,
          mode: "stake",
          verification: "Friend",
          strictness: "Strict",
          evidence: "Written evidence",
          proof: "5 km",
        },
      };
      await call(d, action(create), 400);
      await call(a, action(create));
      const proof = {
        type: "proof",
        occurrence: a.snapshot.occurrences[0].id,
        id: crypto.randomUUID(),
        text: "5 km in 29:42",
        share: { groups: [g], metrics: { seconds: 1782, amount: 5.02 } },
      };
      await call(a, action(proof));
      const feed = await call(b, sync),
        post = feed.social.groups[0].posts[0];
      assert.equal(post.proof.text, proof.text);
      assert.equal(feed.inbox.length, 1);
      assert.equal(feed.friends.length, 0);
      assert.equal(feed.inbox[0].remainingReviewers, 2);
      assert.equal(
        feed.social.groups[0].members.find((m: { id: string }) => m.id === a.id)
          .goals.length,
        1,
      );
      const social = (act: string, more = {}) =>
        group(act, { group: g, post: post.key, ...more });
      await call(b, social("like", { on: true }));
      await call(c, social("comment", { text: "Great run" }));
      await call(b, social("reply", { to: a.id, text: "private message" }));
      await call(a, social("reply", { to: b.id, text: "private response" }));
      await call(b, social("reply", { to: c.id, text: "oops" }), 400);
      const snapshot = await call(a, sync);
      assert((await call(a, { ...sync, version: snapshot.version })).unchanged);
      const owner = snapshot.social.groups[0].posts[0];
      assert.deepEqual(owner.likes, [b.id]);
      assert.equal(owner.comments.length, 1);
      assert.equal(owner.replies.length, 2);
      await call(
        c,
        social("reply", { to: a.id, text: "another private thread" }),
      );
      const updated = await call(a, { ...sync, version: snapshot.version });
      assert(!updated.unchanged);
      await call(a, group("seen", { group: g }));
      const read = await call(a, social("readThread", { to: b.id }));
      const messages = read.social.groups[0].posts[0].replies;
      assert(messages.find((m: { author: string }) => m.author === b.id).read);
      assert(!messages.find((m: { author: string }) => m.author === c.id).read);
      await call(
        c,
        social("like", { comment: owner.comments[0].id, on: true }),
      );
      assert.equal(
        (await call(a, sync)).social.groups[0].posts[0].comments[0].likes
          .length,
        1,
      );
      assert(!JSON.stringify(await call(c, sync)).includes("private message"));
      await call(
        a,
        group("renew", { group: g, days: 1, max: 0, approval: false }),
      );
      const late = await call(d, group("join", { token: groups[0].token }));
      assert.equal(late.inbox.length, 0);
      assert.equal(late.social.groups[0].posts.length, 0);
      await call(d, social("comment", { text: "hidden" }), 400);
      const accept = action({
        type: "review",
        ownerId: a.id,
        id: proof.id,
        kind: "proof",
        verdict: "accepted",
        feedback: "Good job",
      });
      await call(d, accept, 400);
      await call(a, accept, 400);
      await call(b, accept);
      await call(c, accept, 400);
      assert.equal(a.snapshot.occurrences[0].status, "completed");
      assert.equal(
        a.snapshot.ledger.filter((t) => t.kind === "release").length,
        1,
      );
      assert.equal(
        (await call(c, sync)).social.groups[0].posts[0].reviewer,
        "B",
      );
      await call(b,group("encourage",{group:g,to:a.id,goal:id}))
      await call(b,group("encourage",{group:g,to:a.id,goal:id}))
      assert.equal((await call(a,sync)).social.groups[0].cheers.length,1)
      assert.equal((await call(c,sync)).social.groups[0].cheers.length,0)
      await call(c,group("encourage",{group:g}))
      assert.equal((await call(d,sync)).social.groups[0].cheers.length,1)
      const nextProof={...proof,id:crypto.randomUUID(),occurrence:a.snapshot.occurrences[1].id}
      await call(a,action(nextProof))
      const second=(await call(d,sync)).inbox[0]
      assert.equal(second.remainingReviewers,3)
      await call(d,action({...accept.command,id:nextProof.id,verdict:"rejected"}))
      assert.equal(a.snapshot.evidence[1].status,"pending")
      await call(c,action({...accept.command,id:nextProof.id}))
      assert.equal(a.snapshot.evidence[1].status,"accepted")
      await call(a,group("renew",{group:g,days:1,max:-1,approval:false}),400)
      groups[0].details.expires=now-1
      assert.equal((await call(d,{...sync,join:groups[0].token})).social.preview,undefined)
      await call(a, group("revoke", { group: g }));
      assert.equal(groups[0].token, null);
    } finally {
      Date.now = clock;
      globalThis.fetch = original;
      Object.assign(Deno, { serve });
      ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"].forEach((k, i) =>
        previous[i] === undefined
          ? Deno.env.delete(k)
          : Deno.env.set(k, previous[i]!),
      );
    }
  },
);
