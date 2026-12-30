import { test } from "node:test";
import assert from "node:assert/strict";
import { checkHosting } from "../scripts/check-hosting.mjs";

test("production requires public client config and excludes demo mode", () => {
  const prod = {
    VERCEL_ENV: "production",
    VITE_SUPABASE_URL: "https://example.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example",
  };
  checkHosting(prod);
  assert.throws(() => checkHosting({ ...prod, VITE_LOCAL_DEMO: "true" }));
  assert.throws(() =>
    checkHosting({ ...prod, VITE_SUPABASE_PUBLISHABLE_KEY: "server-only" }),
  );
  assert.throws(() => checkHosting({ ...prod, VITE_SUPABASE_URL: undefined }));
});

test("preview requires demo mode and excludes production settings", () => {
  const preview = { VERCEL_ENV: "preview", VITE_LOCAL_DEMO: "true" };
  checkHosting(preview);
  assert.throws(() =>
    checkHosting({
      ...preview,
      VITE_SUPABASE_URL: "https://example.supabase.co",
    }),
  );
  assert.throws(() =>
    checkHosting({ ...preview, VITE_SUPABASE_PUBLISHABLE_KEY: "example" }),
  );
  assert.throws(() => checkHosting({ VERCEL_ENV: "preview" }));
});
