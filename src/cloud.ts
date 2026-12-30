import "./iosLogin";
import { createClient } from "@supabase/supabase-js";
import type { Command, Snapshot } from "../supabase/functions/_shared/beta";
import type { EngineState } from "./engine";
import { createContext, useContext } from "react";
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const cloud =
  url && key ? createClient(url, key, { auth: { flowType: "pkce" } }) : null;
export const isBeta = !!cloud;
export const pendingImages = new Map<string, Blob>();
export type AlertItem = {
  key: string;
  message: string;
  created: string;
  read_at: string | null;
};
export type BetaData = Snapshot & {
  alerts?: AlertItem[];
  version: string;
  vapid: string;
};
export async function api<T>(body: object): Promise<T> {
  if (!cloud) throw Error("Cloud connection unavailable.");
  const { data, error } = await cloud.functions.invoke("commit", {
    body,
    timeout: (body as { type?: string }).type === "sync" ? 15000 : 45000,
  });
  if (error) {
    let message =
      "Unable to reach Commit. Check your connection and try again.";
    try {
      message = (await error.context.json()).error || message;
    } catch {
      /* Offline */
    }
    throw Error(message);
  }
  return data;
}
type Operation = (s: EngineState) => EngineState;
export const command = (payload: Command, local: Operation) =>
  Object.assign(local, { payload });
export type Connection = {
  data: BetaData;
  markRead: (keys: string[],unread?:boolean) => Promise<boolean>;
  send: (body: object) => Promise<boolean>;
  busy: boolean;error?:string;socialDrafts:Map<string,string>;
};
export const Account = createContext<Connection | null>(null);
export const useAccount = () => useContext(Account);
export async function actionBody(payload: Command) {
  if (!payload) throw Error("Demo controls are unavailable in the beta.");
  let image: string | undefined;
  if (payload.type === "proof" && payload.photo) {
    const blob = pendingImages.get(payload.photo.id);
    if (!blob) throw Error("Select the photo again.");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let raw = "";
    for (let i = 0; i < bytes.length; i += 8192)
      raw += String.fromCharCode(...bytes.slice(i, i + 8192));
    image = btoa(raw);
  }
  return { type: "action", command: payload, image };
}
export async function compressPhoto(file: File) {
  if (
    !file.size ||
    file.size > 25 * 1024 * 1024 ||
    !["image/png", "image/jpeg", "image/webp"].includes(file.type)
  )
    throw Error("Choose a JPEG, WebP or PNG up to 25 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    for (const size of [1280, 960, 720, 540, 360]) {
      const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const result = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.74),
      );
      if (result && result.size <= 160 * 1024) return result;
    }
    throw Error("Choose a smaller photo.");
  } finally {
    bitmap.close();
  }
}
