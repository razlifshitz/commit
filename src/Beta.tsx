import { ConfirmChange } from "./Safety";
import {Social} from "./Social";
import {ReviewActions} from "./ReviewActions";
import {Snackbar} from "@mui/material";
import {
  appleMobile,
  channelName,
  returnCode,
  pendingLogin,
  takeReturn,
  pairedOrigin,
  markLogin,
  validCode,
} from "./iosLogin";
import { LoginReturn } from "./LoginReturn";
import { BellRing } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, TextField } from "@mui/material";
import {
  Account,
  actionBody,
  api,
  cloud,
  pendingImages,
  useAccount,
  type BetaData,
} from "./cloud";
import type { Command } from "../supabase/functions/_shared/beta";
import type { EngineState } from "./engine";
import { Friends } from "./Friends";
import { EvidencePhoto } from "./EvidencePhoto";
import { stakeMoney } from "./currency";
import type { useEngine } from "./useEngine";

function inviteToken() {
  const value = new URLSearchParams(location.search).get("invite");
  if (value && /^[\da-f-]{36}$/i.test(value))
    sessionStorage.setItem("commit-invite", value);
  return sessionStorage.getItem("commit-invite");
}
function clearInvite() {
  sessionStorage.removeItem("commit-invite");
  history.replaceState({}, "", location.pathname + location.hash);
}
async function logout() {
  const reg = await navigator.serviceWorker?.getRegistration();
  const sub = await reg?.pushManager?.getSubscription();
  if (sub) {
    await api({ type: "unsubscribe", subscription: sub }).catch(() => {});
    await sub.unsubscribe();
  }
  await cloud!.auth.signOut({ scope: "local" });
  try {
    localStorage.removeItem("commit-notification-key");
  } catch {}
  pendingImages.clear();
  location.replace("/");
}
export function Beta(props: {
  children: (store: ReturnType<typeof useEngine>) => ReactNode;
}) {
  return returnCode ? (
    <LoginReturn code={returnCode} />
  ) : (
    <SignedApp {...props} />
  );
}
function SignedApp({
  children,
}: {
  children: (store: ReturnType<typeof useEngine>) => ReactNode;
}) {
  const [user, setUser] = useState<string | null>(),
    [error, setError] = useState(""),
    [data, setData] = useState<BetaData>(),
    [busy, setBusy] = useState(false);
  const [syncError, setSyncError] = useState("");
  const [offline, setOffline] = useState(!navigator.onLine);
  const socialDrafts=useRef(new Map<string,string>())
  const version = useRef(""),
    lock = useRef(false),
    subject = useRef("");
  const token = inviteToken();
  const urlJoin=new URLSearchParams(location.search).get('join')
  if(urlJoin&&/^[a-f0-9-]{36}$/i.test(urlJoin))sessionStorage.setItem('commit-join',urlJoin)
  const join=sessionStorage.getItem('commit-join')
  function exitJoin(requested=false){sessionStorage.removeItem('commit-join');history.replaceState({},'',requested?'/#reviews/groups/requested':'/#reviews/groups');location.reload()}
  const [waiting, setWaiting] = useState(appleMobile && pendingLogin());
  const loginWindow = useRef<Window | null>(null);
  const exchanging = useRef(false);
  const loginStarted = useRef(0);
  async function finish(value: string) {
    if (exchanging.current) return false;
    if (!pendingLogin()) {
      setError("Sign-in expired. Start again with Google.");
      return false;
    }
    if (!validCode(value)) {
      setError("Sign-in cancelled. Try again with Google.");
      return false;
    }
    exchanging.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await cloud!.auth.exchangeCodeForSession(value);
      if (result.error || !result.data.session) throw Error();
      markLogin(false);

      setWaiting(false);
      return true;
    } catch {
      setError("Couldn’t finish sign-in. Start again with Google.");
      return false;
    } finally {
      exchanging.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!waiting || user) return;
    const channel =
      "BroadcastChannel" in window ? new BroadcastChannel(channelName) : null;
    async function receive(
      data: {
        type?: string;
        code?: string;
        id?: string;
      },
      sourceOrigin = location.origin,
    ) {
      if (
        data?.type !== "return" ||
        typeof data.code !== "string" ||
        !pendingLogin()
      )
        return;
      if (exchanging.current) return;
      const success = await finish(data.code);
      if (!success) {
        setPrepared("");
        markLogin(false);
        setWaiting(false);
      }
      const ack = { type: success ? "signed-in" : "failed", id: data.id };
      if ("BroadcastChannel" in window) {
        const reply = new BroadcastChannel(channelName);
        reply.postMessage(ack);
        reply.close();
      }
      const popup = loginWindow.current;
      loginWindow.current = null;
      if (popup && !popup.closed) {
        popup.postMessage(ack, sourceOrigin);
        popup.close();
      }
    }
    const message = (event: MessageEvent) => {
      const popup = loginWindow.current;
      if (!popup || event.source !== popup || !pendingLogin()) return;
      if (event.origin !== location.origin && event.origin !== pairedOrigin)
        return;
      if (
        event.data?.type === "commit-check-opener" &&
        event.origin === pairedOrigin
      ) {
        popup.postMessage(
          { type: "commit-opener-ready", id: event.data.id },
          event.origin,
        );
        return;
      }
      void receive(event.data, event.origin);
    };
    let closedAt = 0;
    const resume = () => {
      if (exchanging.current || subject.current) return;
      if (!pendingLogin()) {
        setWaiting(false);
        return;
      }
      const code = takeReturn();
      if (code) {
        void receive({ type: "return", code });
        return;
      }
      // COOP may detach the window before Google completes. Keep listening
      // for the result until the attempt expires, even after offering retry.
      if (!document.hidden && loginWindow.current?.closed) {
        if (!closedAt || closedAt < loginStarted.current) closedAt = Date.now();
        if (Date.now() - closedAt > 8000)
          setError(
            "Google closed without returning a sign-in response. Try again.",
          );
      } else closedAt = 0;
    };
    window.addEventListener("storage", resume);
    window.addEventListener("pageshow", resume);
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);
    const timer = window.setInterval(resume, 1000);
    resume();
    window.addEventListener("message", message);
    if (channel) channel.onmessage = (e) => void receive(e.data);
    return () => {
      channel?.close();
      clearInterval(timer);
      window.removeEventListener("storage", resume);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("message", message);
    };
  }, [waiting, user]);
  async function markRead(keys: string[], unread=false) {
    const uid = subject.current;
    try {
      for (let i = 0; i < keys.length; i += 80) {
        if (uid !== subject.current) return false;
        const part = keys.slice(i, i + 80);
        await api({ type: "readAlerts", keys: part, unread });
        if (uid !== subject.current) return false;
        setData(
          (d) =>
            d && {
              ...d,
              alerts: d.alerts?.map((a) =>
                part.includes(a.key)
                  ? { ...a, read_at: unread ? null : new Date().toISOString() }
                  : a,
              ),
            },
        );
      }
      return true;
    } catch {
      if (uid === subject.current)
        setError("Couldn’t update notifications. Please try again.");
      return false;
    }
  }
  useEffect(() => {
    if (!user) return;
    // Only report a category. No URLs, stack traces, account or proof content.
    let last = 0;
    const report = () => {
      if (Date.now() - last < 60000) return;
      last = Date.now();
      void api({ type: "clientError" }).catch(() => {});
    };
    window.addEventListener("error", report);
    window.addEventListener("unhandledrejection", report);
    return () => {
      window.removeEventListener("error", report);
      window.removeEventListener("unhandledrejection", report);
    };
  }, [user]);
  async function send(body: object, silent = false) {
    const originalUser = subject.current;
    if (lock.current) {
      if (silent) return false;
      while (lock.current) await new Promise((r) => setTimeout(r, 60));
      if (!subject.current || originalUser !== subject.current) return false;
    }
    const uid = subject.current;
    if (!navigator.onLine && !silent) {
      setError("Offline. Reconnect before saving.");
      return false;
    }
    lock.current = true;
    if (!silent) {
      setBusy(true);
      setError("");
    }
    try {
      const next = await api<BetaData & { unchanged?: boolean; now?: number }>(
        body,
      );
      if (uid !== subject.current) return false;
      if ("deleted" in next && next.deleted) {
        socialDrafts.current.clear();
        pendingImages.clear();
        setData(undefined);
        try {
          sessionStorage.removeItem("commit-invite");
          sessionStorage.removeItem("commit-join");
          localStorage.removeItem("commit-notification-key");
        } catch { /* Private browsing may disable storage. */ }
        await cloud!.auth.signOut({ scope: "local" });
        location.replace("/");
        return true;
      }
      setSyncError("");
      // A sync started just before a tap must never undo a successful read.
      const mergeAlerts = (previous?: BetaData) => {
        const seen = new Map(
          previous?.alerts
            ?.filter((a) => a.read_at)
            .map((a) => [a.key, a.read_at]),
        );
        return next.alerts?.map((a) => ({
          ...a,
          read_at: a.read_at ?? seen.get(a.key) ?? null,
        }));
      };
      if (next.unchanged) {
        setData((d) =>
          d
            ? {
                ...d,
                alerts: mergeAlerts(d),
                state: { ...d.state, lastNow: next.now! },
              }
            : d,
        );
      } else {
        version.current = next.version;
        setData((d) => ({ ...next, alerts: mergeAlerts(d) }));
        if ((body as { type: string }).type === "accept" && inviteToken())
          clearInvite();
      }
      return true;
    } catch (e) {
      if (uid === subject.current) {
        const message = e instanceof Error ? e.message : "Please try again.";
        if (silent) setSyncError(message);
        else setError(message);
      }
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    const {
      data: { subscription },
    } = cloud!.auth.onAuthStateChange((_event, session) => {
      const uid = session?.user.id || "";
      if (subject.current !== uid) {
        subject.current = uid;
        setData(undefined);
        setSyncError("");
        setError("");
        version.current = "";
        pendingImages.clear();socialDrafts.current.clear();
      }
      if (uid && appleMobile) {
        markLogin(false);
        setWaiting(false);
      }
      setUser(uid || null);
    });
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!user) return;
    const refresh = () => {
      if (!document.hidden)
        void send({ type: "sync", token, join, version: version.current }, true);
    };
    refresh();
    const reconnect = () => {
      setOffline(false);
      refresh();
    };
    const disconnect = () => setOffline(true);
    setOffline(!navigator.onLine);
    window.addEventListener("online", reconnect);
    window.addEventListener("offline", disconnect);
    const interval = setInterval(refresh, 30000);
    const checkDecision = () => {
      if (/^#(decision|alert)\//.test(location.hash)) refresh();
    };
    window.addEventListener("hashchange", checkDecision);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(interval);
      window.removeEventListener("online", reconnect);
      window.removeEventListener("offline", disconnect);
      window.removeEventListener("hashchange", checkDecision);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [user, token,join]);
  const [prepared, setPrepared] = useState("");
  const preparing = useRef(false);
  const direct = appleMobile && installed;
  async function prepareGoogle() {
    if (preparing.current) return;
    preparing.current = true;
    try {
      const { data, error } = await cloud!.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: location.origin + "/",
          skipBrowserRedirect: true,
        },
      });
      if (error || !data.url)
        throw Error("Could not prepare Google sign-in. Please retry.");
      setPrepared(data.url);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      preparing.current = false;
    }
  }
  useEffect(() => {
    if (direct && user === null && !waiting && !prepared) void prepareGoogle();
  }, [direct, user, waiting, prepared]);
  const login = async () => {
    if (direct) {
      if (!prepared) {
        markLogin(false);
        setWaiting(false);
        setError("");
        await prepareGoogle();
        return;
      }
      // Navigate directly during the tap. An about:blank intermediary can
      // leave Safari pointing at a different opener after Google redirects.
      markLogin(false);
      const popup = window.open(prepared, "_blank");
      loginWindow.current = popup;
      loginStarted.current = Date.now();
      markLogin(true);
      setWaiting(true);
      setError("");
      if (!popup) location.assign(prepared);
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (appleMobile) markLogin(true);
      const { error } = await cloud!.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: location.origin + "/" },
      });
      if (error) throw error;
    } catch (err) {
      if (appleMobile) markLogin(false);
      setError((err as Error).message);
      setBusy(false);
    }
  };
  if (!data || !user)
    return (
      <main className="beta-gate">
        <section className="panel">
          <span className="brand">commit.</span>
          <h1>Show up for yourself.</h1>
          <p>
            {join?"Sign in to preview your group invitation.":token
              ? "Sign in to view your friend’s invitation."
              : "Set a goal, build a streak and ask a friend to hold you accountable."}
          </p>
          {user === null && appleMobile && installed && !waiting && (
            <BeforeLoginPush />
          )}
          {user === null && waiting && !error && (
            <p role="status">
              Waiting for Google sign-in…
              <br />
              <small>{location.hostname}</small>
            </p>
          )}
          {user === null ? (
            <Button
              variant={waiting ? "outlined" : "contained"}
              fullWidth
              disabled={busy || !!(direct && !prepared && !error && !waiting)}
              onClick={login}
            >
              {waiting
                ? "Start again with Google"
                : direct && !prepared && error && !preparing.current
                  ? "Prepare Google sign-in"
                  : "Continue with Google"}
            </Button>
          ) : (
            <p role="status">Opening your commitments…</p>
          )}
          <Button href="/privacy.html">Privacy</Button>
          {(error || syncError) && (
            <>
              <p role="alert">{error || syncError}</p>
              <Button onClick={() => location.reload()}>Retry</Button>
              {user && <Button onClick={logout}>Sign out</Button>}
            </>
          )}
          <p className="muted">
            Start without money or choose a virtual stake. Your reviewer sees
            your deadline, evidence and any stake. All connected friends see
            goal titles and progress. Wallet balances stay private.
          </p>
        </section>
      </main>
    );
  const transact = async (op: (s: EngineState) => EngineState) => {
    try {
      const cmd = (op as typeof op & { payload: Command }).payload;
      const saved = await send(await actionBody(cmd));
      if (saved && cmd.type === "proof" && cmd.photo)
        pendingImages.delete(cmd.photo.id);
      return saved;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };
  if(join){
    const g=data.social?.preview
    return <main className="beta-gate"><section className="panel"><span className="brand">commit.</span>
      <h1>{g?.name??'Invitation unavailable'}</h1>
      {g?<><p>Private group · {g.count} members</p><p>Share the goals you choose, or just cheer people on. Joining adds no commitments.</p>
      {g.requested?<p>Waiting for admin approval.</p>:!g.joined&&<Button variant="contained" disabled={busy} onClick={async()=>{if(await send({type:'group',action:'join',token:join}))exitJoin(g.approval)}}>{g.approval?'Request to join':'Join group'}</Button>}</>:<p>The link expired, was revoked or reached its limit.</p>}
      <Button onClick={()=>exitJoin()}>{g?.joined?'View groups':'Back to Commit'}</Button>{error&&<p role="alert">{error}</p>}</section></main>
  }
  if (token)
    return (
      <main className="beta-gate">
        <section className="panel">
          <span className="brand">commit.</span>
          <h1>
            {data.inviter
              ? data.inviter + " invited you"
              : "Invitation unavailable"}
          </h1>
          <p>
            {data.inviter
              ? "You’ll see each other’s goal titles and progress, including existing goals. Only selected reviewers see evidence and ending explanations. Wallet balances stay private."
              : "This link expired, was used, or belongs to you."}
          </p>
          {data.inviter && (
            <Button
              disabled={busy}
              variant="contained"
              onClick={() => send({ type: "accept", token })}
            >
              Accept invitation
            </Button>
          )}
          <Button
            onClick={() => {
              clearInvite();
              location.reload();
            }}
          >
            Continue without connecting
          </Button>
          {(error || syncError) && <p role="alert">{error || syncError}</p>}
        </section>
      </main>
    );
  return (
    <Account.Provider key={user} value={{ data, send,error,socialDrafts:socialDrafts.current, busy: busy || offline, markRead }}>
      {(offline || syncError) && (
        <div className="sync-warning" role="status">
          <span>
            {offline
              ? "Offline · Changes are unavailable until you reconnect."
              : "Sync interrupted · Showing the last saved view."}
          </span>
          {!offline && (
            <Button onClick={() => send({ type: "sync", token }, true)}>
              Retry sync
            </Button>
          )}
        </div>
      )}
      {children({
        state: data.state,
        ready: !busy && !offline,
        error,
        transact,
        clearError: () => setError(""),
      })}
    </Account.Provider>
  );
}
export function SignOut(){return <><Button onClick={logout}>Sign out</Button><Button href="/privacy.html">Privacy</Button><ConfirmChange change={{type:"deleteAccount"}}/></>}
export function Partner() {
  const { data, busy, send } = useAccount()!;
  const [note, setNote] = useState("");
  useEffect(()=>setNote(""),[data.invite]);
  const link = location.origin + "/?invite=" + data.invite;
  return (
    <section className="panel profile-panel">
      <details open={!!data.invite}><summary>Invite a close friend</summary>
      <p className="muted">One person can use this link within 24 hours. You’ll see each other’s goal titles and progress, including past goals. For selected goals only, use a group link.</p>
          {data.invite ? (
            <>
              <TextField
                label="Invitation link"
                value={link}
                fullWidth
                slotProps={{ htmlInput: { readOnly: true } }}
              />
              <Button
                variant="contained"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link);
                    setNote("Invitation copied.");
                  } catch {
                    setNote("Select the invitation link above and copy it.");
                  }
                }}
              >
                Copy invitation
              </Button>
              <Button disabled={busy} onClick={() => send({ type: "revoke" })}>
                Revoke invitation
              </Button>
            </>
          ) : (
            <Button
              variant="contained"
              disabled={busy}
              onClick={() => send({ type: "invite" })}
            >
              Create invitation link
            </Button>
          )}
      </details>
      {note && <p role="status">{note}</p>}
    </section>
  );
}
export function PartnerReviews({
  initialOwner = "",checkIn,
}: {
  initialOwner?: string;checkIn:(goal:import("./engine").GoalView)=>void;
}) {
  const {data}=useAccount()!
  const [receipt,setReceipt]=useState("")
  const [history,setHistory]=useState(false)
  const [owner, choose] = useState(data.friends.some(f=>f.id===initialOwner)?initialOwner:"");
  const Frame=data.social?Social:Friends;
  const items = data.inbox.filter(
    (r) =>
      (!owner || r.ownerId === owner) && (history || r.status === "pending"),
  );
  const date = (n: number) =>
    new Date(n).toLocaleString("en-GB", {
      timeZone: data.state.timezone,
      dateStyle: "medium",
      timeStyle: "short",
    });
  return (
    <>
      <Frame checkIn={checkIn} data={data} route={initialOwner} owner={owner} choose={choose}>
      {!data.partner && !data.social ? (
        <Partner />
      ) : (
        <>
          <div className="friends-title" id="pending-reviews">
            <h2>{history ? "Review history" : "Pending reviews"}</h2>
            <Button onClick={() => setHistory(!history)}>
              {history ? "Pending only" : "Review history"}
            </Button>
          </div>
          {!items.length && (
            <p className="muted">
              {history ? "No requests yet." : "You’re all caught up."}
            </p>
          )}
          <div className="review-grid">
            {items.map((r) => {
              return (
                <article
                  className="panel review-card"
                  key={r.ownerId + r.kind + r.id}
                >
                  <span className="eyebrow">
                    {r.ownerName} · {r.kind.toUpperCase()} · {r.status}
                  </span>
                  <h2>{r.title}</h2>
                  <p>
                    {r.status!=="pending"&&r.stake > 0 && stakeMoney(r.stake) + " · "}Due{" "}
                    {date(r.deadline)}
                  </p>
                  <p>Submitted {date(r.submittedAt)}</p>
                  {r.newDueAt && <p>Requested deadline {date(r.newDueAt)}</p>}
                  <p>{r.proof}</p>
                  <p className="evidence-text">{r.text}</p>
                  {r.photo && (
                    <EvidencePhoto
                      photo={r.photo}
                      ownerId={r.ownerId}
                      deferred={r.status !== "pending"}
                    />
                  )}
                  {r.feedback && <p>{r.feedback}</p>}
                  {r.status==="pending" && <ReviewActions item={r} done={setReceipt}/>}
                </article>
              );
            })}
          </div>
        </>
      )}
      </Frame>
      <Snackbar anchorOrigin={{vertical:"top",horizontal:"center"}} open={!!receipt} message={receipt} onClose={()=>setReceipt("")} autoHideDuration={5000}/>
    </>
  );
}

const installed =
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone;
function permissionState() {
  if (appleMobile && !installed) return "install";
  if (!(
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  ))
    return "unsupported";
  return Notification.permission;
}
async function within<T>(promise: Promise<T>, message: string, ms = 20000) {
  let timer: number | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(Error(message)), ms);
      }),
    ]);
  } finally {
    window.clearTimeout(timer);
  }
}
const iphoneHelp =
  "If you see an X beside the address, tap it to return to the app underneath. Only check Settings → Notifications if you’re already in the app without a browser bar.";
function BeforeLoginPush() {
  const [state, setState] = useState<string>(permissionState);
  const [note, setNote] = useState("");
  if (state === "unsupported" || state === "install") return null;
  return (
    <div className="push-check">
      <strong>iPhone notifications</strong>
      {state === "granted" ? (
        <span>
          Permission granted. Commit will connect this device after sign-in.
        </span>
      ) : state === "denied" ? (
        <span>{iphoneHelp}</span>
      ) : (
        <>
          <span>
            You can allow reminders here before Google sign-in. This is
            optional.
          </span>
          <Button
            variant="outlined"
            onClick={async () => {
              setNote("Waiting for iPhone permission…");
              try {
                const permission = await within(
                  Notification.requestPermission(),
                  "No response from iOS.",
                  30000,
                );
                setState(permission);
                setNote(
                  permission === "default"
                    ? "Permission wasn’t granted. You can try again in Profile."
                    : "",
                );
              } catch {
                setNote("No response from iOS. You can try again in Profile.");
              }
            }}
          >
            Ask iPhone for permission
          </Button>
        </>
      )}
      {note && <span role="status">{note}</span>}
    </div>
  );
}
export function Notifications({ compact = false }: { compact?: boolean }) {
  const { data } = useAccount()!;
  const [status, setStatus] = useState<string>(permissionState);
  const [note, setNote] = useState("");
  const [dismissed, dismiss] = useState(() => {
    try {
      return sessionStorage.getItem("commit-push-later") === "yes";
    } catch {
      return false;
    }
  });
  const [enabling, setEnabling] = useState(false);
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const [preparing, setPreparing] = useState(true);
  const [retry, setRetry] = useState(0);
  const attempted = useRef(false);
  const connecting = useRef(false);
  useEffect(() => {
    let current = true;
    const initial = permissionState();
    if (initial === "install" || initial === "unsupported") {
      setPreparing(false);
      return;
    }
    setPreparing(true);
    async function prepare() {
      try {
        const reg = await within(
          navigator.serviceWorker.ready,
          "Notifications couldn’t start. Check your connection and try again.",
          12000,
        );
        if (!current) return;
        setRegistration(reg);
        setNote("");
        setPreparing(false);
        setStatus(permissionState());
      } catch (e) {
        if (current) {
          setNote((e as Error).message);
          setPreparing(false);
        }
      }
    }
    void prepare();
    const refresh = () => {
      const permission = permissionState();
      setStatus((previous) =>
        permission === "granted" && previous === "on" ? "on" : permission,
      );
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      current = false;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [retry]);
  // Finish an earlier permission grant after sign-in or a return from Settings.
  useEffect(() => {
    if (
      status !== "granted" ||
      !registration ||
      enabling ||
      attempted.current ||
      !data.vapid
    )
      return;
    let current = true;
    async function resume(reg: ServiceWorkerRegistration) {
      const sub = await within(
        reg.pushManager.getSubscription(),
        "Couldn’t check notifications.",
        5000,
      ).catch(() => null);
      if (
        !current ||
        connecting.current ||
        Notification.permission !== "granted"
      )
        return;
      attempted.current = true;
      try {
        const saved = localStorage.getItem("commit-notification-key");
        if (sub && saved && saved === sub.toJSON().keys?.p256dh) {
          setStatus("on");
          return;
        }
      } catch {}
      await enable(sub ?? undefined);
    }
    void resume(registration);
    return () => {
      current = false;
    };
  }, [status, registration, enabling, data.vapid]);
  async function requestAccess() {
    setEnabling(true);
    setNote("Waiting for iPhone permission…");
    try {
      const permission = await within(
        Notification.requestPermission(),
        "No response from iOS. Check Settings → Notifications → Commit.",
        30000,
      );
      setStatus(permission);
      if (permission === "granted") {
        attempted.current = false;
        setNote("Permission granted. Connecting this device…");
        return;
      }
      setNote(
        permission === "denied"
          ? "iOS didn’t allow permission in this window. If you see an X, close it and use the Home Screen icon."
          : "No permission was granted. Check Settings → Notifications → Commit.",
      );
    } catch {
      setNote(
        "iOS couldn’t show the permission prompt. Check Settings → Notifications → Commit.",
      );
    } finally {
      setEnabling(false);
    }
  }
  async function enable(existing?: PushSubscription) {
    if (enabling || connecting.current) return;
    if (!registration) {
      setNote("Restarting notification setup…");
      void navigator.serviceWorker
        .register("/sw.js")
        .catch(() =>
          setNote("Couldn’t start notifications. Reopen the installed app."),
        );
      setRetry((n) => n + 1);
      return;
    }
    if (Notification.permission === "denied" && !appleMobile) {
      setStatus("denied");
      setNote(
        "This device is still blocking notifications. Change the permission in Settings first.",
      );
      return;
    }
    connecting.current = true;
    attempted.current = true;
    setEnabling(true);
    const needsPermission = Notification.permission === "default";
    setNote(
      needsPermission
        ? "Waiting for your phone’s permission. Tap Allow if prompted."
        : "Connecting this device…",
    );
    try {
      const key = Uint8Array.from(
        atob(data.vapid.replace(/-/g, "+").replace(/_/g, "/")),
        (c) => c.charCodeAt(0),
      );
      for (let attempt = 0; attempt < 2; attempt++) {
        // Start the subscription in the tap handler while user activation is still present.
        const sub =
          existing && attempt === 0
            ? existing
            : await within(
                registration.pushManager.subscribe({
                  userVisibleOnly: true,
                  applicationServerKey: key,
                }),
                "Your browser didn’t finish registering. Check notification permissions, then try again.",
                30000,
              );
        setNote("Registering this device…");
        try {
          await within(
            api({ type: "subscribe", subscription: sub.toJSON() }),
            "Commit couldn’t register this device. Check your connection and retry.",
          );
          try {
            const publicKey = sub.toJSON().keys?.p256dh;
            if (publicKey)
              localStorage.setItem("commit-notification-key", publicKey);
          } catch {}
          setStatus("on");
          setNote("");
          return;
        } catch (e) {
          if (
            !(e instanceof Error) ||
            e.message !== "Push subscription expired."
          )
            throw e;
          await within(
            sub.unsubscribe(),
            "Couldn’t renew notifications. Reopen Commit and retry.",
          );
          setNote("Renewing this device’s notification subscription…");
        }
      }
      throw Error("This device’s subscription expired. Please try again.");
    } catch (e) {
      const p = permissionState();
      setStatus(p);
      if (p === "denied")
        setNote(
          appleMobile
            ? "This window can’t register for notifications. Your permission in the installed app may be different."
            : "This device blocked the request. Follow the steps above to allow notifications.",
        );
      else if (p === "granted")
        setNote(
          "Permission granted, but registration didn’t finish. Tap Enable notifications to retry. " +
            (e instanceof Error && e.name !== "NotAllowedError"
              ? e.message
              : ""),
        );
      else if (e instanceof Error && e.name === "NotAllowedError")
        setNote(
          "Permission wasn’t granted. Check your notification settings, then tap again.",
        );
      else
        setNote(
          e instanceof Error && e.message
            ? e.message
            : "Couldn’t connect. Reopen Commit and try again.",
        );
    } finally {
      connecting.current = false;
      setEnabling(false);
    }
  }

  if (compact && (dismissed || (status === "on" && !note && !enabling)))
    return null;
  const blocked = status === "denied";
  const help =
    status === "install"
      ? "On iPhone or iPad, use Share → Add to Home Screen, then open Commit from its icon."
      : status === "unsupported"
        ? "Push notifications are unavailable in this browser. Try opening the installed app or updating your browser."
        : blocked
          ? appleMobile
            ? iphoneHelp
            : "Notifications are blocked. Allow notifications for Commit in your browser’s site settings and your device settings, then return to Commit."
          : status === "on"
            ? "You’ll receive deadline reminders, friend review requests and decisions on this device."
            : "Get deadline reminders, friend review requests and decisions on this device.";
  return (
    <section className="push-setup" aria-label="Notification setup">
      <BellRing size={21} />
      <div>
        <strong>
          {status === "on"
            ? "Notifications enabled"
            : blocked
              ? "Notifications blocked"
              : "Get notified on this device"}
        </strong>
        <p>{help}</p>
        {note && <p role="status">{note}</p>}
        {status !== "on" && (
          <div className="push-buttons">
            {status !== "install" && status !== "unsupported" && (
              <Button
                variant="contained"
                disabled={enabling || preparing}
                onClick={() => void enable()}
              >
                {preparing
                  ? "Preparing notifications…"
                  : !registration
                    ? "Retry setup"
                    : enabling
                      ? "Connecting…"
                      : blocked
                        ? appleMobile
                          ? "Retry notification setup"
                          : "Check permission"
                        : "Enable notifications"}
              </Button>
            )}
            {!compact && appleMobile && (status === "default" || blocked) && (
              <Button
                variant="outlined"
                disabled={enabling}
                onClick={requestAccess}
              >
                Ask iPhone for permission
              </Button>
            )}
            {compact && (
              <Button
                disabled={enabling}
                onClick={() => {
                  dismiss(true);
                  try {
                    sessionStorage.setItem("commit-push-later", "yes");
                  } catch {}
                }}
              >
                Not now
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
