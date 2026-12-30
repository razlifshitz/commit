// Check the hosting environment before Vite embeds any public values.
export function checkHosting(env) {
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (env.VERCEL_ENV === "production") {
    if (
      !/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url ?? "") ||
      !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key ?? "") ||
      env.VITE_LOCAL_DEMO === "true"
    ) {
      throw Error(
        "Production requires a Supabase URL and publishable key with demo mode disabled.",
      );
    }
  } else if (env.VERCEL_ENV === "preview") {
    if (url || key || env.VITE_LOCAL_DEMO !== "true") {
      throw Error(
        "Preview builds require demo mode with no Supabase connection.",
      );
    }
  }
}

checkHosting(process.env);
