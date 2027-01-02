import { Button, TextField } from "@mui/material";
import { useEffect, useState } from "react";
import { useAccount } from "./cloud";
export function Partner({ expanded = false }: { expanded?: boolean }) {
  const { data, busy, send, error } = useAccount()!;
  const [failed, setFailed] = useState(false);
  async function update(type: "invite" | "revoke") {
    setFailed(false);
    setNote("");
    if (!await send({ type })) setFailed(true);
  }
  const [note, setNote] = useState("");
  useEffect(() => setNote(""), [data.invite]);
  const link = location.origin + "/?invite=" + data.invite;
  return (
    <section className="panel profile-panel">
      <details open={expanded || !!data.invite}>
        <summary>Invite a friend</summary>
        <p className="muted">
          One person can use this link within 24 hours. You’ll see each other’s
          goal titles and progress, including past goals. For selected goals
          only, use a group link.
        </p>
        {data.invite
          ? (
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
              <Button disabled={busy} onClick={() => update("revoke")}>
                Revoke invitation
              </Button>
            </>
          )
          : (
            <Button
              variant="contained"
              disabled={busy}
              onClick={() => update("invite")}
            >
              Create invitation link
            </Button>
          )}
      </details>
      {failed && (
        <p role="alert">{error || "Couldn’t update your link. Try again."}</p>
      )}
      {note && <p role="status">{note}</p>}
    </section>
  );
}
