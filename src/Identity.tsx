import { useRef, useState } from "react";
import { Button, Drawer, IconButton, Snackbar, TextField } from "@mui/material";
import { Camera, Settings, Users, X } from "lucide-react";
import type { Circle } from "../supabase/functions/_shared/social";
import { useAccount } from "./cloud";
import { GroupSafety } from "./Safety";

async function thumbnail(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 20 * 1024 * 1024
  ) throw Error("Choose a JPEG, PNG or WebP under 20 MB.");
  const image = new Image();
  const src = URL.createObjectURL(file);
  try {
    image.src = src;
    await image.decode();
    const side = Math.min(image.naturalHeight, image.naturalWidth);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 160;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#20231E";
    ctx.fillRect(0, 0, 160, 160);
    ctx.drawImage(
      image,
      (image.naturalWidth - side) / 2,
      (image.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      160,
      160,
    );
    for (const quality of [.85, .7, .5]) {
      const result = canvas.toDataURL("image/jpeg", quality);
      if (result.length <= 24000) return result;
    }
  } finally {
    URL.revokeObjectURL(src);
  }
  throw Error("Choose a simpler image.");
}
export function Identity({ group }: { group?: Circle }) {
  const [open, setOpen] = useState(false), [saved, setSaved] = useState(false);
  return (
    <>
      <Button
        startIcon={group ? <Settings size={18} /> : <Camera size={18} />}
        sx={{ minHeight: 44 }}
        onClick={() => setOpen(true)}
      >
        {group ? "Group settings" : "Edit profile photo"}
      </Button>
      <Drawer
        anchor="bottom"
        open={open}
        onClose={() => setOpen(false)}
        slotProps={{
          paper: {
            role: "dialog",
            "aria-labelledby": "identity-title",
            sx: {
              width: "100%",
              maxWidth: 540,
              mx: "auto",
              maxHeight: "90dvh",
              borderRadius: "22px 22px 0 0",
              backgroundImage: "none",
              pb: "env(safe-area-inset-bottom)",
            },
          },
        }}
      >
        {open && (
          <Editor
            group={group}
            close={() => setOpen(false)}
            saved={() => {
              setOpen(false);
              setSaved(true);
            }}
          />
        )}
      </Drawer>
      <Snackbar
        open={saved}
        onClose={() => setSaved(false)}
        autoHideDuration={2800}
        message={group ? "Group updated" : "Profile photo updated"}
      />
    </>
  );
}
function Editor(
  { group, close, saved }: {
    group?: Circle;
    close: () => void;
    saved: () => void;
  },
) {
  const { data, send, busy, error } = useAccount()!;
  const owner = !group || !!group.admin;
  const [initial] = useState({
    avatar: group ? group.avatar : data.state.avatar,
    name: group?.name ?? data.name,
  });
  const [name, setName] = useState(initial.name),
    [photo, setPhoto] = useState(initial.avatar);
  const [processing, setProcessing] = useState(false),
    [issue, setIssue] = useState(""),
    [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const changed = photo !== initial.avatar || name.trim() !== initial.name;
  async function select(file: File) {
    setIssue("");
    setProcessing(true);
    try {
      setPhoto(await thumbnail(file));
    } catch (e) {
      setIssue(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "Can’t open this photo. Choose another image.",
      );
    } finally {
      setProcessing(false);
    }
  }
  async function save() {
    setFailed(false);
    const ok = await send(
      group
        ? {
          type: "group",
          action: "edit",
          group: group.id,
          name: name.trim(),
          previousName: initial.name,
          avatar: photo === initial.avatar ? undefined : photo ?? null,
        }
        : { type: "profilePhoto", avatar: photo ?? null },
    );
    if (ok) saved();
    else setFailed(true);
  }
  return (
    <section className="identity-editor">
      <div className="identity-heading">
        <h2 id="identity-title">
          {group ? "Group settings" : "Profile photo"}
        </h2>
        <IconButton aria-label="Close settings" onClick={close}>
          <X />
        </IconButton>
      </div>
      <div className="identity-preview">
        <span className={group ? "group-picture" : ""}>
          {photo
            ? <img className="commit-photo" alt="Photo preview" src={photo} />
            : group
            ? <Users size={30} />
            : data.name[0]}
        </span>
        {owner
          ? (
            <div>
              <input
                ref={input}
                aria-label="Choose photo"
                type="file"
                hidden
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void select(f);
                }}
              />
              <Button
                disabled={processing || busy}
                onClick={() => input.current?.click()}
                startIcon={<Camera size={18} />}
              >
                {processing
                  ? "Preparing…"
                  : photo
                  ? "Change photo"
                  : "Add photo"}
              </Button>
              {photo && (
                <Button
                  disabled={busy || processing}
                  onClick={() => {
                    setPhoto(undefined);
                    setIssue("");
                  }}
                >
                  Remove photo
                </Button>
              )}
            </div>
          )
          : <strong>{group?.name}</strong>}
      </div>
      {owner && (
        <>
          <p>
            {group
              ? "Visible to members of this group."
              : "Visible to close friends and people in your groups."}
          </p>
          {group && (
            <TextField
              fullWidth
              label="Group name"
              value={name}
              slotProps={{ htmlInput: { maxLength: 48 } }}
              onChange={(e) => setName(e.target.value)}
            />
          )}
          {(issue || failed) && (
            <p role="alert">
              {issue || error || "Unable to save. Please try again."}
            </p>
          )}
          <Button
            variant="contained"
            fullWidth
            sx={{ mt: 2 }}
            onClick={save}
            disabled={!changed || busy || processing || !name.trim()}
          >
            Save changes
          </Button>
        </>
      )}
      {group && <GroupSafety group={group} />}
    </section>
  );
}
