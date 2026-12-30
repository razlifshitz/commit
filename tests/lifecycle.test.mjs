import {test} from 'node:test'
import assert from 'node:assert/strict'
import {
  assertState,cancellationStake,changeGoal,createGoal,getWallet,goalViews,
  migrateState,openingSnapshot,reconcile,releaseOccurrence,requestException,
  reviewEvidence,reviewException,seedState,submitEvidence,topUp,wallTime
} from '../src/engine.ts'
import {analytics} from '../src/analytics.ts'

const at=(day,time='12:00')=>wallTime(day,time,'Asia/Jerusalem')
const friend={kind:'friend',name:'Alex'}
const view=(s,id)=>goalViews(s).find(g=>g.id===id)
function reload(s){
  assertState(s)
  const saved=JSON.stringify(s)
  const result=migrateState(JSON.parse(saved))
  assert.equal(JSON.stringify(result),saved)
  return result
}
const empty=()=>openingSnapshot({...seedState(),goals:[],occurrences:[],protectedCents:0,forfeitedCents:0})
const draft=(overrides={})=>({
  title:'Practice guitar',frequency:'One-time',days:[0],weeklyTarget:3,date:'2026-12-28',time:'20:00',
  endDate:null,stake:5,verification:'Self',strictness:'Balanced',friend:'Alex',
  evidence:'Self verification',proof:'Practice for fifteen minutes.',...overrides
})
test('creation, reload, self completion, pending friend proof, rollover and late acceptance reconcile',()=>{
  let s=seedState()
  s=reload(createGoal(s,draft(),s.lastNow,'practice'))
  assert.equal(getWallet(s).available,420)
  s=releaseOccurrence(s,view(s,'practice').occurrence.id,s.lastNow)
  assert.equal(getWallet(s).available,425)
  const old=view(s,'read').occurrence.id
  s=submitEvidence(s,old,{text:'Read pages 1–20.'},s.lastNow,'book')
  s=reload(reconcile(s,at('2026-12-29')))
  assert.equal(view(s,'read').pendingCount,2)
  assert.notEqual(view(s,'read').occurrence.id,old)
  assert.equal(view(s,'read').dueAt,at('2026-12-29','23:00'))
  assert.equal(view(s,'practice').status,'completed')
  assert.deepEqual(getWallet(s),{available:375,reserved:100,atRisk:50,total:475})
  s=reload(reviewEvidence(s,'book','accepted',friend,s.lastNow))
  assert.deepEqual(getWallet(s),{available:385,reserved:90,atRisk:50,total:475})
  assert.equal(analytics(s).adjusted,.75)
  assert.equal(analytics(s).protected,1500)
  assert.equal(analytics(s).forfeited,2500)
  assert.deepEqual(reconcile(s,s.lastNow),s)
})
test('an overdue self task awaiting an exception never blocks the next daily completion',()=>{
  let s=empty()
  s=createGoal(s,draft({frequency:'Daily'}),s.lastNow,'daily')
  const original=view(s,'daily').occurrence.id
  s=requestException(s,original,'excuse','Sick at home',s.lastNow,'r')
  s=reconcile(s,at('2026-12-29'))
  const next=view(s,'daily').occurrence.id
  assert.notEqual(next,original)
  s=releaseOccurrence(s,next,s.lastNow)
  assert.equal(view(s,'daily').engineStatus,'Pending exception')
  s=reload(reviewException(s,'r','approved',friend,s.lastNow))
  assert.equal(analytics(s).completed,1)
  assert.equal(analytics(s).excused,1)
  assert.equal(getWallet(s).reserved,0)
})
test('settled weekly slots stay settled and the next deadline is in the next week',()=>{
  let s=empty()
  s=createGoal(s,draft({frequency:'Flexible weekly',weeklyTarget:2}),s.lastNow,'weekly')
  for(const o of s.occurrences)s=releaseOccurrence(s,o.id,s.lastNow)
  s=reload(reconcile(s,at('2026-12-29')))
  assert.equal(view(s,'weekly').dueAt,at('2027-01-09','20:00'))
  assert.equal(view(s,'weekly').status,'upcoming')
  assert.equal(getWallet(s).reserved,0)
})
test('cancellation requires a fresh amount after concurrent release or daily rollover',()=>{
  let s=empty()
  s=createGoal(s,draft({frequency:'Daily'}),s.lastNow,'daily')
  const quote=cancellationStake(s,'daily')
  s=releaseOccurrence(s,s.occurrences[0].id,s.lastNow)
  assert.throws(()=>changeGoal(s,'daily','cancel',s.lastNow,quote),/amount changed/)
  assert.throws(()=>changeGoal(s,'daily','cancel',at('2026-12-29'),0),/amount changed/)
  s=reload(changeGoal(s,'daily','cancel',s.lastNow,0))
  assert.equal(s.forfeitedCents,0)
  assert.equal(reconcile(s,at('2027-01-05')).occurrences.length,1)
})
test('weekly extension, excuse, simulated AI retry and miss settle exactly once',()=>{
  let s=empty()
  s=createGoal(s,draft({frequency:'Flexible weekly',verification:'Simulated AI',evidence:'Written evidence'}),s.lastNow,'w')
  const [a,b,c]=s.occurrences
  for(const [o,kind] of [[a,'extension'],[b,'excuse']]){
    s=requestException(s,o.id,kind,'Travel delay',s.lastNow,kind)
    s=reload(reviewException(s,kind,'approved',friend,s.lastNow))
  }
  s=changeGoal(s,'w','pause',s.lastNow)
  s=reconcile(s,at('2027-01-03'))
  assert.equal(s.occurrences.find(o=>o.id===c.id).status,'missed')
  for(const verdict of ['inconclusive','accepted']){
    s=submitEvidence(s,a.id,{text:'Practiced today'},s.lastNow,verdict)
    s=reload(reviewEvidence(s,verdict,verdict,{kind:'ai'},s.lastNow))
  }
  assert.equal(analytics(s).adjusted,.5)
  assert.equal(analytics(s).exceptionRate,2/3)
  assert.equal(analytics(s).returned,500)
  assert.equal(getWallet(s).total,495)
  assert.equal(s.ledger.filter(t=>t.kind==='release').length,2)
})
test('an unfunded day is visible until a top-up restores the current reservation',()=>{
  let s=empty()
  s=createGoal(s,draft({frequency:'Daily',stake:500}),s.lastNow,'d')
  s=reconcile(s,at('2026-12-29'))
  assert.equal(view(s,'d').engineStatus,'Unfunded')
  s=reload(topUp(s,500,s.lastNow,'refill'))
  assert.equal(view(s,'d').status,'active')
  assert.equal(getWallet(s).reserved,500)
  assert.equal(s.forfeitedCents,50000)
})
test('cancelled unfunded tasks never advertise an available refill or charge on top-up',()=>{
  let s=empty()
  s=createGoal(s,draft({frequency:'Daily',stake:500}),s.lastNow,'d')
  s=reconcile(s,at('2026-12-29'))
  s=changeGoal(s,'d','cancel',s.lastNow,0)
  s=reload(topUp(s,500,s.lastNow,'later'))
  assert.equal(view(s,'d').due,'Cancelled')
  assert.equal(view(s,'d').engineStatus,'cancelled')
  assert.equal(getWallet(s).available,500)
})

test('Saturday extension remains in its original week while the new Sunday batch opens',()=>{
 const start=at('2026-12-30')
 let s=createGoal(empty(),draft({frequency:'Flexible weekly',weeklyTarget:1}),start,'extend-week')
 const original=s.occurrences[0].id
 s=requestException(s,original,'extension','Away until Sunday',start,'more-time')
 s=reviewException(s,'more-time','approved',friend,start)
 s=reload(reconcile(s,at('2027-01-03','00:00')))
 assert.equal(s.occurrences.length,2)
 assert.equal(s.occurrences[0].dueAt,at('2027-01-03','20:00'))
 assert.equal(s.occurrences[1].dueAt,at('2027-01-09','20:00'))
 s=releaseOccurrence(s,original,s.lastNow)
 assert.equal(analytics(s).goals[0].current,1)
 assert.equal(getWallet(s).reserved,5)
 assert.equal(s.occurrences[1].status,'active')
})
