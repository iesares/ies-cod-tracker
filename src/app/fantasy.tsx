"use client";

import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

type Player = {
  player_id: string; gamertag: string; team_name: string; ovr: number | null; price: number;
};
type Score = {
  player_id: string; gamertag: string; team_name: string; price: number; captain: boolean;
  maps: number; kills: number; deaths: number; damage: number; hill: number; plants: number;
  defuses: number; map_wins: number; series_wins: number; mvp: number; base_points: number; points: number;
};
type Entry = { picks: string[]; captain: string; cost: number; submitted_at: string; points: number | null; detail: Score[] };
type Standings = { team_id: string; name: string; mine: boolean; points: number; placement: number; weeks?: number };
type Week = { week_start: string; season_name: string };
type FantasyData = {
  week_start: string; current_week: string; next_week: string; lock_at: string; is_open: boolean;
  season_name: string | null; team_name: string | null; weeks: Week[]; pool: Player[];
  entry: Entry | null; entry_count: number; weekly_board: Standings[]; season_board: Standings[];
};
type View = "lineup" | "weekly" | "season" | "rules";

const rules = [
  ["Kill","+1"],["Death","−0.5"],["1,000 damage","+2"],["30 seconds of Hardpoint hill time","+3"],
  ["Bomb plant","+3"],["Bomb defuse","+5"],["Map win","+5"],["Series win","+10"],
  ["Published overall weekly MVP","+15"],["Captain multiplier","1.5×"]
];
function points(n: number | null | undefined) { return n == null ? "—" : Number(n).toLocaleString(undefined,{maximumFractionDigits:2}); }
function dateLabel(s: string) {
  return new Date(s+"T00:00:00Z").toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"});
}
function weekLabel(w: string) {
  const end=new Date(w+"T00:00:00Z");end.setUTCDate(end.getUTCDate()+6);
  return dateLabel(w)+" – "+dateLabel(end.toISOString().slice(0,10));
}
function Rules() {
  return <div className="fantasy-rules"><h3>How fantasy scoring works</h3>
    <div className="fantasy-rule-table">{rules.map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
    <p className="muted">Pick four distinct IES players and one captain within 100 credits. Your captain's entire score, including bonuses and deductions, is multiplied by 1.5. Players can be selected by multiple fantasy teams.</p>
    <p className="muted">Only approved league and tournament results count. Damage and hill time are prorated: 500 damage earns 1 point, and 10 hill seconds earn 1 point. Plants and defuses count in Search &amp; Destroy; Hijack has no objective bonus. A series win is awarded once per participating player per series, not once per map.</p>
    <p className="muted">The 15-point MVP bonus applies only to the published organization-wide, all-mode weekly MVP award (not team or mode awards). Scores use actual map volume, can be negative, and update when results are approved or corrected. Totals are displayed to two decimal places.</p>
    <p className="muted">Weekly lineups lock Mondays at 00:00 UTC. Build the upcoming week's team; no retroactive selections. Prices are based on official OVR when the player enters the weekly pool, are fixed for that week, and range from 16 to 30 credits. Unrated players cost 18. If needed, the cheapest new eligible players are capped at 25 credits so at least four players fit the budget. The pool includes active players rostered to active IES teams when added; new eligible players can join before lock. Existing selections and prices are preserved if the roster changes.</p>
    <p className="muted">Season standings sum locked weekly lineups whose start dates belong to that season when opened. Weeks outside configured seasons are grouped as Preseason. A fantasy team name is unique, and renaming it on a new lineup also changes its name on historical standings. No cash, fees, purchases or paid prizes.</p>
  </div>;
}
function StandingsBoard({ data, season }: {data:FantasyData;season:boolean}) {
  const rows=season?data.season_board:data.weekly_board;
  return <div className="fantasy-board">
    <div className="fantasy-section-heading"><h3>{season?data.season_name+" standings":"Weekly standings"}</h3><span className="muted">{season?"Totals across locked weeks":weekLabel(data.week_start)}</span></div>
    {!season&&data.is_open?<div className="fantasy-empty"><strong>{data.entry_count} {data.entry_count===1?"team entered":"teams entered"}</strong><p>Weekly standings open once lineups lock. Other users' picks are private.</p></div>:!rows.length?<div className="fantasy-empty"><strong>No standings yet</strong><p>Locked lineups will appear here. Scores update as official matches are approved.</p></div>:
      <div className="fantasy-table-wrap"><table className="fantasy-table"><thead><tr><th>Rank</th><th>Fantasy team</th>{season&&<th>Weeks</th>}<th>Points</th></tr></thead><tbody>{rows.map(r=><tr key={r.team_id} className={r.mine?"fantasy-mine":""}><td>#{r.placement}</td><td><strong>{r.name}</strong>{r.mine&&<span className="fantasy-you">YOU</span>}</td>{season&&<td>{r.weeks??0}</td>}<td className="fantasy-points">{points(r.points)}</td></tr>)}</tbody></table></div>}
    <p className="muted">Ties share a rank. Standings are recalculated from approved match data and published MVP awards on refresh.</p>
  </div>;
}
function LockedLineup({data}: {data:FantasyData}) {
  const e=data.entry;
  if(!e) return <div className="fantasy-empty"><strong>No lineup submitted for this week.</strong><p>Choose the upcoming week to enter the next competition.</p></div>;
  return <div>
    <div className="fantasy-locked-header"><div><p className="eyebrow">YOUR LOCKED LINEUP</p><h3>{data.team_name||"Your fantasy team"}</h3><p className="muted">{e.cost}/100 CR spent</p></div><div className="fantasy-total"><small>WEEKLY POINTS</small><strong>{points(e.points)}</strong></div></div>
    <div className="fantasy-locked-grid">{e.detail.map(s=><article className="fantasy-locked-card" key={s.player_id}>
      <div className="fantasy-player-heading"><div><strong>{s.gamertag}</strong><small>{s.team_name} · {s.price} CR</small></div>{s.captain&&<span className="fantasy-captain-tag">C · 1.5×</span>}</div>
      <div className="fantasy-score-line"><span>{s.maps} approved maps</span><strong>{points(s.points)} pts</strong></div>
      <details><summary>Scoring breakdown</summary><div className="fantasy-stat-list">{[
        ["Kills",s.kills],["Deaths",s.deaths],["Damage",s.damage],["Hill seconds",s.hill],["Plants",s.plants],["Defuses",s.defuses],
        ["Map wins",s.map_wins],["Series wins",s.series_wins],["Weekly MVP",s.mvp?"Yes":"No"],["Before captain bonus",points(s.base_points)]
      ].map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div></details>
    </article>)}</div><p className="muted">The displayed total uses unrounded points. Scores may change as official results and awards are approved.</p>
  </div>;
}
export default function Fantasy({orgId}:{orgId:string}) {
  const [data,D]=useState<FantasyData|null>(null),[requested,W]=useState(""),[view,V]=useState<View>("lineup"),[revision,R]=useState(0);
  const [loading,L]=useState(true),[busy,B]=useState(false),[error,E]=useState(""),[message,M]=useState("");
  const [name,N]=useState(""),[picks,P]=useState<string[]>([]),[captain,C]=useState(""),[query,Q]=useState(""),[team,T]=useState(""),[sort,S]=useState("rating");
  useEffect(()=>{
    let live=true;
    async function load(){
      L(true);E("");D(null);
      try {
        if(!supabase)throw new Error("Missing database configuration.");
        const r=await supabase.rpc("ies_fantasy_read",{p_org:orgId,p_week:requested||null});
        if(r.error)throw r.error;
        if(!r.data||!Array.isArray(r.data.pool)||!Array.isArray(r.data.weeks))throw new Error("Unexpected fantasy response.");
        const next=r.data as FantasyData;
        if(!live)return;
        D(next);N(next.team_name||"");P(next.entry?.picks||[]);C(next.entry?.captain||"");Q("");T("");
      } catch(e:any){if(live)E(e?.message||String(e));}
      finally{if(live)L(false);}
    }
    void load();return()=>{live=false;};
  },[orgId,requested,revision]);

  const pool=data?.pool||[], selected=picks.map(id=>pool.find(x=>x.player_id===id)).filter((p):p is Player=>!!p);
  const cost=selected.reduce((n,p)=>n+p.price,0),remaining=100-cost;
  const dirty=!!data&&data.is_open&&(name.trim()!==(data.team_name||"")||captain!==(data.entry?.captain||"")||picks.join(",")!==(data.entry?.picks||[]).join(","));
  const valid=!!data?.is_open&&selected.length===4&&new Set(picks).size===4&&picks.includes(captain)&&cost<=100&&name.trim().length>=2&&name.trim().length<=32;
  const filtered=pool.filter(p=>(!team||p.team_name===team)&&(!query||p.gamertag.toLowerCase().includes(query.toLowerCase())||p.team_name.toLowerCase().includes(query.toLowerCase())))
    .sort((a,b)=>sort==="cheap"?a.price-b.price||a.gamertag.localeCompare(b.gamertag):sort==="name"?a.gamertag.localeCompare(b.gamertag):(b.ovr??-1)-(a.ovr??-1)||a.gamertag.localeCompare(b.gamertag));
  function discardOk(){return !dirty||window.confirm("Discard unsaved fantasy lineup changes?");}
  function changeWeek(week:string){if(busy||loading||!discardOk())return;M("");W(week);V("lineup");}
  function refresh(reset=false){if(busy||loading||!discardOk())return;M("");if(reset)W("");R(x=>x+1);}
  function toggle(p:Player){
    if(!data?.is_open||busy||loading)return;
    if(picks.includes(p.player_id)){
      const next=picks.filter(id=>id!==p.player_id);P(next);
      if(captain===p.player_id)C(next[0]||"");
    }else if(picks.length<4&&p.price<=remaining){P([...picks,p.player_id]);if(!captain)C(p.player_id);}
    M("");
  }
  async function save(){
    if(!valid||busy||loading||!data||!supabase)return;
    B(true);M("");
    try{
      const r=await supabase.rpc("ies_fantasy_save",{p_org:orgId,p_week:data.week_start,p_name:name.trim(),p_picks:picks,p_captain:captain});
      if(r.error)throw r.error;
      if(!r.data?.saved)throw new Error("The server did not confirm the lineup.");
      M("Lineup saved successfully. You can change it until the weekly lock.");
      W(data.week_start);R(v=>v+1);
    }catch(e:any){M(e?.message||String(e));}
    finally{B(false);}
  }

  return <section className="panel fantasy-panel">
    <header className="fantasy-hero"><div><div className="eyebrow">IES COMMUNITY · FANTASY COD</div><h2>Build your dream team.</h2><p>Four players. One captain. 100 credits. Real IES performances decide the standings.</p></div><div className="fantasy-free">FREE TO PLAY</div></header>
    {message&&<div className="notice" role="status">{message}</div>}
    {loading?<div className="fantasy-empty" role="status">Loading weekly fantasy competition…</div>:error||!data?<div className="notice" role="alert">{error||"Fantasy unavailable."}<button className="tab" onClick={()=>refresh(true)}>Reload upcoming week</button></div>:<>
      <div className="fantasy-controls"><label>Fantasy week<select value={data.week_start} onChange={e=>changeWeek(e.target.value)} disabled={busy}>{data.weeks.map(w=><option key={w.week_start} value={w.week_start}>{weekLabel(w.week_start)}{w.week_start===data.next_week?" · Upcoming":w.week_start===data.current_week?" · Current":""}</option>)}</select></label>
      <div className="fantasy-status"><span className={data.is_open?"fantasy-open":"fantasy-closed"}>{data.is_open?"LINEUPS OPEN":data.week_start===data.current_week?"SCORING IN PROGRESS":"LINEUPS LOCKED"}</span><small>Lock: {new Date(data.lock_at).toLocaleString()} (local)<br/>Monday 00:00 UTC</small></div>
      <button className="tab" disabled={busy} onClick={()=>refresh()}>Refresh</button></div>
      <div className="fantasy-tabs" aria-label="Fantasy navigation">{([["lineup","My lineup"],["weekly","Weekly standings"],["season","Season standings"],["rules","Scoring rules"]] as [View,string][]).map(([id,label])=><button key={id} type="button" disabled={busy} aria-pressed={view===id} className={view===id?"tab active":"tab"} onClick={()=>V(id)}>{label}</button>)}</div>
      {view==="rules"?<Rules/>:view==="weekly"?<StandingsBoard data={data} season={false}/>:view==="season"?<StandingsBoard data={data} season/>:!data.is_open?<LockedLineup data={data}/>:<>
        <div className="fantasy-builder">
          <div className="fantasy-lineup">
            <div className="fantasy-section-heading"><h3>Your lineup</h3><span className={data.entry?"fantasy-open":"fantasy-closed"}>{dirty?"UNSAVED":data.entry?"SAVED":"DRAFT"}</span></div>
            <label>Fantasy team name<input placeholder="Team name" maxLength={32} value={name} onChange={e=>N(e.target.value)} disabled={busy}/></label>
            <div className="fantasy-budget"><div><small>CREDITS LEFT</small><strong>{remaining}<span> / 100</span></strong></div><div><small>PLAYERS</small><strong>{picks.length}<span> / 4</span></strong></div></div>
            <progress value={Math.min(100,Math.max(0,cost))} max={100} className="fantasy-progress" aria-label={cost+" credits spent"}/>
            <div className="fantasy-slots">{Array.from({length:4},(_,i)=>{const p=selected[i];return p?<div className={"fantasy-slot"+(captain===p.player_id?" is-captain":"")} key={p.player_id}><div className="fantasy-slot-ovr"><strong>{p.ovr??"—"}</strong><small>OVR</small></div><div className="fantasy-slot-details"><strong>{p.gamertag}</strong><small>{p.team_name} · {p.price} CR</small><button type="button" disabled={busy} className="fantasy-captain-button" aria-pressed={captain===p.player_id} onClick={()=>C(p.player_id)}>{captain===p.player_id?"Captain · 1.5×":"Make captain"}</button></div><button type="button" disabled={busy} className="fantasy-remove" aria-label={"Remove "+p.gamertag} onClick={()=>toggle(p)}>×</button></div>:<div className="fantasy-slot fantasy-slot-empty" key={"empty"+i}><span>+</span> Select player {i+1}</div>;})}</div>
            <button className="gold-button fantasy-save" type="button" disabled={!valid||busy||!dirty} onClick={()=>void save()}>{busy?"Saving…":data.entry?"Save lineup changes":"Enter fantasy competition"}</button>
            <p className="muted">{picks.length<4?"Select four players.":!captain?"Choose a captain.":remaining<0?"Over budget.":name.trim().length<2?"Enter a team name.":data.entry&&!dirty?"Your lineup is saved.":"Ready to save."} {data.entry?"You can edit until lock.":""}</p>
          </div>
          <div className="fantasy-market">
            <div className="fantasy-section-heading"><h3>Available players</h3><span className="muted">{pool.length} players · prices fixed</span></div>
            <div className="fantasy-filters"><label>Search<input placeholder="Gamertag or team" value={query} onChange={e=>Q(e.target.value)}/></label><label>Team<select value={team} onChange={e=>T(e.target.value)}><option value="">All teams</option>{[...new Set(pool.map(p=>p.team_name))].sort().map(t=><option key={t}>{t}</option>)}</select></label><label>Sort<select value={sort} onChange={e=>S(e.target.value)}><option value="rating">Highest OVR</option><option value="cheap">Lowest price</option><option value="name">Name</option></select></label></div>
            {pool.length<4&&<p className="notice">At least four active rostered IES players are needed. New eligible players will appear when you refresh.</p>}
            {!filtered.length?<p className="muted">No players match these filters.</p>:<div className="fantasy-market-list">{filtered.map(p=>{const chosen=picks.includes(p.player_id);return <div className={"fantasy-market-row"+(chosen?" fantasy-chosen":"")} key={p.player_id}><div className="fantasy-slot-ovr"><strong>{p.ovr??"—"}</strong><small>OVR</small></div><div className="fantasy-market-name"><strong>{p.gamertag}</strong><small>{p.team_name}</small></div><strong className="fantasy-price">{p.price} <small>CR</small></strong><button type="button" className={chosen?"fantasy-selected-button":"fantasy-add"} disabled={busy||(!chosen&&(picks.length>=4||p.price>remaining))} onClick={()=>toggle(p)}>{chosen?"Remove":"Add"}</button></div>;})}</div>}
            <p className="muted">Official OVR when the weekly price was set. Unrated players cost 18 credits. Your peers can choose the same players.</p>
          </div>
        </div>
      </>}
    </>}
  </section>;
}
