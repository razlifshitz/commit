import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import assert from "node:assert/strict";
const status = JSON.parse(
  execFileSync("node_modules/.bin/supabase", ["status", "-o", "json"], {
    encoding: "utf8",
  }),
);
export const { API_URL: url, ANON_KEY: key } = status;
assert.equal(url, "http://127.0.0.1:54321", "Local Commit Supabase only");
const client = (k) =>
  createClient(url, k, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
export const serviceKey = status.SERVICE_ROLE_KEY;
export const db = client(serviceKey);
export function ok({ data, error }) {
  if (error) throw error;
  return data;
}
export async function user(name, google = true) {
  const email = crypto.randomUUID() + "@example.com",
    password = crypto.randomUUID();
  const { user } = ok(
    await db.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name },
    }),
  );
  try {
    if (google)
      ok(
        await db.auth.admin.updateUserById(user.id, {
          app_metadata: { provider: "google" },
        }),
      );
    const { session } = ok(
      await client(key).auth.signInWithPassword({ email, password }),
    );
    return {
      name,
      id: user.id,
      token: session.access_token,
      login: async () =>
        ok(await client(key).auth.signInWithPassword({ email, password }))
          .session,
    };
  } catch (e) {
    await db.auth.admin.deleteUser(user.id);
    throw e;
  }
}
export async function raw(u, body, headers = {}, method = "POST") {
  const res = await fetch(url + "/functions/v1/commit", {
    method,
    headers: {
      apikey: key,
      "Content-Type": "application/json",
      ...(u ? { Authorization: "Bearer " + u.token } : {}),
      ...headers,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  return { status: res.status, data };
}
export async function call(u, body = { type: "sync" }, status = 200) {
  const r = await raw(u, body);
  assert.equal(
    r.status,
    status,
    JSON.stringify([
      body.type,
      body.action,
      r.data.error ?? r.data.msg ?? r.data.message,
    ]),
  );
  return r.data;
}
export const group = (action, fields = {}) => ({
  type: "group",
  action,
  ...fields,
});
export const action = (command) => ({ type: "action", command });
export const uuid = () => crypto.randomUUID();
export async function circle(a, members, name = "Run club") {
  const g = (await call(a, group("create", { name }))).social.groups.find(
    (x) => x.name === name,
  );
  for (const m of members) {
    await call(m, group("join", { token: g.admin.token }));
    await call(a, group("accept", { group: g.id, member: m.id }));
  }
  return g;
}
export async function goal(a, g, photo = false, title = "Morning run") {
  const command = {
    type: "create",
    id: uuid(),
    reviewGroup: g.id,
    ink: [[1, 2, 30, 10, 45, 9]],
    draft: {
      title,
      frequency: "Flexible weekly",
      days: [],
      weeklyTarget: 3,
      date: new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Asia/Jerusalem",
      }).format(new Date()),
      time: "23:59",
      endDate: null,
      stake: 10,
      mode: "stake",
      verification: "Friend",
      strictness: "Strict",
      evidence: photo ? "Photo evidence" : "Written evidence",
      proof: "Record your session",
    },
  };
  const { state } = await call(a, action(command));
  const occurrence = state.occurrences.find((o) => o.goalId === command.id).id;
  return {
    create: command,
    proof: {
      type: "proof",
      occurrence,
      id: uuid(),
      text: "5 km in 29:42",
      share: { groups: [g.id], metrics: { seconds: 1782, amount: 5.02 } },
      ...(photo ? { photo: { id: uuid() } } : {}),
    },
  };
}
