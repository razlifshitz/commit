import { signal } from "./safety.ts";
import { decisionMessage } from "../_shared/decision.ts";
import { planningAlerts } from "../_shared/planning.ts";
import { type Command, reviewers } from "../_shared/beta.ts";
import webpush from "npm:web-push@3.6.7";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.121.0";
import type { EngineState } from "../_shared/engine.ts";
type Account = {
  id: string;
  name?: string;
  partner: string | null;
  snapshot: EngineState;
};
export async function notify(
  db: SupabaseClient,
  a: Account,
  now: number,
  testEndpoint?: string,
  action?:
    | Extract<Command, { type: "proof" | "exception" | "review" }>
    | { type: "end" | "quit"; id: string },
) {
  const s = a.snapshot;
  const events: { owner: string; key: string; message: string }[] = [];
  const add = (key: string, message: string, owner = a.id) =>
    events.push({ owner, key, message });
  if (testEndpoint) {
    // Test only the device that opted in, independently of queued alerts.
    await deliver(db, a.id, now, testEndpoint);
    return;
  }
  if (!action) {
    for (const alert of planningAlerts(s, now)) add(alert.key, alert.message);
    for (const o of s.occurrences) {
      const left = o.dueAt - now;
      if (
        o.status !== "active" ||
        left <= 0 ||
        left > 7200000 ||
        [...s.evidence, ...s.requests].some(
          (e) => e.occurrenceId === o.id && e.status === "pending",
        )
      ) {
        continue;
      }
      const soon = left <= 1800000;
      add(
        o.id + ":" + o.dueAt + ":" + (soon ? "30" : "120"),
        soon
          ? "A commitment is due in 30 minutes or less."
          : "A commitment is due within two hours.",
      );
    }
  }
  if (!action || action.type === "end" || action.type === "quit") {
    for (const goal of s.goals) {
      if (action && action.id !== goal.id) continue;
      if (goal.ending && now - goal.ending.at < DAY) {
        for (const reviewer of reviewers(goal, a.partner)) {
          add(
            "ending:" + a.id + ":" + goal.id + ":" + goal.ending.at,
            (a.name || "A friend") +
              " ended a goal. See their update in Friends.",
            reviewer,
          );
        }
      }
    }
  }
  for (const row of [...s.requests, ...s.evidence]) {
    if (action && action.id !== row.id) continue;
    // A partial decline leaves other reviewers pending. Don't ping them again.
    if (row.status === "pending") {
      if (action?.type === "review") continue;
      const goal = s.goals.find((g) => g.id === row.goalId)!;
      for (const reviewer of row.assigned ?? reviewers(goal, a.partner)) {
        if (row.declined?.includes(reviewer)) continue;
        add(
          a.id + ":" + row.id,
          (a.name || "Your friend") +
            ("kind" in row
              ? " requested an " + row.kind + "."
              : " sent proof for review."),
          reviewer,
        );
        if (!action && now - row.submittedAt >= 21600000) {
          add(
            "reminder:" + a.id + ":" + row.id,
            "Your friend is still waiting for your review.",
            reviewer,
          );
        }
      }
    } else if (
      (!action || action.type === "review") &&
      row.reviewedAt &&
      now - row.reviewedAt < DAY
    ) {
      const goal = s.goals.find((g) => g.id === row.goalId);
      if (goal) add("decision:" + row.id, decisionMessage(row, goal.title));
    }
  }
  if (events.length) {
    const { error } = await db
      .from("commit_alerts")
      .upsert(events, { onConflict: "owner,key", ignoreDuplicates: true });
    if (error) throw error;
    if (action) {
      await Promise.all(
        events.map(({ owner, key }) => deliver(db, owner, now, undefined, key)),
      );
    }
  }
}
export async function deliver(
  db: SupabaseClient,
  owner: string,
  now: number,
  testEndpoint?: string,
  eventKey?: string,
) {
  const registered = db.from("commit_devices").select().eq("owner", owner);
  const { data: devices, error: deviceError } =
    await (testEndpoint ? registered.eq("endpoint", testEndpoint) : registered);
  if (deviceError) throw deviceError;
  if (!devices?.length) {
    if (testEndpoint) throw Error("No subscribed device.");
    return;
  }
  const { data: keys } = await db
    .from("commit_config")
    .select("value")
    .eq("key", "vapid")
    .single();
  if (!keys?.value) {
    throw Error("Push setup unavailable.");
  }
  const query = testEndpoint
    ? {
      error: null,
      data: [
        {
          key: crypto.randomUUID(),
          message: "Notifications are on for Commit.",
        },
      ],
    }
    : (
      await db
        .from("commit_alerts")
        .select()
        .eq("owner", owner)
        .eq("sent", false)
        .gte("created", new Date(now - 900000).toISOString())
        .match(eventKey ? { key: eventKey } : {})
        .lte("sending_until", new Date(Date.now()).toISOString())
        .order("created").limit(40)
    );
  if (query.error) throw query.error;
  const pending = query.data;
  for (const event of pending || []) {
    const start = Date.now();
    const lease = new Date(start + 60000).toISOString();
    const accepted: string[] = event.accepted ?? [];
    const remaining = devices.filter((d) => !accepted.includes(d.device_id));
    const tickets = remaining.map(() => crypto.randomUUID());
    if (!testEndpoint) {
      const { data, error } = await db
        .from("commit_alerts")
        .update({
          sending_until: lease,
          receipts: [...(event.receipts ?? []), ...tickets],
        })
        .eq("owner", owner)
        .eq("key", event.key)
        .eq("sent", false)
        .lte("sending_until", new Date(start).toISOString())
        .select("key");
      if (error) throw error;
      if (!data?.length) continue;
    }
    let sent = false;
    let retry = false;
    for (const [i, device] of remaining.entries()) {
      try {
        await webpush.sendNotification(
          device.subscription,
          JSON.stringify({
            message: event.message,
            key: event.key,
            receipt: testEndpoint ? undefined : tickets[i],
            server: Deno.env.get("SUPABASE_URL"),
          }),
          {
            TTL: 600,
            urgency: eventKey ? "high" : "normal",
            timeout: 10000,
            vapidDetails: {
              subject: "https://" +
                new URL(Deno.env.get("SUPABASE_URL")!).hostname,
              publicKey: keys.value.publicKey,
              privateKey: keys.value.privateKey,
            },
          },
        );
        sent = true;
        accepted.push(device.device_id);
      } catch (err) {
        if (
          [404, 410].includes(
            Number((err as { statusCode?: number }).statusCode),
          )
        ) {
          const expired = await db
            .from("commit_devices")
            .delete()
            .eq("owner", owner)
            .eq("endpoint", device.endpoint);
          if (expired.error) retry = true;
          if (testEndpoint) throw Error("Push subscription expired.");
        } else retry = true;
      }
    }
    if (!testEndpoint) {
      if (retry) await signal(db, "push");
      const { error } = await db
        .from("commit_alerts")
        .update({ accepted, sent: !retry && accepted.length > 0 })
        .eq("owner", owner)
        .eq("key", event.key)
        .eq("sending_until", lease);
      if (error) throw error;
    } else if (!sent && testEndpoint) {
      throw Error("Test delivery failed. Please reconnect notifications.");
    }
  }
}
const DAY = 86400000;
export async function setupPush(db: SupabaseClient) {
  const { data } = await db
    .from("commit_config")
    .select("value")
    .eq("key", "vapid")
    .maybeSingle();
  if (data) return data.value.publicKey;
  const keys = webpush.generateVAPIDKeys();
  await db
    .from("commit_config")
    .upsert(
      { key: "vapid", value: keys },
      { onConflict: "key", ignoreDuplicates: true },
    );
  const stored = await db
    .from("commit_config")
    .select("value")
    .eq("key", "vapid")
    .single();
  return stored.data?.value?.publicKey;
}
