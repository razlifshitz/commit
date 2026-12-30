import { completionTime, localDate, weekStart, type EngineState, type Occurrence } from './engine.ts'

type Run = { current: number; best: number }
const empty = (): Run => ({ current: 0, best: 0 })
function score(run: Run, won: boolean) {
  run.current = won ? run.current + 1 : 0
  run.best = Math.max(run.best, run.current)
}

export function streaks(s: EngineState) {
  const date = (at: number) => localDate(at, s.timezone)
  const pending = new Set<string>()
  const completedAt = completionTime(s)
  for (const e of s.evidence) {
    if (e.status === 'pending') pending.add(date(e.submittedAt))
  }
  const wins = new Set<string>(), misses = new Set<string>()
  const rows = new Map<string, Occurrence[]>()
  for (const o of s.occurrences) {
    if (o.status === 'unfunded') continue
    if (o.status === 'completed') wins.add(date(completedAt(o)))
    if (o.status === 'missed') misses.add(date(Math.min(o.dueAt, o.resolvedAt ?? o.dueAt)))
    if (!rows.has(o.goalId)) rows.set(o.goalId, [])
    rows.get(o.goalId)!.push(o)
  }
  const personal = empty()
  for (const day of [...new Set([...wins, ...misses])].sort()) {
    if (wins.has(day)) score(personal, true)
    else if (!pending.has(day)) score(personal, false)
  }
  const goals = new Map<string, Run>()
  for (const g of s.goals) {
    const run = empty()
    goals.set(g.id, run)
    const scheduled = (rows.get(g.id) ?? []).sort((a,b) => a.opensAt - b.opensAt)
    if (g.frequency !== 'Flexible weekly') {
      for (const o of scheduled) {
        if (o.status === 'completed' || o.status === 'missed') score(run, o.status === 'completed')
      }
      continue
    }
    // Extensions and delayed decisions stay attached to the original batch.
    const weeks = new Map<string, Occurrence[]>()
    for (const o of scheduled) {
      const week = weekStart(localDate(o.opensAt, g.timezone))
      if (!weeks.has(week)) weeks.set(week, [])
      weeks.get(week)!.push(o)
    }
    for (const batch of weeks.values()) {
      if (batch.some(o => o.status === 'missed')) score(run, false)
      else if (batch.filter(o => o.status === 'completed').length >= g.weeklyTarget) score(run, true)
      // Pending, partial and excused weeks preserve the run without adding a win.
    }
  }
  return { personal, goals, pending, completedAt }
}
