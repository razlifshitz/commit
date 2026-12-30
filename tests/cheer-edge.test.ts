import assert from "node:assert/strict";
import { fresh, applyCommand } from "../supabase/functions/_shared/beta.ts";
import { localDate } from "../supabase/functions/_shared/engine.ts";

// Run the production handler against an in-memory Auth/PostgREST transport.
Deno.test(
  "connected sessions receive only their own cheers on revision sync",
  async () => {
    const now = Date.UTC(2026, 11, 30, 8);
    const clock = Date.now;
    Date.now = () => now;
    const people = ["A", "B", "C"].map((name) => ({
      id: crypto.randomUUID(),
      name,
      revision: 0,
      snapshot: fresh(now),
      partner: null,
      friends: [] as string[],
    }));
    const [a, b, c] = people;
    a.friends = [b.id, c.id];
    b.friends = [a.id];
    c.friends = [a.id];
    const goal = crypto.randomUUID();
    b.snapshot = applyCommand(
      b.snapshot,
      {
        type: "create",
        id: goal,
        ink: [[1, 2, 30, 10, 45, 9]],
        draft: {
          title: "Gym",
          mode: "commitment",
          stake: 0,
          frequency: "Flexible weekly",
          weeklyTarget: 3,
          time: "23:59",
          date: localDate(now, b.snapshot.timezone),
          days: [],
          endDate: null,
          verification: "Self",
          strictness: "Strict",
          evidence: "Self verification",
          proof: "Check in",
          friend: "",
        },
      },
      now,
      null,
    );
    b.snapshot = applyCommand(
      b.snapshot,
      { type: "complete", id: b.snapshot.occurrences[0].id },
      now,
      null,
    );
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
      if (u.pathname.endsWith("commit_alerts")) return Response.json([]);
      if (u.pathname.endsWith("commit_groups")) return Response.json([]);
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
      const { version } = await call(b, { type: "sync" });
      const req = { type: "cheer", goal, recipient: b.id, win: now };
      await call(c, req, 400);
      await call(a, { ...req, win: now - 100 }, 400);
      await call(a, req);
      await call(a, req);
      assert.equal(a.revision, 1);
      const next = await call(b, { type: "sync", version });
      assert.notEqual(next.version, version);
      assert.equal(next.friends[0].cheers.length, 1);
      assert.equal(next.friends[0].cheers[0].goal, goal);
      assert.equal(
        (await call(b, { type: "sync", version: next.version })).unchanged,
        true,
      );
      assert.deepEqual((await call(c, { type: "sync" })).friends[0].cheers, []);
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
