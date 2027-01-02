import assert from "node:assert/strict";
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import { deliver, notify } from "../supabase/functions/commit/push.ts";
import { fresh } from "../supabase/functions/_shared/beta.ts";

Deno.test("instant review delivery, competing workers, and scheduled recovery", async () => {
  const now = Date.now();
  const alerts: {
    owner: string;
    key: string;
    message: string;
    sent: boolean;
    sending_until: string;
  }[] = [];
  let multiple=false;
  const db = createClient("https://example.invalid", "test", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, opts) => {
        const req = new Request(input, opts);
        const url = new URL(req.url), p = url.searchParams;
        const owner = p.get("owner")?.slice(3);
        if (url.pathname.endsWith("/commit_devices")) {
          const endpoints=multiple?[owner,"second"]:[owner]
          return Response.json(endpoints.map(endpoint=>({device_id:endpoint,subscription:{endpoint}})));
        }
        if(url.pathname.endsWith("/commit_signal")){
          return new Response(null,{status:204})
        }
        if (url.pathname.endsWith("/commit_config")) {
          return Response.json({ value: {} });
        }
        assert(url.pathname.endsWith("/commit_alerts"));
        if (req.method === "POST") {
          for (const row of await req.json()) {
            if (
              !alerts.some((a) => a.key === row.key && a.owner === row.owner)
            ) alerts.push({ ...row, sent: false, sending_until: "" });
          }
          return new Response(null, { status: 201 });
        }
        const patch = req.method === "PATCH" ? await req.json() : null;
        const until = p.get("sending_until");
        const rows = alerts.filter((a) =>
          a.owner === owner &&
          (!p.has("key") || p.get("key") === "eq." + a.key) &&
          (!p.has("sent") || !a.sent) && (!until || (until.startsWith("lte.")
            ? a.sending_until <= until.slice(4)
            : until === "eq." + a.sending_until))
        );
        if (patch) { for (const row of rows) Object.assign(row, patch); }
        return Response.json(rows);
      },
    },
  });
  const snapshot = fresh(now);
  snapshot.goals.push(
    { id: "g", title: "Gym", verification: "Friend", reviewerIds: ["a", "b"] } as never,
  );
  const row = { id: "p", goalId: "g", status: "pending", submittedAt: now };
  snapshot.evidence.push(row as never);
  const account = { id: "owner", partner: "other", snapshot };
  const proof = {
    type: "proof" as const,
    id: "p",
    occurrence: "o",
    text: "done",
  };
  const sent: string[] = [];
  const original = webpush.sendNotification, env = Deno.env.get("SUPABASE_URL");
  Deno.env.set("SUPABASE_URL", "https://example.invalid");
  let fail = true;
  webpush.sendNotification = async (sub: { endpoint: string }) => {
    sent.push(sub.endpoint);
    if (fail && sub.endpoint === "b") throw Error("temporary failure");
  };
  try {
    await Promise.all([
      notify(db, account, now, undefined, proof),
      notify(db, account, now, undefined, proof),
    ]);
    assert.deepEqual(sent.sort(), ["a", "b"]);
    assert.equal(alerts.filter((a) => a.sent).length, 1);
    fail = false;
    await notify(db, account, now);
    for (const a of alerts) {
      a.sending_until = "";
      await deliver(db, a.owner, now + 300000);
    }
    assert.deepEqual(sent, ["a", "b", "b"]);
    const review = {
      type: "review" as const,
      kind: "proof" as const,
      id: "p",
      verdict: "accepted" as const,
      feedback: "",
    };
    await notify(db, account, now, undefined, review);
    assert.equal(sent.length, 3);
    Object.assign(row, { reviewedAt: now, status: "accepted", reviewer: "Nir Example" });
    await notify(db, account, now, undefined, review);
    assert.deepEqual(sent, ["a", "b", "b", "owner"]);
    assert.equal(alerts.find(a=>a.key==="decision:p")?.message, "Nir approved your gym session.");
    snapshot.requests.push(
      { ...row, id: "x", status: "pending", declined: ["a"] } as never,
    );
    await notify(db, account, now, undefined, {
      ...proof,
      id: "x",
      type: "exception",
    });
    assert.equal(sent.join(), "a,b,b,owner,b");
    multiple=true
    fail=true
    snapshot.evidence.push({...row,id:"multiple",status:"pending"} as never)
    await notify(db,account,now,undefined,{...proof,id:"multiple"})
    const partial=alerts.find(a=>a.key==="owner:multiple"&&a.owner==="b")!
    assert.equal(partial.sent,false)
    partial.sending_until=""
    fail=false
    const before=sent.length
    await deliver(db,"b",now+300000)
    assert.deepEqual(sent.slice(before),["b"])
    assert.equal(partial.sent,true)
  } finally {
    webpush.sendNotification = original;
    if (env === undefined) Deno.env.delete("SUPABASE_URL");
    else Deno.env.set("SUPABASE_URL", env);
  }
});
