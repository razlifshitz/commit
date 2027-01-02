import { useState } from "react";
import { Checkbox, FormControlLabel, TextField } from "@mui/material";
import { activity, type Metrics } from "../supabase/functions/_shared/activity";
import type { Share } from "../supabase/functions/_shared/social";
import { icons } from "./goalIcons";
import type { Goal } from "./engine";
import { useAccount } from "./cloud";
import "./social.css";
export function toggle(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}
function time(t: number) {
  return [Math.floor(t / 3600) || null, Math.floor(t / 60) % 60, t % 60]
    .filter((x) => x !== null)
    .map((v, i) => String(v).padStart(i ? 2 : 1, "0"))
    .join(":");
}
export function ActivityCard({
  title,
  metrics: m,
  at,
}: {
  title: string;
  metrics: Metrics;
  at?: number;
}) {
  const { kind, unit, distance } = activity(title),
    Icon = icons[kind];
  const automatic = !m.amount && !m.seconds && !m.detail;
  if (automatic && !at) return null;
  return (
    <div className={"act-card act-" + kind}>
      <div className="act-ink" aria-hidden>
        {distance ? (
          <svg viewBox="0 0 150 160">
            {Array.from({ length: 8 }, (_, i) => (
              <path
                key={i}
                d={`M${25 + i * 12} 175 Q-35 85 170 ${-22 + i * 12}`}
                stroke="currentColor"
                strokeWidth={i === 4 ? 5 : 2}
                opacity={i === 4 ? 1 : 0.26}
                fill="none"
              />
            ))}
          </svg>
        ) : (
          <Icon size={100} strokeWidth={1.2} />
        )}
      </div>
      {(!automatic || !at) && (
        <strong>
          <Icon size={16} />
          {at
            ? new Date(at).toLocaleDateString("en-US", {
                weekday: "short",
                month: "short",
                day: "numeric",
              })
            : title}
        </strong>
      )}
      <div className="act-main">
        {automatic ? (
          <>
            {new Date(at!).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
            })}
            <span>
              {" "}
              ·{" "}
              {new Date(at!).toLocaleTimeString(undefined, {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </>
        ) : m.amount ? (
          <>
            {m.amount} <span>{unit}</span>
          </>
        ) : m.seconds ? (
          time(m.seconds)
        ) : (
          m.detail
        )}
      </div>
      {m.amount && m.seconds ? (
        <div className="act-values">
          <span>
            {time(m.seconds)}
            <small>Time</small>
          </span>
          {distance && (
            <span>
              {time(Math.round(m.seconds / m.amount))} / km
              <small>Avg. pace</small>
            </span>
          )}
        </div>
      ) : null}
      {(m.amount || m.seconds) && m.detail ? <div>{m.detail}</div> : null}
      <small>{automatic ? "Check-in time" : "Entered manually"}</small>
    </div>
  );
}
export function ShareFields({
  goal,
  value,
  onChange,
}: {
  goal?: Goal;
  value?: Share;
  onChange: (s: Share) => void;
}) {
  const [minutes, setMinutes] = useState(
    value?.metrics?.seconds
      ? String(Math.floor(value.metrics.seconds / 60))
      : "",
  );
  const [seconds, setSeconds] = useState(
    value?.metrics?.seconds ? String(value.metrics.seconds % 60) : "",
  );
  const groups = useAccount()?.data.social?.groups;
  if (!groups?.length || !goal) return null;
  const s = value ?? { groups: goal.sharedGroups || [], proof: [] },
    m = s.metrics ?? {};
  const { label, unit } = activity(goal.title);
  const change = (metrics: Metrics) =>
    onChange({ ...s, metrics: { ...m, ...metrics } });
  return (
    <fieldset className="share-fields">
      <legend>Share this check-in</legend>
      {groups.map((g) => (
        <div key={g.id}>
          <FormControlLabel
            label={g.name}
            control={
              <Checkbox
                disabled={goal.reviewGroup === g.id}
                checked={s.groups.includes(g.id)}
                onChange={() =>
                  onChange({
                    ...s,
                    groups: toggle(s.groups, g.id),
                    proof: s.proof.filter((x) => x !== g.id),
                  })
                }
              />
            }
          />
          {s.groups.includes(g.id) &&
            goal.verification !== "Self" &&
            (goal.reviewGroup === g.id ? (
              <small>
                Group reviewers see your proof. One approval counts.
              </small>
            ) : (
              <FormControlLabel
                label={"Show proof to everyone in " + g.name}
                control={
                  <Checkbox
                    checked={s.proof.includes(g.id)}
                    onChange={() =>
                      onChange({ ...s, proof: toggle(s.proof, g.id) })
                    }
                  />
                }
              />
            ))}
        </div>
      ))}
      {!!s.groups.length && (
        <>
          <small>
            {groups
              .filter((g) => s.groups.includes(g.id))
              .map((g) => g.name)
              .join(", ")}{" "}
            will see your caption and details.{" "}
            {goal.verification !== "Self" && (
              <>
                Proof goes to {goal.friend}
                {s.proof.length
                  ? " and " +
                    groups
                      .filter((g) => s.proof.includes(g.id))
                      .map((g) => g.name)
                      .join(", ")
                  : " only"}
                . Only your selected reviewers can approve.
              </>
            )}
          </small>
          <TextField
            size="small"
            label="Caption (optional)"
            value={s.caption || ""}
            onChange={(e) => onChange({ ...s, caption: e.target.value })}
            slotProps={{ htmlInput: { maxLength: 280 } }}
          />
          <details>
            <summary>Add activity details</summary>
            <div className="act-inputs">
              {unit && (
                <TextField
                  size="small"
                  type="number"
                  label={
                    unit === "km"
                      ? "Distance (km)"
                      : unit[0].toUpperCase() + unit.slice(1)
                  }
                  slotProps={{
                    htmlInput: {
                      min: unit === "km" ? 0.01 : 1,
                      step: unit === "km" ? "any" : 1,
                    },
                  }}
                  error={
                    m.amount !== undefined &&
                    (m.amount <= 0 ||
                      m.amount > 1e7 ||
                      (unit !== "km" && !Number.isInteger(m.amount)))
                  }
                  helperText={
                    unit === "km"
                      ? "Positive distance"
                      : "Whole numbers above zero"
                  }
                  value={m.amount ?? ""}
                  onChange={(e) =>
                    change({
                      amount: e.target.value ? +e.target.value : undefined,
                    })
                  }
                />
              )}
              <TextField
                size="small"
                label={label}
                value={m.detail || ""}
                onChange={(e) => change({ detail: e.target.value })}
                slotProps={{ htmlInput: { maxLength: 90 } }}
              />
              <TextField
                type="number"
                size="small"
                label="Minutes"
                value={minutes}
                slotProps={{ htmlInput: { min: 0, max: 10079 } }}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isInteger(v) && v >= 0 && v <= 10079) {
                    setMinutes(e.target.value);
                    change({ seconds: v * 60 + Number(seconds) || undefined });
                  }
                }}
              />
              <TextField
                type="number"
                size="small"
                label="Seconds"
                value={seconds}
                helperText="0–59"
                slotProps={{ htmlInput: { min: 0, max: 59 } }}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isInteger(v) && v >= 0 && v < 60) {
                    setSeconds(e.target.value);
                    change({ seconds: Number(minutes) * 60 + v || undefined });
                  }
                }}
              />
            </div>
          </details>
          <ActivityCard title={goal.title} metrics={m} />
        </>
      )}
    </fieldset>
  );
}
