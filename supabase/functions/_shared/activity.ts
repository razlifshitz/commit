import { goalIcon } from "./goalIcon.ts";
export type Metrics = { amount?: number; seconds?: number; detail?: string };
export function activity(title: string) {
  const kind = goalIcon(title);
  const distance = ["bike", "run", "swim"].includes(kind);
  const unit = distance
    ? "km"
    : kind === "book"
      ? "pages"
      : kind === "write"
        ? "words"
        : kind === "water"
          ? "ml"
          : kind === "gym"
            ? "sets"
            : "";
  const label =
    (
      {
        book: "Book title",
        gym: "Workout",
        music: "Song or exercise",
        mind: "Technique",
        project: "Milestone",
        code: "Milestone",
        study: "Topic",
        food: "Meal",
        write: "Piece",
        yoga: "Practice",
      } as Record<string, string>
    )[kind] || "Highlight";
  return { kind, distance, unit, label };
}
export function metricsFor(title: string, m: Metrics = {}): Metrics {
  const { unit } = activity(title);
  const { amount, seconds, detail } = m;
  if (
    amount !== undefined &&
    (!unit ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      amount > 1e7 ||
      (unit !== "km" && !Number.isInteger(amount)))
  )
    throw Error("Check the activity amount.");
  if (
    seconds !== undefined &&
    (!Number.isInteger(seconds) || seconds < 1 || seconds > 604800)
  )
    throw Error("Check the duration.");
  if (
    detail !== undefined &&
    (typeof detail !== "string" || detail.length > 90)
  )
    throw Error("Keep your highlight under 91 characters.");
  return { amount, seconds, detail: detail?.trim() };
}
