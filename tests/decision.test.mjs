import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { decisionMessage } from "../supabase/functions/_shared/decision.ts";

test("decision copy uses first name, outcome and goal without private evidence", () => {
  const row = {
    reviewer: "Nir Example",
    feedback: "private",
    status: "accepted",
    kind: "Photo evidence",
  };
  assert.equal(decisionMessage(row, "Gym"), "Nir approved your gym session.");
  assert.equal(
    decisionMessage({ ...row, status: "rejected" }, "Read"),
    "Nir declined your proof for “Read”.",
  );
  assert.equal(
    decisionMessage({ ...row, status: "approved", kind: "extension" }, "Study"),
    "Nir approved your extension request for “Study”.",
  );
  assert.equal(
    decisionMessage({ ...row, status: "approved", kind: "excuse" }, "Gym"),
    "Nir approved your excuse for “Gym”.",
  );
});
for (const active of [false, true])
  test(
    "review push targets the submission with an " +
      (active ? "open" : "absent") +
      " app window",
    async () => {
      const id = "40975668-5917-489f-8759-000000000000";
      const handlers = {},
        origin = "https://example.test";
      let notification,
        opened,
        focused = false;
      const tab = {
        url: origin + "/#reviews",
        navigate: async (url) => {
          opened = url;
          return tab;
        },
        focus: () => {
          focused = true;
        },
      };
      const self = {
        location: { origin },
        addEventListener: (name, handler) => (handlers[name] = handler),
        registration: {
          showNotification: async (_, opts) => (notification = opts),
        },
        clients: {
          matchAll: async () => (active ? [tab] : []),
          openWindow: async (url) => {
            opened = url;
          },
        },
      };
      vm.runInNewContext(readFileSync("public/sw.js", "utf8"), { self, URL });
      let done;
      const waitUntil = (p) => (done = p);
      handlers.push({
        waitUntil,
        data: {
          json: () => ({
            key: "decision:" + id,
            message: "Nir approved your gym session.",
          }),
        },
      });
      await done;
      handlers.notificationclick({
        waitUntil,
        notification: { ...notification, close() {} },
      });
      await done;
      assert.equal(opened, origin + "/#decision/" + id);
      assert.equal(focused, active);
      for (const key of [
        "plan-morning:2026-12-30",
        "plan-evening:2026-12-30",
        "friend:" + id,
        "ending:" + id + ":" + id + ":1",
        id + ":" + id,
        "reminder:" + id + ":" + id,
        id + ":2026-12-30:0:1000:30",
      ]) {
        handlers.push({
          waitUntil,
          data: { json: () => ({ key, message: "Update" }) },
        });
        await done;
        handlers.notificationclick({
          waitUntil,
          notification: { ...notification, close() {} },
        });
        await done;
        assert.equal(opened, origin + "/#alert/" + key);
      }
    },
  );

test("social push acknowledges display only after showNotification succeeds",async()=>{
 const handlers={}, calls=[]
 let fail=false
 const self={addEventListener:(type,handler)=>handlers[type]=handler,registration:{showNotification:async(_,opts)=>{if(fail)throw Error("blocked");calls.push(opts.data)}}}
 vm.runInNewContext(readFileSync("public/sw.js","utf8"),{self,fetch:async url=>calls.push(url)})
 const server="https://example.supabase.co",receipt=crypto.randomUUID()
 for(const kind of ["comment","commentLike","like","reply","join","joined","accept","reject","cheer","checkin"]){
 const key="social:"+crypto.randomUUID()+":"+kind+":"+crypto.randomUUID()
 let result
 const push=()=>handlers.push({data:{json:()=>({server,receipt,key})},waitUntil:p=>result=p})
 fail=false
 push()
 await result
 assert.deepEqual(calls.splice(0),["alert/"+key,server+"/functions/v1/commit?displayed="+receipt])
 fail=true
 push()
 await assert.rejects(result,/blocked/)
 assert.deepEqual(calls,[])
 }
})
