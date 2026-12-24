"use client";

import { useEffect, useState } from "react";
import type { ComponentType } from "react";
import { supabase } from "../lib/supabase";
import { RatingBadge, TeamRating } from "./ratings";

type Team = { id: string; name: string; is_active: boolean };
type Player = { id: string; gamertag: string; is_active: boolean };
type Roster = { id: string; team_id: string; player_id: string; role_label: string | null; starts_on: string; ends_on: string | null };
type Row = {
  match_id: string; match_map_id: string; player_id: string; team_id: string;
  season_id: string | null; played_at: string; match_kind: string; mode: string;
  map_name: string; opponent_name: string; team_won: boolean | null; series_won: boolean | null;
  ours: number | null; theirs: number | null; kills: number | null; deaths: number | null;
  damage: number | null; objective_time_seconds: number | null; plants: number | null; defuses: number | null;
};
type Season = { id: string; name: string };
type Kind = "official" | "league" | "tournament" | "scrim";
type Mode = "all" | "hardpoint" | "search_and_destroy" | "hijack";
const modeChoices: [Mode, string][] = [["all","All modes"],["hardpoint","Hardpoint"],["search_and_destroy","Search & Destroy"],["hijack","Hijack"]];
const CATEGORY_LABELS: Record<Kind,string> = { official:"Official (league + tournament)", league:"League", tournament:"Tournament", scrim:"Scrims only" };

function unique<T>(rows:T[],key:(row:T)=>string):T[] {
  return Array.from(new Map(rows.map(r=>[key(r),r])).values());
}
const sum = (rows:Row[], key:"kills"|"deaths"|"damage"|"objective_time_seconds"|"plants"|"defuses") =>
  rows.reduce((n,r)=>n+Number(r[key]??0),0);
const ratio = (n:number,d:number) => d ? n/d : n ? Infinity : null;
const percent = (wins:number,known:number) => known ? 100*wins/known : null;
const text = (n:number|null,digits=0,suffix="") => n===null?"—":n===Infinity?"∞":n.toLocaleString(undefined,{minimumFractionDigits:digits,maximumFractionDigits:digits})+suffix;
const knownResults = (rows:Row[],key:"team_won"|"series_won") => rows.filter(r=>r[key]===true||r[key]===false).length;
const byNewest = (a:Row,b:Row) => Date.parse(b.played_at)-Date.parse(a.played_at)||b.match_id.localeCompare(a.match_id);
const normName = (s:string) => s.trim().replace(/\s+/g," ").toLowerCase();
function weekBounds(now:Date){
  const monday=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()));
  monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
  return [monday.getTime(),monday.getTime()+7*86400000] as const;
}
export function filterTeamRows(rows:Row[], kind:Kind, period:string, now=new Date()) {
  const [start,end]=weekBounds(now);
  return rows.filter(r=>{
    if(kind==="official"?!["league","tournament"].includes(r.match_kind):r.match_kind!==kind)return false;
    const time=Date.parse(r.played_at);
    return period==="all"||(period==="week"?time>=start&&time<end:period==="last30"?time>=now.getTime()-30*86400000&&time<=now.getTime():r.season_id===period);
  });
}
export function summarizeTeam(rows:Row[], mode:Mode) {
  // Analytics has one row per player/map. Deduplicate the player rows, then
  // count each match and map exactly once for win rates and per-map averages.
  const all=unique(rows,r=>r.match_map_id+":"+r.player_id);
  const series=unique(all,r=>r.match_id).sort(byNewest);
  const mapsInput=mode==="all"?all:all.filter(r=>r.mode===mode);
  const maps=unique(mapsInput,r=>r.match_map_id);
  const hp=mapsInput.filter(r=>r.mode==="hardpoint");
  const sd=mapsInput.filter(r=>r.mode==="search_and_destroy");
  const hpMaps=unique(hp,r=>r.match_map_id).length, sdMaps=unique(sd,r=>r.match_map_id).length;
  const k=sum(mapsInput,"kills"),d=sum(mapsInput,"deaths"),dmg=sum(mapsInput,"damage");
  const mapWins=maps.filter(r=>r.team_won===true).length, mapLosses=maps.filter(r=>r.team_won===false).length;
  const seriesWins=series.filter(r=>r.series_won===true).length, seriesLosses=series.filter(r=>r.series_won===false).length;
  return {
    series:series.length, seriesWins, seriesLosses, seriesRate:percent(seriesWins,knownResults(series,"series_won")),
    maps:maps.length,mapWins,mapLosses,mapRate:percent(mapWins,knownResults(maps,"team_won")),
    kills:maps.length?k:null,deaths:maps.length?d:null,kd:maps.length?ratio(k,d):null,
    avgKills:maps.length?k/maps.length:null,avgDeaths:maps.length?d/maps.length:null,avgDamage:maps.length?dmg/maps.length:null,
    hill:hpMaps?sum(hp,"objective_time_seconds")/hpMaps:null,
    plants:sdMaps?sum(sd,"plants")/sdMaps:null,defuses:sdMaps?sum(sd,"defuses")/sdMaps:null,
    recent:series.slice(0,5),
  };
}
type Stats=ReturnType<typeof summarizeTeam>;
type MetricKey=Exclude<keyof Stats,"recent">;
type Metric={label:string;key:MetricKey;digits?:number;suffix?:string;max?:number;lead?:boolean};

const recordMetrics:Metric[]=[
  {label:"Series played",key:"series"},{label:"Series wins",key:"seriesWins"},{label:"Series losses",key:"seriesLosses"},
  {label:"Series win rate",key:"seriesRate",digits:1,suffix:"%",max:100,lead:true},
];
const mapMetrics:Metric[]=[
  {label:"Maps played",key:"maps"},{label:"Map wins",key:"mapWins"},{label:"Map losses",key:"mapLosses"},
  {label:"Map win rate",key:"mapRate",digits:1,suffix:"%",max:100,lead:true},
  {label:"Total team kills",key:"kills"},{label:"Total team deaths",key:"deaths"},
  {label:"Team K/D",key:"kd",digits:2,lead:true},
  {label:"Team kills / map",key:"avgKills",digits:1,lead:true},
  {label:"Team deaths / map",key:"avgDeaths",digits:1},
  {label:"Team damage / map",key:"avgDamage",lead:true},
];
const hpMetric:Metric={label:"Team hill time / HP map",key:"hill",digits:1,suffix:"s",lead:true};
const sdMetrics:Metric[]=[{label:"Plants / S&D map",key:"plants",digits:1,lead:true},{label:"Defuses / S&D map",key:"defuses",digits:1,lead:true}];

function MetricRow({ metric:m, a, b }: {metric:Metric;a:Stats;b:Stats}) {
  const x=a[m.key],y=b[m.key],both=x!==null&&y!==null;
  const winsLeft=!!m.lead&&both&&x>y,winsRight=!!m.lead&&both&&y>x;
  const max=m.max??Math.max(0,x??0,y??0);
  const width=(v:number|null)=>v===null||max===0?0:v===Infinity?100:max===Infinity?0:Math.min(100,Math.max(0,v/max*100));
  return <div className="compare-metric team-compare-metric"><div className="compare-values">
    <strong className={winsLeft?"compare-leading":""}>{text(x,m.digits,m.suffix)}</strong><span>{m.label}</span><strong className={winsRight?"compare-leading":""}>{text(y,m.digits,m.suffix)}</strong>
  </div><div className="compare-bars"><div><i className={winsLeft?"leading":""} style={{width:width(x)+"%"}}/></div><div><i className={winsRight?"leading":""} style={{width:width(y)+"%"}}/></div></div></div>;
}
function Form({ team, stats }: {team:Team;stats:Stats}) {
  return <div className="team-compare-form"><h4>{team.name}</h4>
    {!stats.recent.length?<p className="muted">No approved series.</p>:<><div className="team-compare-form-pills" aria-label="Most recent series first">{stats.recent.map(r=><span key={r.match_id} className={r.series_won===true?"team-compare-win":r.series_won===false?"team-compare-loss":"team-compare-unknown"} title={r.opponent_name+" · "+r.played_at.slice(0,10)}>{r.series_won===true?"W":r.series_won===false?"L":"—"}</span>)}</div>
      <div className="team-compare-recent-list">{stats.recent.map(r=><div key={r.match_id}><span>{r.opponent_name||"Unknown opponent"}<small>{r.played_at.slice(0,10)} · {r.match_kind}</small></span><strong className={r.series_won===true?"team-compare-win-text":r.series_won===false?"team-compare-loss-text":""}>{r.series_won===true?"WIN":r.series_won===false?"LOSS":"—"}</strong></div>)}</div></>}
  </div>;
}
function ModeCard({label,mode,left,right,a,b}:{label:string;mode:Mode;left:Team;right:Team;a:Row[];b:Row[]}){
  const x=summarizeTeam(a,mode),y=summarizeTeam(b,mode);
  const line=(t:Team,s:Stats)=><div className="team-compare-mode-line"><span>{t.name}<small>{s.maps} map{s.maps===1?"":"s"} · {s.mapWins}W – {s.mapLosses}L · {text(s.kd,2)} K/D</small></span><strong>{text(s.mapRate,1,"%")}</strong></div>;
  return <div className="team-compare-mode"><h4>{label}</h4>{line(left,x)}{line(right,y)}</div>;
}
function RosterCard({team,players,rosters,rows,kind,mode,Picture}:{team:Team;players:Player[];rosters:Roster[];rows:Row[];kind:Kind;mode:Mode;Picture:ComponentType<{id?:string;large?:boolean}>}){
  const today=new Date().toISOString().slice(0,10);
  const current=unique(rosters.filter(r=>r.team_id===team.id&&!r.ends_on&&r.starts_on<=today&&players.some(p=>p.id===r.player_id&&p.is_active)),r=>r.player_id)
    .sort((a,b)=>(a.role_label==="Substitute"?1:0)-(b.role_label==="Substitute"?1:0)||(players.find(p=>p.id===a.player_id)?.gamertag||"").localeCompare(players.find(p=>p.id===b.player_id)?.gamertag||""));
  return <div className="team-compare-roster"><h4>{team.name} · {current.length} current players</h4>
    {!current.length?<p className="muted">No current active roster.</p>:current.map(r=>{
      const p=players.find(x=>x.id===r.player_id)!;
      const selected=unique(rows.filter(x=>x.player_id===p.id&&(mode==="all"||x.mode===mode)),x=>x.match_map_id);
      const kd=selected.length?ratio(sum(selected,"kills"),sum(selected,"deaths")):null;
      return <div className="team-compare-roster-row" key={r.id}><Picture id={p.id}/><div className="team-compare-player-name"><strong>{p.gamertag}</strong><small>{r.role_label||"Starter"} · {selected.length} filtered maps</small></div><div className="team-compare-roster-stat"><RatingBadge id={p.id} kind={kind==="scrim"?"scrim":"official"}/><small>{text(kd,2)} K/D</small></div></div>;
    })}
  </div>;
}
function MeetingList({team,opponent,rows}:{team:Team;opponent:Team;rows:Row[]}){
  const matching=rows.filter(r=>normName(r.opponent_name||"")===normName(opponent.name));
  const series=unique(matching,r=>r.match_id).sort(byNewest);
  const w=series.filter(r=>r.series_won===true).length,l=series.filter(r=>r.series_won===false).length;
  return <div className="team-compare-form"><h4>{team.name}</h4><p className="muted">{series.length} recorded series · {w}W – {l}L</p>
    {series.slice(0,8).map(r=>{
      const maps=unique(matching.filter(x=>x.match_id===r.match_id),x=>x.match_map_id);
      const mw=maps.filter(x=>x.team_won===true).length,ml=maps.filter(x=>x.team_won===false).length;
      return <div className="team-compare-meeting" key={r.match_id}><span>{r.played_at.slice(0,10)} · {r.match_kind}</span><strong>{mw}–{ml} maps</strong><b className={r.series_won===true?"team-compare-win-text":r.series_won===false?"team-compare-loss-text":""}>{r.series_won===true?"WIN":r.series_won===false?"LOSS":"—"}</b></div>;
    })}
  </div>;
}

export default function TeamCompare({orgId,teams,players,rosters,Logo,Picture}:{orgId:string;teams:Team[];players:Player[];rosters:Roster[];Logo:ComponentType<{id?:string}>;Picture:ComponentType<{id?:string;large?:boolean}>}){
  const [left,A]=useState(""),[right,B]=useState(""),[kind,K]=useState<Kind>("official"),[period,P]=useState("all"),[mode,M]=useState<Mode>("all");
  const [seasons,S]=useState<Season[]>([]),[seasonError,SE]=useState("");
  const [data,D]=useState<{key:string;rows:Row[]}|null>(null),[error,E]=useState(""),[loading,L]=useState(false),[reload,F]=useState(0);
  const first=teams.find(t=>t.id===left),second=teams.find(t=>t.id===right);
  const chosen=!!first&&!!second&&left!==right;
  const pairKey=orgId+":"+left+":"+right+":"+reload;
  useEffect(()=>{
    let live=true;
    async function load(){
      if(!supabase){if(live)SE("Database unavailable");return;}
      try {
        const q=await supabase.from("seasons").select("id,name").eq("organization_id",orgId).order("starts_on",{ascending:false});
        if(q.error)throw q.error;
        if(live){S((q.data||[]) as Season[]);SE("");}
      }catch(e:any){if(live)SE(e?.message||String(e));}
    }
    void load();return()=>{live=false;};
  },[orgId,reload]);
  useEffect(()=>{
    let live=true;
    D(null);E("");
    if(!chosen){L(false);return()=>{live=false;};}
    L(true);
    async function load(){
      try {
        const client=supabase;if(!client)throw new Error("Database unavailable");
        async function readTeam(id:string){
          const all:Row[]=[];
          for(let offset=0;live;offset+=500){
            const q=await client!.rpc("ies_analytics_rows",{p_org:orgId}).eq("team_id",id).range(offset,offset+499);
            if(q.error)throw q.error;
            const page=(q.data||[]) as Row[];
            all.push(...page);
            if(page.length<500)break;
          }
          return all;
        }
        const result=await Promise.all([readTeam(left),readTeam(right)]);
        if(live)D({key:pairKey,rows:result.flat()});
      }catch(e:any){if(live)E(e?.message||String(e));}
      finally{if(live)L(false);}
    }
    void load();return()=>{live=false;};
  },[orgId,left,right,chosen,reload,pairKey]);
  const rows=filterTeamRows(data?.key===pairKey?data.rows:[],kind,period);
  const a=rows.filter(r=>r.team_id===left),b=rows.filter(r=>r.team_id===right);
  const x=summarizeTeam(a,mode),y=summarizeTeam(b,mode);
  const selectedModeMetrics=[...mapMetrics,...(mode==="all"||mode==="hardpoint"?[hpMetric]:[]),...(mode==="all"||mode==="search_and_destroy"?sdMetrics:[])];
  const ordered=[...teams].sort((a,b)=>Number(b.is_active)-Number(a.is_active)||a.name.localeCompare(b.name));
  const options=(other:string)=>ordered.map(t=><option key={t.id} value={t.id} disabled={t.id===other}>{t.name}{t.is_active?"":" (archived)"}</option>);
  const header=(t:Team,s:Stats)=><div className="compare-person team-compare-person"><Logo id={t.id}/><h2>{t.name}</h2><small>{t.is_active?"Active team":"Archived team"}</small><TeamRating id={t.id} players={players} rosters={rosters} kind={kind==="scrim"?"scrim":"official"}/><div className="team-compare-record"><div><strong>{s.seriesWins}–{s.seriesLosses}</strong><small>Series W–L</small></div><div><strong>{text(s.mapRate,1,"%")}</strong><small>Map win rate</small></div></div></div>;
  return <section className="panel team-compare-panel"><div className="eyebrow">IES COMPETITIVE INTELLIGENCE · V1.7.1</div><h2>Team vs. Team</h2><p className="muted">Compare two IES teams using verified match results, statistics and current roster ratings.</p>
    <div className="compare-select"><label>Team one<select value={left} onChange={e=>A(e.target.value)}><option value="">Select first team</option>{options(right)}</select></label><label>Team two<select value={right} onChange={e=>B(e.target.value)}><option value="">Select second team</option>{options(left)}</select></label></div>
    <div className="compare-filters"><label>Category<select value={kind} onChange={e=>K(e.target.value as Kind)}>{Object.entries(CATEGORY_LABELS).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label><label>Period<select value={period} onChange={e=>P(e.target.value)}><option value="all">Lifetime</option><option value="week">This week (UTC)</option><option value="last30">Last 30 days</option>{seasons.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>Map mode<select value={mode} onChange={e=>M(e.target.value as Mode)}>{modeChoices.map(([m,label])=><option key={m} value={m}>{label}</option>)}</select></label></div>
    {seasonError&&<p role="alert" className="notice">Season filter unavailable: {seasonError}</p>}
    <div className="team-compare-actions"><button type="button" className="tab" disabled={!chosen} onClick={()=>{A(right);B(left);}}>Swap teams</button><button type="button" className="tab" disabled={loading} onClick={()=>F(n=>n+1)}>Refresh statistics</button></div>
    {!chosen||!first||!second?<div className="team-compare-empty">Select two different IES teams to compare them.</div>:loading||(!error&&data?.key!==pairKey)?<div className="team-compare-empty" role="status">Loading approved team statistics…</div>:error?<p className="notice" role="alert">{error}</p>:<>
      <div className="compare-head team-compare-head">{header(first,x)}<strong>VS</strong>{header(second,y)}</div>
      <p className="muted team-compare-note">Current power ratings are independent of match filters and use eligible active starters. Series results, form and recorded meetings use all modes within the selected category and period; the map-mode filter affects map statistics only.</p>
      {(!x.series||!y.series)&&<p className="notice">One or both teams have no approved player-stat records in this category and period.</p>}
      <div className="team-compare-block"><h3>Series record</h3>{recordMetrics.map(m=><MetricRow key={m.key} metric={m} a={x} b={y}/>)}</div>
      <div className="team-compare-block"><h3>Map performance · {modeChoices.find(([m])=>m===mode)?.[1]}</h3>{(!x.maps||!y.maps)&&<p className="muted">Missing map statistics are shown as —. Map counts are recorded maps, not player appearances.</p>}{selectedModeMetrics.map(m=><MetricRow key={m.key} metric={m} a={x} b={y}/>)}</div>
      <div className="team-compare-block"><h3>Game mode breakdown</h3><div className="team-compare-modes">{modeChoices.filter(([m])=>m!=="all"&&(mode==="all"||m===mode)).map(([m,label])=><ModeCard key={m} label={label} mode={m} left={first} right={second} a={a} b={b}/>)}</div></div>
      <div className="team-compare-block"><h3>Recent form · latest five series</h3><div className="team-compare-paired"><Form team={first} stats={x}/><Form team={second} stats={y}/></div></div>
      <div className="team-compare-block"><h3>Current rosters</h3><div className="team-compare-paired"><RosterCard team={first} players={players} rosters={rosters} rows={a} kind={kind} mode={mode} Picture={Picture}/><RosterCard team={second} players={players} rosters={rosters} rows={b} kind={kind} mode={mode} Picture={Picture}/></div><p className="muted">Current roster OVRs use the existing official/scrim ratings. Player K/D uses approved maps played for this team in the selected filters.</p></div>
      <div className="team-compare-block"><h3>Recorded head-to-head meetings</h3><p className="muted">Only approved series whose recorded opponent name matches the other team's name (ignoring case and spacing). Entries from each team's perspective are shown separately; a series entered for both teams is not treated as two unique meetings.</p><div className="team-compare-paired"><MeetingList team={first} opponent={second} rows={a}/><MeetingList team={second} opponent={first} rows={b}/></div></div>
      <p className="muted">Team totals include every approved recorded player on the selected team's maps, including former roster members at match time. Map and series wins are counted once, not once per player. Cyan highlights stronger rate or per-map metrics where both values exist; totals and deaths are neutral.</p>
    </>}
  </section>;
}
