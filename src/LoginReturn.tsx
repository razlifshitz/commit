import { useEffect, useState } from "react";
import { channelName, stageReturn, pairedOrigin } from "./iosLogin";

export function LoginReturn({ code }: { code: string }) {
  const [status, setStatus] = useState("Finishing sign-in…");
  useEffect(() => {
    // iOS can suspend the Home Screen window for the entire OAuth sheet.
    // Queue the short-lived PKCE response before closing, without waiting for an ACK.
    const staged = stageReturn(code);
    const channel =
      "BroadcastChannel" in window ? new BroadcastChannel(channelName) : null;
    const id = crypto.randomUUID();
    const payload = { type: "return", code, id };
    const send = () => {
      window.opener?.postMessage(payload, location.origin);
      // Send only a random probe until the exact paired origin confirms
      // this is the popup it opened for an active sign-in.
      if (!staged && pairedOrigin)
        window.opener?.postMessage(
          { type: "commit-check-opener", id },
          pairedOrigin,
        );
      channel?.postMessage(payload);
    };
    const retry = window.setInterval(send, 750);
    const timeout = window.setTimeout(() => {
      clearInterval(retry);
      setStatus("Sign-in timed out. Please start again in Commit.");
      window.close();
    }, 30000);
    function confirm(data: { type?: string; id?: string }) {
      if (
        data?.id !== id ||
        (data.type !== "signed-in" && data.type !== "failed")
      )
        return;
      clearInterval(retry);
      clearTimeout(timeout);
      clearTimeout(diagnostic);
      clearTimeout(closeTimer);
      setStatus(
        data.type === "signed-in" ? "Signed in." : "Sign-in cancelled.",
      );
      window.close();
    }
    function message(event: MessageEvent) {
      if (
        !window.opener ||
        event.source !== window.opener ||
        event.data?.id !== id
      )
        return;
      if (event.origin !== location.origin && event.origin !== pairedOrigin)
        return;
      if (
        event.origin === pairedOrigin &&
        event.data?.type === "commit-opener-ready"
      ) {
        window.opener.postMessage(payload, pairedOrigin);
        return;
      }
      confirm(event.data);
    }
    window.addEventListener("message", message);
    if (channel) channel.onmessage = (e) => confirm(e.data);
    send();
    // postMessage is asynchronous. An opener reference alone is not proof
    // that the response arrived. Only close early after a confirmed write.
    const closeTimer = staged
      ? window.setTimeout(() => window.close(), 0)
      : undefined;
    const diagnostic = window.setTimeout(() => {
      setStatus(
        staged
          ? "Sign-in saved. Waiting for iOS to return to Commit."
          : window.opener
            ? "Waiting for the original Commit window."
            : "This window has no connection to Commit.",
      );
    }, 4000);
    return () => {
      clearInterval(retry);
      clearTimeout(timeout);
      clearTimeout(diagnostic);
      clearTimeout(closeTimer);
      channel?.close();
      window.removeEventListener("message", message);
    };
  }, [code]);
  return (
    <main className="beta-gate">
      <section className="panel">
        <span className="brand">commit.</span>
        <h1 role="status">{status}</h1>
      </section>
    </main>
  );
}
