import { isBeta } from "./cloud";
import { useEffect, useState } from "react";
import { loadPhoto } from "./photoStore";
import type { PhotoRef } from "./engine";
export function EvidencePhoto({
  photo,
  ownerId,
  deferred = false,
}: {
  photo: PhotoRef;
  ownerId?: string;
  deferred?: boolean;
}) {
  const [show, setShow] = useState(!isBeta || !deferred);
  const [url, setUrl] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true,
      objectUrl = "";
    setUrl("");
    setError("");
    if (!show) return;
    if (photo.expired) {
      setError("Photo removed after 90 days.");
      return;
    }
    void loadPhoto(photo.id, ownerId)
      .then((blob) => {
        if (active) {
          objectUrl = URL.createObjectURL(blob);
          setUrl(objectUrl);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [ownerId, photo.id, photo.expired, show]);
  if (!show)
    return (
      <button className="text-link" onClick={() => setShow(true)}>
        View photo · {Math.ceil(photo.size / 1024)} KB
      </button>
    );
  return (
    <figure className="evidence-photo">
      {url ? (
        <>
          <img src={url} alt={`Submitted evidence: ${photo.name}`} />
          <a href={url} download={photo.name}>
            Download saved photo
          </a>
        </>
      ) : (
        <p className="muted">{error || "Loading photo…"}</p>
      )}
      <figcaption>
        {photo.name} · {Math.ceil(photo.size / 1024)} KB
        {!isBeta && " · Saved on this device"}
      </figcaption>
    </figure>
  );
}
