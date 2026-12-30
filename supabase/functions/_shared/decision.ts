import type { EvidenceSubmission, ExceptionRequest } from "./engine.ts";

export function decisionMessage(
  row: EvidenceSubmission | ExceptionRequest,
  title: string,
) {
  const name = row.reviewer?.trim().split(/\s+/)[0] || "Your friend";
  const goal = title?.replace(/\s+/g, " ").trim() || "your goal";
  if (row.status === "cancelled")
    return `Your request for “${goal}” was cancelled.`;
  if (row.status === "expired") return `Your request for “${goal}” expired.`;
  if (row.status === "inconclusive")
    return `Your proof for “${goal}” needs another look.`;
  const verb = row.status === "rejected" ? "declined" : "approved";
  const what =
    row.kind === "extension"
      ? "extension request"
      : row.kind === "excuse"
        ? "excuse"
        : "proof";
  if (what === "proof" && /^gym$/i.test(goal))
    return `${name} ${verb} your gym session.`;
  return `${name} ${verb} your ${what} for “${goal}”.`;
}
