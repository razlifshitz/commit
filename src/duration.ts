export function duration(n: number, frequency = "Daily") {
  const unit = frequency === "Flexible weekly" ? "week" : frequency === "Specific days" || frequency === "One-time" ? "completion" : "day"
  return n + " " + unit + (n === 1 ? "" : "s")
}
