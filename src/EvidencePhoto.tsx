import { isBeta } from "./cloud";
import { useEffect, useState, useRef } from "react";
import { loadPhoto } from "./photoStore";
import type { PhotoRef } from "./engine";
export function EvidencePhoto({
  photo,
  ownerId,
  deferred = false,
  lazy = false,
}: {
  photo: PhotoRef;
  ownerId?: string;
  deferred?: boolean;
  lazy?: boolean;
}) {
  const sentinel = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(
    !lazy || typeof IntersectionObserver === "undefined",
  );
  useEffect(() => {
    if (near || !sentinel.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: "280px" },
    );
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [near]);
  const [show, setShow] = useState(!isBeta || !deferred);
  const [url, setUrl] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true,
      objectUrl = "";
    setUrl("");
    setError("");
    if (!show || !near) return;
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
  }, [ownerId, photo.id, photo.expired, show, near]);
  if (!near)
    return (
      <div
        ref={sentinel}
        style={{ minHeight: 180 }}
        aria-label="Photo evidence"
      />
    );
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
