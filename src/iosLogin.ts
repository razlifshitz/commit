import { googleReturn } from './googleLogin.ts';
export const appleMobile =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const marker = "commit-login-start";
const handoff = "commit-login-result";
// The opener may be suspended, so write directly to its own tab storage
// synchronously. A same-origin check is required before touching that window.
function deposit(storage: Storage, code: string) {
  const start = storage.getItem(marker);
  if (!start || Date.now() - Number(start) > 15 * 60_000) return false;
  const value = JSON.stringify({ start, code, expires: Date.now() + 240000 });
  storage.setItem(handoff, value);
  return storage.getItem(handoff) === value;
}
export function stageReturn(code: string) {
  try {
    const parent = window.opener;
    if (
      parent &&
      parent.location.origin === location.origin &&
      deposit(parent.sessionStorage, code)
    )
      return true;
  } catch {
    /* Cross-origin opener or a detached browsing context. */
  }
  try {
    return deposit(localStorage, code);
  } catch {
    return false;
  }
}
export function takeReturn() {
  for (const storageName of ["sessionStorage", "localStorage"] as const) {
    try {
      const storage = window[storageName];
      const raw = storage.getItem(handoff);
      if (!raw) continue;
      const { start, code, expires } = JSON.parse(raw);
      if (start !== sessionStorage.getItem(marker)) continue;
      storage.removeItem(handoff);
      if (Date.now() < expires && typeof code === "string") return code;
    } catch {
      /* A second storage mechanism may still be available. */
    }
  }
}
export function pendingLogin() {
  const start = Number(sessionStorage.getItem(marker));
  return start > 0 && Date.now() - start < 15 * 60_000;
}
export function markLogin(active: boolean) {
  const previous = sessionStorage.getItem(marker);
  sessionStorage.removeItem(handoff);
  const start = String(Date.now());
  if (active) sessionStorage.setItem(marker, start);
  else sessionStorage.removeItem(marker);
  try {
    if (active || (previous && previous === localStorage.getItem(marker))) {
      localStorage.removeItem(handoff);
      if (active) localStorage.setItem(marker, start);
      else localStorage.removeItem(marker);
    }
    if (!active && !previous) {
      const result = localStorage.getItem(handoff);
      if (result && JSON.parse(result).expires < Date.now())
        localStorage.removeItem(handoff);
    }
  } catch {
    /* Direct window messaging can still work. */
  }
}

const url = new URL(location.href);
const code = googleReturn || url.searchParams.get("code");
const providerError =
  url.searchParams.has("error") ||
  new URLSearchParams(url.hash.slice(1)).has("error");
// Only the initiating tab should redeem the PKCE code. A separate Safari
// sheet may have an unrelated account, or no verifier at all.
export const returnCode =
  appleMobile && !pendingLogin() && (code || providerError)
    ? code || "cancelled"
    : null;
if (returnCode) {
  for (const field of ["code", "error", "error_description", "error_code"])
    url.searchParams.delete(field);
  if (providerError) url.hash = "";
  history.replaceState(history.state, "", url);
}
export const channelName = "commit-ios-oauth";
export const validCode = (value: string) =>
  /^[a-zA-Z0-9_-]{20,256}$/.test(value) || /^google\.[A-Za-z0-9+/=]{1,23993}$/.test(value);

// Older Home Screen installs use the original production alias. Supabase
// can return to the canonical site instead. Never trust arbitrary subdomains.
const oldOrigin = "https://commit-friends-raz.vercel.app";
const currentOrigin = "https://commit-with-friends.vercel.app";
export const pairedOrigin =
  location.origin === currentOrigin
    ? oldOrigin
    : location.origin === oldOrigin
      ? currentOrigin
      : null;
