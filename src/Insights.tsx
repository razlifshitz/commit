import {Challenge} from "./Momentum"
import { duration } from "./duration";
import {isBeta} from './cloud'
import {minorMoney} from './currency';
import {useState} from 'react'
import {Button} from '@mui/material'
import {Check, ChevronDown, Flame, Clock, X} from 'lucide-react'
import {analytics, type Period} from './analytics'
import {hasWallet,type EngineState} from './engine'
import './insights.css'

const pct=(n:number|null)=>n===null?'—':(100*n).toFixed(1).replace(/\.0$/,'')+'%'
const label=(d:string)=>new Date(d+'T12:00Z').toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'})
const days=(n:number)=>n+(n===1?' day':' days')
type Stats=ReturnType<typeof analytics>
type Props={state:EngineState, go:(page:string)=>void}

function Week({data}:{data:Stats}){
  return <div className="ins-week">{data.week.map(d=>{
    const title=label(d.date)+' · '+d.completed+' completed, '+d.missed+' missed, '+d.excused+' excused'+(d.pending?' · Awaiting review':'')
    return <span key={d.date} title={title} aria-label={title} role="img">
      {'SMTWTFS'[new Date(d.date).getUTCDay()]}
      <b className={d.completed?'won':d.pending?'waiting':d.missed?'lost':d.excused?'skip':''}>
        {d.completed?<Check size={16}/>:d.pending?<Clock size={16}/>:d.missed?<X size={16}/>:d.excused?'E':'·'}
      </b>
    </span>
  })}</div>
}

export function StreakCard({state,go}:Props){
  const data=analytics(state,7)
  return <section className="panel streak-card"><span className="flame"><Flame size={24}/></span>
    <h3>{data.current?'Show-up streak · '+days(data.current):'Start your show-up streak'}</h3><p>Best · {days(data.best)}. One completion earns a check. Rest days keep your streak.</p>
    <Week data={data}/><Button onClick={()=>go('insights')}>View insights</Button>
    <Button onClick={()=>go('profile')}>{isBeta?'Profile':'Demo controls'}</Button></section>
}

function Metrics({items}:{items:[string,string|number][]}){
  return <dl className="ins-metrics">{items.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
}
function Outcomes({data:d}:{data:Pick<Stats,'completed'|'missed'|'excused'|'resolved'>}){
  return <><div className="ins-strip" aria-hidden>{[d.completed,d.missed,d.excused].map((n,i)=>
    <span key={i} style={{width:100*n/(d.resolved||1)+'%'}}/>)}</div>
    <div className="ins-legend"><span>{d.completed} completed</span><span>{d.missed} missed</span><span>{d.excused} excused</span></div></>
}

function Earlier({data:d}:{data:Pick<Stats,'priorMissed'|'priorCompleted'>}){
  if(!d.priorMissed&&!d.priorCompleted) return null
  return <p>Before wallet tracking · {[
    d.priorCompleted && minorMoney(d.priorCompleted)+' in completed stakes',
    d.priorMissed && minorMoney(d.priorMissed)+' in missed stakes'
  ].filter(Boolean).join(' · ')}</p>
}

export function Insights({state,go,onGoal}:Props & {onGoal:(id:string)=>void}){
  const [period,setPeriod]=useState<Period>(30)
  const [limit,setLimit]=useState(7)
  const a=analytics(state,period)
  const opening=state.ledger[0],financial=hasWallet(state)
  return <div className="ins">
    <div className="intro"><p className="eyebrow">INSIGHTS</p><h1>Progress adds up.</h1>
      <p>{a.start?label(a.start):'All recorded activity'} – {label(a.today)}</p></div>

    <div className="ins-period" role="group" aria-label="Time range">
      {([7,30,90,'all'] as const).map(p=><Button key={p} aria-pressed={period===p}
        variant={period===p?'contained':'text'} onClick={()=>{setPeriod(p);setLimit(7)}}>{p==='all'?'All time':days(p)}</Button>)}
    </div>
    <div className="ins-grid">
      <section className="panel ins-hero"><span className="eyebrow">ADJUSTED SUCCESS RATE</span>
        <strong>{pct(a.adjusted)}</strong>
        <span>{a.completed+a.missed?a.completed+' of '+(a.completed+a.missed)+' completed, excluding excuses':'No completions or misses yet'}</span>
        <Metrics items={[[ 'Raw success rate',pct(a.raw)],['Exception rate',pct(a.exceptionRate)]]}/>
      </section>
      <section className="panel"><h2><Flame size={22}/> Show-up streak</h2>
        <Metrics items={[[ 'Current',days(a.current)],['Best ever',days(a.best)]]}/>
        <Week data={a}/><small>Last 7 days · ✓ Showed up · × Missed · E Excused · Clock awaiting review</small>
      </section>
      <section className="panel"><h2>Commitment performance</h2>
        <Outcomes data={a}/>
        <Metrics items={[[ 'Approved extensions',a.extensions],['Open after extension',a.extendedOpen],['Open now',a.open],...(financial?[[ 'Reserved now',minorMoney(a.reserved)] as [string,string]]:[])]}/>
        <details><summary>How we count outcomes</summary>
          <p>Raw success divides completions by all resolved occurrences. Adjusted success leaves excuses out. Exception rate counts resolved occurrences with an approved excuse or extension once each.</p>
          <p>Approved proof counts on the day you submitted it. {financial&&'Wallet activity uses the transaction date.'} Extensions count on approval and keep the task open. Open and unfunded tasks stay out of rates. A dash means there’s no eligible result yet.</p>
          <p>Streaks span all history. One completion earns a check even if you missed another goal. A miss with no completions resets your streak once pending proof is resolved. Rest days and excuses preserve it. Flexible goals earn one week per full target. Other goals count consecutive scheduled completions.</p>
        </details>
      </section>
      {financial&&<section className="panel"><h2>Financial history</h2>
        <Metrics items={[[ 'Money protected',minorMoney(a.protected)],['Money forfeited',minorMoney(a.forfeited)],['Excused stakes',minorMoney(a.returned)],['Manual top-ups',minorMoney(a.deposits)]]}/>
        <p>These totals cover recorded transactions. The opening balance carried forward {minorMoney(opening.openingProtected??0)} protected and {minorMoney(opening.openingForfeited??0)} forfeited.</p><Earlier data={a}/>
        <Button onClick={()=>go('wallet')}>View wallet history</Button>
      </section>}
    </div>
    <h2>By commitment</h2>
    {a.goals.map(g=><details className="panel ins-goal" key={g.goal.id}>
      <summary><span>{g.goal.title}<small>{g.goal.frequency} · {g.resolved} resolved</small></span>
        <span>{pct(g.adjusted)}<small>Adjusted</small></span><ChevronDown size={18}/></summary>
      <Outcomes data={g}/>
      <Metrics items={[[ 'Raw success rate',pct(g.raw)],['Exception rate',pct(g.exceptionRate)],['Current streak',duration(g.current,g.goal.frequency)],['Best streak',duration(g.best,g.goal.frequency)],['Approved extensions',g.extensions],['Open after extension',g.extendedOpen],...(g.goal.stake?([['Protected',minorMoney(g.protected)],['Forfeited',minorMoney(g.forfeited)],['Excused stakes',minorMoney(g.returned)],['Reserved now',minorMoney(g.reserved)]] as [string,string][]):[])]}/>
      <Earlier data={g}/><Button onClick={()=>onGoal(g.goal.id)}>Commitment details</Button>
    </details>)}
    <h2>Daily history</h2>
    <section className="panel ins-log">
      {!a.days.length&&<p>No recorded activity in this period.</p>}
      {a.days.slice(0,limit).map(([date,d])=><div key={date}><b>{label(date)}</b>
        {d.completed+d.excused+d.missed>0&&<Outcomes data={{...d,resolved:d.completed+d.excused+d.missed}}/>}
        <Earlier data={d}/><p>{[d.extensions&&d.extensions+(d.extensions===1?' extension approved':' extensions approved'),d.protected&&minorMoney(d.protected)+' protected',d.forfeited&&minorMoney(d.forfeited)+' forfeited',d.returned&&minorMoney(d.returned)+' excused',d.deposits&&minorMoney(d.deposits)+' added'].filter(Boolean).join(' · ')}</p>
      </div>)}
      {a.days.length>limit&&<Button onClick={()=>setLimit(limit+14)}>Show older days</Button>}
    </section>
    <Challenge state={state} full/>
  </div>
}
