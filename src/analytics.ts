import {streaks} from '../supabase/functions/_shared/streaks.ts'
import {addDays, localDate, type EngineState} from './engine.ts'

export type Period = 7 | 30 | 90 | 'all'
const ratio = (n:number, d:number) => d ? n / d : null
const counts = () => ({
  priorMissed:0, priorCompleted:0, completed:0, missed:0, excused:0, exceptions:0, extensions:0,
  open:0, extendedOpen:0, reserved:0, protected:0, forfeited:0, returned:0, deposits:0
})
type Counts = ReturnType<typeof counts>
function summary(c:Counts) {
  const scored = c.completed + c.missed
  const resolved = scored + c.excused
  return {...c, resolved, raw:ratio(c.completed,resolved),
    adjusted:ratio(c.completed,scored), exceptionRate:ratio(c.exceptions,resolved)}
}
function group(){
  return {totals:counts(), days:new Map<string, Counts>()}
}
type Group = ReturnType<typeof group>
function day(g:Group, date:string){
  if (!g.days.has(date)) g.days.set(date, counts())
  return g.days.get(date)!
}
export function analytics(s:EngineState, period:Period=30){
  const runs=streaks(s)
  const dateOf=(at:number)=>localDate(at,s.timezone)
  const today=dateOf(s.lastNow)
  const start=period==='all'?null:addDays(today,1-period)
  const within=(date:string)=>(!start || date>=start) && date<=today
  const overall=group()
  const groups=new Map(s.goals.map(g=>[g.id,group()]))
  const extended=new Set<string>()
  for(const r of s.requests){
    if(r.status!=='approved'||r.kind!=='extension') continue
    extended.add(r.occurrenceId)
    const date=dateOf(r.reviewedAt!)
    if(within(date)) for(const g of [overall,groups.get(r.goalId)!]){
      g.totals.extensions++
      day(g,date).extensions++
    }
  }
  const posted=new Set(s.ledger.filter(t=>t.kind==='release'||t.kind==='forfeit').map(t=>t.occurrenceId))
  for(const o of s.occurrences){
    if(o.status==='unfunded') continue
    const pair=[overall,groups.get(o.goalId)!]
    if(o.status==='active'){
      for(const {totals} of pair){
        totals.open++
        totals.reserved+=o.stakeCents
        if(extended.has(o.id)) totals.extendedOpen++
      }
      continue
    }
    const date=dateOf(o.status==='completed'?runs.completedAt(o):
      o.status==='missed'?Math.min(o.dueAt,o.resolvedAt??o.dueAt):o.resolvedAt??o.dueAt)
    for(const g of pair){
      const row=day(g,date)
      row[o.status]++
      if(!within(date)) continue
      g.totals[o.status]++
      if(!posted.has(o.id) && o.status!=='excused'){
        const key=o.status==='missed'?'priorMissed':'priorCompleted'
        g.totals[key]+=o.stakeCents
        row[key]+=o.stakeCents
      }
      if(o.status==='excused'||extended.has(o.id)) g.totals.exceptions++
    }
  }
  // Opening counters have no attributed dates or goals. Never infer transactions.
  for(const t of s.ledger){
    if(t.kind==='opening'||t.kind==='reserve') continue
    const date=dateOf(t.at)
    if(!within(date)) continue
    const key=t.kind==='topup'?'deposits':t.kind==='forfeit'?'forfeited':t.outcome==='excused'?'returned':'protected'
    const goal=t.goalId && groups.get(t.goalId)
    for(const g of goal?[overall,goal]:[overall]){
      g.totals[key]+=t.amountCents
      day(g,date)[key]+=t.amountCents
    }
  }
  const days=[...overall.days].filter(([d])=>within(d)).sort(([a],[b])=>b.localeCompare(a))
  const week=Array.from({length:7},(_,i)=>{
    const date=addDays(today,i-6)
    return {date,pending:runs.pending.has(date),...summary(overall.days.get(date)??counts())}
  })
  return {...summary(overall.totals),...runs.personal,today,start,week,days,
    goals:s.goals.map(goal=>({goal,...summary(groups.get(goal.id)!.totals),...runs.goals.get(goal.id)!}))}
}
