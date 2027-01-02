import assert from "node:assert/strict";
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import { deliver } from "../../supabase/functions/commit/push.ts";
const [owner, key, mode] = Deno.args;
const url = Deno.env.get("SUPABASE_URL")!;
assert.equal(url, "http://127.0.0.1:54321");
const db = createClient(url, Deno.env.get("LOCAL_TEST_SERVICE")!);
let attempts = 0;
// Only the final hop to the phone provider is simulated.
webpush.sendNotification = async () => {
  attempts++;
  if (mode === "retry" && attempts === 1) throw Error("Temporary failure");
  return { statusCode: 201, headers: {}, body: "" };
};
const send = () => deliver(db, owner, Date.now(), undefined, key);
if (mode === "race") {
  await Promise.all([send(), send()]);
  assert.equal(attempts, 1);
} else {
  await send();
  await send();
  assert.equal(attempts, 1);
  const { error } = await db
    .from("commit_alerts")
    .update({ sending_until: new Date(0).toISOString() })
    .match({ owner, key, sent: false });
  assert.ifError(error);
  await send();
  assert.equal(attempts, 2);
}
