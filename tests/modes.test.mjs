import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fresh,applyCommand,decide,progress,inbox} from '../supabase/functions/_shared/beta.ts'
import {assertState, getWallet,hasWallet,openingSnapshot,reconcile,wallTime,migrateState} from '../src/engine.ts'
import {analytics} from '../src/analytics.ts'
import {planningAlerts} from '../supabase/functions/_shared/planning.ts'
const now=wallTime("2026-12-30","08:00","Asia/Jerusalem")
const id=()=>crypto.randomUUID(),friend={name:'Nir',id:id()},ink=[[1,2,30,10,45,9]]
const make=(s,changes={},editId)=>applyCommand(s,{id:id(),type:'create',ink,editId,draft:{title:'Gym',mode:'commitment',stake:0,frequency:'Flexible weekly',weeklyTarget:4,time:'20:00',date:'2026-12-30',days:[],endDate:null,verification:'Self',strictness:'Strict',evidence:'Self verification',proof:'Go to gym',...changes}},now,friend.name)
test('zero-balance accounts can complete, plan and miss without wallet activity',()=>{
 const empty=openingSnapshot({...fresh(now),balanceCents:0})
 let s=make(empty)
 assert.equal(hasWallet(s),false)
 assert.equal(s.occurrences.length,4)
 assert.ok(planningAlerts(s,now).every(a=>!a.message.includes('₪')))
 s=applyCommand(s,{type:'plan',id:s.goals[0].id,occurrence:s.occurrences[0].id,date:'2026-12-30',choice:'plan'},now,null)
 s=applyCommand(s,{type:'complete',id:s.occurrences[0].id},now,null)
 assert.equal(analytics(s).current,1)
 s=reconcile(s,wallTime('2027-01-02','20:01',s.timezone))
 assert.equal(analytics(s).missed,3)
 assert.equal(analytics(s).current,0)
 assert.deepEqual(s.ledger,empty.ledger)
 assert.deepEqual(migrateState(JSON.parse(JSON.stringify(s))),s)
})
test('friend approval, excuse and quit preserve wallet, progress and history',()=>{
 let s=make(fresh(now),{verification:'Friend',evidence:'Written evidence',strictness:'Balanced'})
 s.goals[0].reviewerIds=[friend.id]
 const proof=id(),excuse=id()
 s=applyCommand(s,{type:'proof',id:proof,occurrence:s.occurrences[0].id,text:'Legs and back'},now,friend.name)
 assert.equal(inbox(s,friend.name,friend.id)[0].stake,0)
 s=decide(s,{type:'review',id:proof,kind:'proof',verdict:'accepted',feedback:'Great!'},now,friend,null)
 s=applyCommand(s,{type:'exception',kind:'excuse',id:excuse,text:'Feeling ill',occurrence:s.occurrences[1].id},now,friend.name)
 s=decide(s,{type:'review',id:excuse,kind:'exception',verdict:'approved',feedback:''},now,friend,null)
 s=applyCommand(s,{type:'quit',id:s.goals[0].id,reasons:['My priorities changed'],note:'',ink,expectedStake:0},now,friend.name)
 assert.equal(progress(s,friend.id,null)[0].done,1)
 assert.equal(analytics(s).excused,1)
 assert.equal(analytics(s).missed,2)
 assert.equal(s.ledger.length,1)
 assertState(s)
})
test('only virtual stakes create wallet entries in a mixed account',()=>{
 const s=make(make(fresh(now)),{mode:'stake',stake:15,frequency:'Daily'})
 assert.equal(hasWallet(s),true)
 assert.equal(getWallet(s).reserved,15)
 const done=applyCommand(s,{type:'complete',id:s.occurrences[0].id},now,null)
 assert.deepEqual(done.ledger,s.ledger)
 const closed=reconcile(done,now+13*3600000)
 assert.equal(getWallet(closed).total,485)
 assert.equal(closed.ledger.length,3)
 assertState(closed)
})
test('switching modes only affects future tasks, including for legacy stakes',()=>{
 let s=make(fresh(now),{mode:undefined,stake:5,frequency:'Daily'})
 s=make(s,{frequency:'Daily'},s.goals[0].id)
 assert.equal(getWallet(s).reserved,5)
 s=reconcile(s,now+86400000)
 assert.equal(getWallet(s).reserved,0)
 assert.equal(s.occurrences.at(-1).stakeCents,0)
 assert.equal(s.forfeitedCents,500)
 assertState(s)
})
test('mode and stake must agree for both goals and saved occurrences',()=>{
 for(const change of [{mode:'stake'},{stake:12},{mode:'unknown'},{stake:-1}])assert.throws(()=>make(fresh(now),change))
 const s=make(fresh(now))
 s.occurrences[0].stakeCents=100
 assert.throws(()=>assertState(s))
})

test('a stale decline cannot become a final rejection or cross a deadline silently',()=>{
 const other={id:id(),name:'Casey'}
 let s=make(fresh(now),{verification:'Friend',evidence:'Written evidence',mode:'stake',stake:15,weeklyTarget:1})
 s.goals[0].reviewerIds=[friend.id,other.id]
 const proof=id()
 s=applyCommand(s,{type:'proof',id:proof,occurrence:s.occurrences[0].id,text:'Legs and back'},now,friend.name)
 const reject={type:'review',id:proof,kind:'proof',verdict:'rejected',feedback:'',expectedRemaining:2,beforeDeadline:true}
 assert.equal(inbox(s,friend.name,friend.id)[0].remainingReviewers,2)
 s=decide(s,reject,now,friend,null)
 assert.equal(inbox(s,friend.name,other.id)[0].remainingReviewers,1)
 assert.throws(()=>decide(s,reject,now,other,null),/conditions changed/)
 const after=s.evidence[0].deadlineAt+1
 assert.throws(()=>decide(s,{...reject,expectedRemaining:1},after,other,null),/conditions changed/)
 const final=decide(s,{...reject,expectedRemaining:1,beforeDeadline:false},after,other,null)
 assert.equal(final.forfeitedCents-s.forfeitedCents,1500)
})
