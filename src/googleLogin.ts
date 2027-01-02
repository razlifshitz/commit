// The client ID is public. This is the existing Commit Google web client.
export const googleClientId = '369119104086-04mpc6cdr8ov1qkjtup15r3rshmgc0lt.apps.googleusercontent.com';
const key = 'commit-google-attempt';
export const googleCallbackPath = '/auth/google/callback';
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
export async function prepareGoogleLogin(origin = location.origin) {
  const nonce = random(), state = random();
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce));
  const hashedNonce = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
  sessionStorage.setItem(key, JSON.stringify({ nonce, state, expires: Date.now() + 10 * 60_000 }));
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({ client_id: googleClientId, redirect_uri: origin + googleCallbackPath,
    response_type: 'id_token', scope: 'openid email profile', nonce: hashedNonce, state, prompt: 'select_account' }).toString();
  return url.href;
}
export function readGoogleReturn() {
  if (location.pathname !== googleCallbackPath) return null;
  const params = new URLSearchParams(location.hash.slice(1));
  // Clear credentials from the address bar before the app or analytics starts.
  history.replaceState(history.state, '', '/');
  return 'google.' + btoa(JSON.stringify({ token: params.get('id_token'), state: params.get('state'), error: params.get('error') }));
}
export function consumeGoogleReturn(value: string) {
  if (!value.startsWith('google.') || value.length > 24000) throw Error('Invalid Google sign-in response.');
  const result = JSON.parse(atob(value.slice(7)));
  const raw = sessionStorage.getItem(key);
  if (!raw) throw Error('Sign-in expired. Start again with Google.');
  const attempt = JSON.parse(raw);
  if (attempt.expires < Date.now() || result.state !== attempt.state) throw Error('Sign-in expired. Start again with Google.');
  sessionStorage.removeItem(key);
  if (result.error || typeof result.token !== 'string' || !result.token) throw Error('Sign-in cancelled. Try again with Google.');
  return { token: result.token as string, nonce: attempt.nonce as string };
}
export const googleReturn = readGoogleReturn();
