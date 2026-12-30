import {test} from 'node:test';
import assert from 'node:assert/strict';
import {seedState,getWallet,createGoal,reconcile,wallTime,localDate,changeGoal,assertState,goalViews,openingSnapshot} from '../src/engine.ts';
const tz='Asia/Jerusalem';
const at=(d,t='12:00')=>wallTime(d,t,tz);
const base=()=>openingSnapshot({...seedState(1000),goals:[],occurrences:[],balanceCents:50000,forfeitedCents:0,protectedCents:0});
const draft=(changes={})=>({title:'Run',frequency:'Daily',days:[0,2,4],weeklyTarget:3,date:'2026-12-31',time:'20:00',endDate:null,stake:25,verification:'Self',strictness:'Strict',friend:'',evidence:'Self verification',proof:'Confirm completion',...changes});
test('seed preserves wallet and two today tasks plus completed meditation',()=>{const s=seedState(1000);assert.deepEqual(getWallet(s),{available:425,reserved:75,atRisk:35,total:500});assert.equal(goalViews(s).filter(g=>g.status==='active').length,2);assert.equal(goalViews(s).find(g=>g.id==='meditate').status,'completed');assertState(s)});
test('one-time reserves immediately and forfeits exactly once at deadline',()=>{let s=createGoal(base(),draft({frequency:'One-time',date:'2026-12-29',stake:12.34}),at('2026-12-28'),'x');assert.equal(getWallet(s).reserved,12.34);s=reconcile(s,at('2026-12-29','20:00'));assert.equal(s.balanceCents,48766);assert.equal(s.forfeitedCents,1234);assert.deepEqual(reconcile(s,at('2026-12-29','20:00')),s);assert.equal(s.occurrences[0].status,'missed')});
test('daily catch-up generates every missed day, preserving cents and idempotence',()=>{let s=createGoal(base(),draft({stake:1.01}),at('2026-12-28'),'daily');s=reconcile(s,at('2026-12-31','20:01'));assert.equal(s.occurrences.length,4);assert.equal(s.forfeitedCents,404);assert.equal(s.balanceCents,49596);assert.equal(getWallet(s).reserved,0);assert.deepEqual(reconcile(s,s.lastNow),s)});
test('specific days match Monday, Wednesday, Friday and include end date',()=>{let s=createGoal(base(),draft({frequency:'Specific days',endDate:'2027-01-01'}),at('2026-12-28'),'days');s=reconcile(s,at('2027-01-05'));assert.deepEqual(s.occurrences.map(o=>localDate(o.dueAt,tz)),['2026-12-28','2026-12-30','2027-01-01']);assert.equal(s.forfeitedCents,7500)});
test('past daily deadline starts tomorrow instead of charging immediately',()=>{let s=createGoal(base(),draft({time:'09:00'}),at('2026-12-28'),'next');assert.equal(s.occurrences.length,0);s=reconcile(s,at('2026-12-29','08:00'));assert.equal(s.occurrences.length,1);assert.equal(s.occurrences[0].status,'active')});
test('weekly target reserves slots atomically, uses Sunday-Saturday and clips fixed end',()=>{let s=createGoal(base(),draft({frequency:'Flexible weekly',weeklyTarget:3,endDate:'2026-12-30'}),at('2026-12-28'),'weekly');assert.equal(getWallet(s).reserved,75);assert.equal(s.occurrences.length,3);assert.equal(localDate(s.occurrences[0].dueAt,tz),'2026-12-30');s=reconcile(s,at('2026-12-30','20:00'));assert.equal(s.forfeitedCents,7500);assert.equal(getWallet(s).reserved,0);assert.equal(reconcile(s,at('2027-01-05')).occurrences.length,3)});
test('weekly deadline opens new target next Sunday, not daily',()=>{let s=createGoal(base(),draft({frequency:'Flexible weekly',weeklyTarget:2}),at('2026-12-30'),'weekly');s=reconcile(s,at('2027-01-03'));assert.equal(s.occurrences.length,4);assert.equal(s.occurrences.filter(o=>o.status==='missed').length,2);assert.equal(getWallet(s).reserved,50)});
test('insufficient current funds reject atomically; future unfunded occurrences never deduct',()=>{const original=base();assert.throws(()=>createGoal(original,draft({frequency:'Flexible weekly',stake:200}),at('2026-12-28'),'too-big'),/Not enough/);assert.equal(original.goals.length,0);let s=createGoal(openingSnapshot({...base(),balanceCents:2500}),draft(),at('2026-12-28'),'poor');s=reconcile(s,at('2026-12-30','21:00'));assert.equal(s.forfeitedCents,2500);assert.equal(s.balanceCents,0);assert.equal(s.occurrences.filter(o=>o.status==='unfunded').length,2);assertState(s)});
test('pause retains existing deadline; resume skips paused days and avoids duplicates',()=>{let s=createGoal(base(),draft(),at('2026-12-28'),'pause');s=changeGoal(s,'pause','pause',at('2026-12-28','13:00'));s=reconcile(s,at('2026-12-30'));assert.equal(s.occurrences.length,1);assert.equal(s.forfeitedCents,2500);s=changeGoal(s,'pause','resume',at('2026-12-30'));assert.equal(s.occurrences.length,2);s=changeGoal(s,'pause','resume',at('2026-12-30'));assert.equal(s.occurrences.length,2)});
test('cancel forfeits unresolved funds, preserves history, disallows resuming',()=>{let s=createGoal(base(),draft({frequency:'Flexible weekly'}),at('2026-12-28'),'cancel');s=changeGoal(s,'cancel','cancel',at('2026-12-28','13:00'));assert.equal(s.balanceCents,42500);assert.equal(getWallet(s).reserved,0);assert.equal(reconcile(s,at('2027-01-11')).occurrences.length,3);assert.throws(()=>changeGoal(s,'cancel','resume',s.lastNow),/cannot be restarted/)});
test('reject bad inputs and expired one-time dates',()=>{for(const change of [{stake:0},{stake:NaN},{stake:1.001},{time:'25:01'},{frequency:'Specific days',days:[]},{weeklyTarget:0},{title:' '},{frequency:'One-time',date:'2026-02-30'},{frequency:'One-time',date:'2026-12-28',time:'11:59'},{endDate:'2026-12-27'},{frequency:'Specific days',days:[1],endDate:'2026-12-28'}])assert.throws(()=>createGoal(base(),draft(change),at('2026-12-28'),'invalid'));});
test('DST spring gap moves forward; repeated autumn time uses first instant',()=>{const zone='America/New_York';assert.equal(new Date(wallTime('2027-03-14','02:30',zone)).toISOString(),'2027-03-14T07:30:00.000Z');assert.equal(new Date(wallTime('2027-11-07','01:30',zone)).toISOString(),'2027-11-07T05:30:00.000Z');});
test('reconciliation survives JSON reload and never rewinds or duplicates charges',()=>{let s=createGoal(base(),draft(),at('2026-12-28'),'reload');s=reconcile(s,at('2026-12-30'));const copy=JSON.parse(JSON.stringify(s));assertState(copy);assert.deepEqual(reconcile(copy,at('2026-12-29')),s);assert.deepEqual(reconcile(copy,s.lastNow),s)});
test('corrupt stored data is rejected',()=>{assert.throws(()=>assertState({version:1}));const s=seedState();s.occurrences.push({...s.occurrences[0]});assert.throws(()=>assertState(s),/Duplicate/)});
test('chronological reconciliation agrees with opening the app daily',()=>{let once=createGoal(base(),draft({stake:100}),at('2026-12-28'),'a');once=createGoal(once,draft({frequency:'Flexible weekly',weeklyTarget:2,stake:80}),at('2026-12-28'),'b');let daily=structuredClone(once);for(const d of ['2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03','2027-01-04'])daily=reconcile(daily,at(d));once=reconcile(once,at('2027-01-04'));assert.deepEqual(once,daily);assertState(once)});
test('weekly pause and resume does not duplicate or refill target slots',()=>{let s=createGoal(base(),draft({frequency:'Flexible weekly'}),at('2026-12-28'),'weekpause');s=changeGoal(s,'weekpause','pause',at('2026-12-29'));s=changeGoal(s,'weekpause','resume',at('2026-12-30'));assert.equal(s.occurrences.length,3);assert.equal(getWallet(s).reserved,75)});
test('daily local deadline stays at same wall time across DST',()=>{const zone='America/New_York',now=wallTime('2027-03-13','12:00',zone);let s={...base(),timezone:zone,lastNow:now};s=createGoal(s,draft({time:'20:00',stake:1,endDate:'2027-03-15'}),now,'dst');s=reconcile(s,wallTime('2027-03-15','21:00',zone));assert.deepEqual(s.occurrences.map(o=>new Date(o.dueAt).toISOString()),['2027-03-14T01:00:00.000Z','2027-03-15T00:00:00.000Z','2027-03-16T00:00:00.000Z']);});

test('Sunday migration keeps legacy session IDs and stakes, then rolls over exactly once',()=>{
 const now=at('2026-12-30')
 let s=createGoal(base(),draft({frequency:'Flexible weekly',weeklyTarget:4,stake:15}),now,'old')
 s.goals[0].cursor='2027-01-04'
 for(const o of s.occurrences){
   const id=o.id.replace('2026-12-27','2026-12-28')
   const t=s.ledger.find(t=>t.occurrenceId===o.id)
   t.id='reserve:'+id;t.occurrenceId=id;o.id=id;o.dueAt=at('2027-01-03','20:00')
 }
 const moved=reconcile(s,now)
 assertState(moved)
 assert.deepEqual(moved.ledger,s.ledger)
 assert.equal(moved.goals[0].cursor,'2027-01-03')
 assert.ok(moved.occurrences.every(o=>o.dueAt===at('2027-01-02','20:00')))
 assert.deepEqual(reconcile(moved,now),moved)
 const resumed=changeGoal(changeGoal(moved,'old','pause',now),'old','resume',now)
 assert.equal(resumed.occurrences.length,4)
 const sat=reconcile(resumed,at('2027-01-02','20:00'))
 assert.equal(getWallet(sat).reserved,0)
 const sun=reconcile(sat,at('2027-01-03','00:00'))
 assert.equal(sun.occurrences.length,8)
 assert.equal(getWallet(sun).reserved,60)
 assert.equal(sun.occurrences.at(-1).dueAt,at('2027-01-09','20:00'))
 assert.deepEqual(reconcile(sun,sun.lastNow),sun)
})

test('Sunday picker value stays 6, and the Saturday deadline stays local across Israel DST',()=>{
 const start=at('2027-03-21','09:00')
 let s=createGoal(base(),draft({frequency:'Specific days',days:[6]}),start,'sundays')
 s=createGoal(s,draft({frequency:'Flexible weekly',weeklyTarget:1}),start,'weekly')
 assert.equal(s.occurrences.find(o=>o.goalId==='sundays').dueAt,at('2027-03-21','20:00'))
 assert.equal(s.occurrences.find(o=>o.goalId==='weekly').dueAt,at('2027-03-27','20:00'))
 s=reconcile(s,at('2027-03-28','00:00'))
 assert.equal(s.occurrences.filter(o=>o.status==='active').length,2)
 assert.equal(s.occurrences.find(o=>o.goalId==='weekly'&&o.status==='active').dueAt,at('2027-04-03','20:00'))
})
