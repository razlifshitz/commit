import {
  action,
  call,
  circle,
  db,
  goal,
  group,
  key,
  ok,
  raw,
  url,
  user,
} from "./stack.mjs";
import assert from "node:assert/strict";
import test from "node:test";
async function fixture(t) {
  const users = [];
  t.after(async () => {
    for (const u of users) ok(await db.auth.admin.deleteUser(u.id));
  });
  for (const name of ["Raz", "Nir", "Maya"]) {
    const u = await user(name);
    users.push(u);
    await call(u);
  }
  return users;
}
const op = (operation, peer) => ({ type: "friend", operation, peer: peer.id });
const request = (u) => op("request", u);
const accept = (u) => op("accept", u);
test("only mutual group members can request and only recipient can accept", async (t) => {
  const [a, b, c] = await fixture(t);
  await call(a, request(b), 400);
  const g = await circle(a, [b, c]);
  await call(a, request(a), 400);
  await call(a, op("unknown", b), 400);
  const before = await call(b);
  const sent = await call(a, request(b));
  assert.deepEqual(sent.social.outgoing, [b.id]);
  assert.deepEqual(sent.friends, []);
  const received = await call(b, { type: "sync", version: before.version });
  assert.deepEqual(received.social.incoming, [a.id]);
  assert.equal(received.friends.length, 0);
  assert(received.alerts.some((r) => r.key === "request:" + a.id));
  const other = await call(c);
  assert.deepEqual(other.social.incoming, []);
  assert.deepEqual(other.social.outgoing, []);
  await call(c, accept(a), 400);
  await call(a, accept(b), 400);
  await call(a, request(b), 400);
  await call(b, request(a), 400);
  const after = await call(b, accept(a));
  assert.equal(after.friends[0].id, a.id);
  assert.equal(after.social.incoming.length, 0);
  assert(!after.alerts.some((r) => r.key === "request:" + a.id));
  const sender = await call(a);
  assert.equal(sender.friends[0].id, b.id);
  assert(sender.alerts.some((r) => r.key === "friend:" + b.id));
  await call(b, accept(a), 400);
  await call(a, request(b), 400);
  const removed = await call(a, { type: "unfriend", member: b.id });
  assert.equal(removed.social.groups[0].id, g.id);
  assert.equal((await call(b)).friends.length, 0);
});
test("decline and cancellation preserve shared goals while withholding access to private goals", async (t) => {
  const [a, b, c] = await fixture(t);
  await circle(a, [b]);
  const privateGroup = await circle(a, [c], "Only us");
  const { proof } = await goal(a, privateGroup);
  await call(a, action(proof));
  await call(a, request(b));
  await call(b, op("cancel", a), 400);
  await call(a, op("decline", b), 400);
  await call(b, op("decline", a));
  assert.deepEqual((await call(a)).social.outgoing, []);
  await call(a, request(b));
  await call(a, op("cancel", b));
  await call(b, accept(a), 400);
  const hidden = await call(b);
  assert.equal(hidden.inbox.length, 0);
  assert.equal(hidden.social.groups.length, 1);
  assert.equal(hidden.social.groups[0].posts.length, 0);
  assert.equal(hidden.social.incoming.length, 0);
  await call(a, request(b));
  const friend = await call(b, accept(a));
  assert.equal(friend.friends[0].goals.length, 1);
  assert.equal(friend.inbox.length, 0);
});
test("pending requests expire on loss of the last shared group and cannot resurrect", async (t) => {
  const [a, b] = await fixture(t);
  const first = await circle(a, [b]);
  const next = await circle(a, [b], "Second");
  await call(a, request(b));
  await call(b, { type: "leaveGroup", group: first.id });
  assert.deepEqual((await call(b)).social.incoming, [a.id]);
  await call(a, {
    type: "deleteGroup",
    group: next.id,
    confirmation: "DELETE",
  });
  await circle(a, [b], "New");
  await call(b, accept(a), 400);
  assert.deepEqual((await call(a)).social.outgoing, []);
});
test("accepting an invitation clears an existing request", async (t) => {
  const [a, b] = await fixture(t);
  await circle(a, [b]);
  await call(a, request(b));
  const token = (await call(b, { type: "invite" })).invite;
  const connected = await call(a, { type: "accept", token });
  assert.deepEqual(connected.social.outgoing, []);
  assert.deepEqual((await call(b)).social.incoming, []);
});
test("concurrent requests have one winner, direct database writes are denied", async (t) => {
  const [a, b] = await fixture(t);
  await circle(a, [b]);
  const results = await Promise.all([raw(a, request(b)), raw(b, request(a))]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
  for (const path of ["commit_friend_requests", "rpc/commit_friend_action"]) {
    const res = await fetch(url + "/rest/v1/" + path, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: "Bearer " + a.token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(
        path.startsWith("rpc")
          ? { actor: b.id, peer: a.id, operation: "accept" }
          : { sender: b.id, recipient: a.id },
      ),
    });
    assert.equal(res.status, 403);
  }
});
