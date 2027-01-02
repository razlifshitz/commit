import test from 'node:test';
import assert from 'node:assert/strict';
const values = new Map();
globalThis.sessionStorage = {getItem: k => values.get(k) ?? null, setItem: (k,v) => values.set(k,v), removeItem: k => values.delete(k)};
globalThis.location = {origin:'https://commit-with-friends.vercel.app', pathname:'/', hash:''};
let cleared;
globalThis.history = {state:null, replaceState: (_state, _title, path) => {cleared=path;}};
const {prepareGoogleLogin, consumeGoogleReturn, readGoogleReturn} = await import('../src/googleLogin.ts');
const packet = data => 'google.' + btoa(JSON.stringify(data));

test('Google redirects to Commit and preserves a nonce for Supabase validation', async () => {
  values.clear();
  const url = new URL(await prepareGoogleLogin());
  assert.equal(url.origin, 'https://accounts.google.com');
  assert.equal(url.searchParams.get('redirect_uri'), location.origin + '/auth/google/callback');
  assert.equal(url.searchParams.get('response_type'), 'id_token');
  const attempt=JSON.parse(values.get('commit-google-attempt'));
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(attempt.nonce));
  assert.equal(url.searchParams.get('nonce'), Buffer.from(digest).toString('hex'));
  const response=packet({state:attempt.state,token:'fictional-test-token'});
  assert.deepEqual(consumeGoogleReturn(response),{token:'fictional-test-token',nonce:attempt.nonce});
  assert.throws(()=>consumeGoogleReturn(response),/expired/);
});

test('mismatched, expired, and cancelled Google responses cannot establish a session', async () => {
  await prepareGoogleLogin();
  const attempt=JSON.parse(values.get('commit-google-attempt'));
  assert.throws(()=>consumeGoogleReturn(packet({state:'wrong',token:'fake'})),/expired/);
  values.set('commit-google-attempt',JSON.stringify({...attempt,expires:0}));
  assert.throws(()=>consumeGoogleReturn(packet({state:attempt.state,token:'fake'})),/expired/);
  await prepareGoogleLogin();
  const next=JSON.parse(values.get('commit-google-attempt'));
  assert.throws(()=>consumeGoogleReturn(packet({state:next.state,error:'access_denied'})),/cancelled/);
  assert.equal(values.has('commit-google-attempt'),false);
});

test('the callback strips the token fragment before the app starts', () => {
  location.pathname='/auth/google/callback';
  location.hash='#id_token=fictional-token&state=fictional-state';
  const result=readGoogleReturn();
  assert.equal(cleared,'/');
  assert.deepEqual(JSON.parse(atob(result.slice(7))),{token:'fictional-token',state:'fictional-state',error:null});
  location.pathname='/';
  assert.equal(readGoogleReturn(),null);
});

test('iPhone handoff accepts bounded Google responses and redeems a staged return once', async () => {
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userAgent:'iPhone',platform:'iPhone',maxTouchPoints:1}});
  location.href=location.origin+'/';
  globalThis.window={opener:null,sessionStorage,localStorage:sessionStorage};
  globalThis.localStorage=sessionStorage;
  const {validCode,markLogin,stageReturn,takeReturn}=await import('../src/iosLogin.ts');
  const response=packet({token:'fictional-token',state:'fictional-state'});
  assert.equal(validCode(response),true);
  assert.equal(validCode('google.'+'x'.repeat(24000)),false);
  markLogin(true);
  assert.equal(stageReturn(response),true);
  assert.equal(takeReturn(),response);
  assert.equal(takeReturn(),undefined);
  markLogin(false);
});
