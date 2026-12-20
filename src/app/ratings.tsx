"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { supabase } from "../lib/supabase";

type Kind = "official" | "scrim";
type Player = { id: string; gamertag: string; is_active: boolean };
type Team = { id: string; name: string; is_active: boolean };
type Roster = { player_id: string; team_id: string; role_label: string | null; starts_on: string; ends_on: string | null };
type ModeRating = { maps: number; ovr: number | null };
type Rating = ModeRating & {
  player_id: string; rating_role: string; role_assigned: boolean;
  attributes: (number | null)[] | null; high: number | null; change_week: number | null;
  history: { date: string; match_id: string; maps: number; ovr: number }[];
  modes: Record<string, ModeRating>;
};
type Result = { rows: Rating[]; loading: boolean; error: string };
type RatingContext = { official: Result; scrim: Result; refresh: () => void };
const initial: Result = { rows: [], loading: true, error: "" };
const Context = createContext<RatingContext>({ official: initial, scrim: initial, refresh: () => {} });
const categories = ["Slaying", "Objective", "Damage", "Survival", "Consistency", "Winning"];
const modeLabels: [string,string][] = [["hardpoint","Hardpoint"],["search_and_destroy","Search & Destroy"],["hijack","Hijack"]];
const roleOptions = ["Main AR","Flex","SMG"];
const weightOptions = [[30,10,25,15,10,10],[25,20,20,10,15,10],[25,25,20,5,15,10]];
const scopes = new Set(["Overview","Players","Teams","Rosters","Leaderboards","Ratings","Compare","My Profile"]);

export function RatingsProvider({ orgId, active, children }: { orgId: string; active: string; children: ReactNode }) {
  const [official, setOfficial] = useState<Result>(initial);
  const [scrim, setScrim] = useState<Result>(initial);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!scopes.has(active)) return;
    let live = true, running = false;
    const client = supabase;
    async function load() {
      if (!live || running) return;
      running = true;
      const read = async (kind: Kind, set: (s: Result) => void) => {
        set(initial);
        try {
          if (!client) throw new Error("Database unavailable");
          const r = await client.rpc("ies_rating_board", { p_org: orgId, p_kind: kind });
          if (r.error) throw r.error;
          if (!Array.isArray(r.data)) throw new Error("Unexpected ratings response");
          if (live) set({ rows: r.data as Rating[], error: "", loading: false });
        } catch (e: any) {
          if (live) set({ rows: [], error: e.message || String(e), loading: false });
        }
      };
      await Promise.all([read("official", setOfficial), read("scrim", setScrim)]);
      running = false;
    }
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 60000);
    return () => { live = false; window.clearInterval(timer); };
  }, [orgId, active, revision]);
  return <Context.Provider value={{ official, scrim, refresh: () => setRevision(n => n + 1) }}>{children}</Context.Provider>;
}
function useRatings(kind: Kind) { return useContext(Context)[kind]; }
function tier(n: number) {
  return n >= 95 ? "Legendary" : n >= 90 ? "Superstar" : n >= 85 ? "Elite" : n >= 80 ? "Advanced" : n >= 70 ? "Competitive" : n >= 60 ? "Developing" : "Prospect";
}
function status(r?: ModeRating) { return !r || r.ovr === null ? "Unrated" : r.maps < 25 ? "Provisional" : "Established"; }
function Change({ value }: { value: number | null }) {
  return <span className={value === null || value === 0 ? "rating-neutral" : value > 0 ? "rating-up" : "rating-down"}>{value === null ? "—" : value > 0 ? "+" + value : value}</span>;
}
function RatingError({ result }: { result: Result }) {
  const { refresh } = useContext(Context);
  return result.loading ? <p className="muted">Loading ratings…</p> : result.error ? <div className="notice" role="alert">Ratings unavailable: {result.error} <button type="button" className="tab" onClick={refresh}>Retry</button></div> : null;
}
export function RatingBadge({ id, kind = "official" }: { id: string; kind?: Kind }) {
  const result = useRatings(kind);
  const r = result.rows.find(x=>x.player_id===id);
  if (result.loading || result.error) return <span className="rating-mini" title={result.loading ? "Loading ratings" : "Ratings unavailable"}>OVR —</span>;
  return <span className="rating-mini" title={r?.ovr === null || !r ? "Fewer than 10 approved maps" : tier(r.ovr) + " · " + status(r)}>{kind === "official" ? "OVR" : "SCRIM"} <b>{r?.ovr ?? "—"}</b>{r?.ovr != null && r.maps<25 ? <sup> P</sup> : null}</span>;
}
function KindPicker({ kind, change }: {kind: Kind; change:(k:Kind)=>void}) {
  return <label>Rating category<select value={kind} onChange={e=>change(e.target.value as Kind)}><option value="official">Official · League + tournament</option><option value="scrim">Scrims only</option></select></label>;
}
function radarPoint(i: number, value: number) {
  const angle = -Math.PI / 2 + i * Math.PI / 3;
  return [110 + Math.cos(angle)*72*value/99, 95 + Math.sin(angle)*72*value/99];
}
function Radar({ values }: { values: number[] }) {
  return <svg className="rating-radar" viewBox="0 0 220 190" role="img" aria-label={categories.map((c,i)=>c+" "+values[i]).join(", ")}>
    {[33,66,99].map(n=><polygon key={n} points={categories.map((_,i)=>radarPoint(i,n).join(",")).join(" ")} fill="none" stroke="#2b414d"/>)}
    {categories.map((c,i)=>{const [x,y]=radarPoint(i,99);return <line key={c} x1="110" y1="95" x2={x} y2={y} stroke="#2b414d"/>;})}
    <polygon points={values.map((v,i)=>radarPoint(i,v).join(",")).join(" ")} fill="#00c8da44" stroke="#62e8f3" strokeWidth="2"/>
    {values.map((v,i)=>{const [x,y]=radarPoint(i,v);return <circle key={i} cx={x} cy={y} r="3" fill="#62e8f3"/>;})}
    {["SLAY","OBJ","DMG","SURV","CONS","WIN"].map((c,i)=>{const [x,y]=radarPoint(i,116);return <text key={c} x={x} y={y+4} textAnchor="middle" fontSize="10" fill="currentColor">{c}</text>;})}
  </svg>;
}
function History({ r }: {r: Rating}) {
  const pts = r.history;
  if (!pts.length) return <p className="muted">History starts at 10 approved maps.</p>;
  return <><div className="rating-history" aria-label="Reconstructed rating history">
    {pts.map(p=><div className="rating-history-col" key={p.match_id} title={new Date(p.date).toLocaleDateString()+" · "+p.ovr+" OVR · "+p.maps+" maps"}>
      <small>{p.ovr}</small><div className="rating-history-track"><i style={{height:p.ovr+"%"}}/></div>
    </div>)}
  </div><div className="rating-history-dates"><small>{new Date(pts[0].date).toLocaleDateString()}</small><small>{new Date(pts[pts.length-1].date).toLocaleDateString()}</small></div><p className="muted">Latest {pts.length} eligible series · reconstructed from current approved results and current rating role, not immutable snapshots.</p></>;
}
export function PlayerRating({ id }: { id:string }) {
  const [kind,setKind] = useState<Kind>("official");
  const data = useRatings(kind);
  const r = data.rows.find(x=>x.player_id===id);
  const { refresh } = useContext(Context);
  return <div className="ratings-section">
    <div className="rating-heading"><div><div className="eyebrow">{kind === "official" ? "OFFICIAL COMPETITION" : "SCRIMS ONLY"}</div><h3>IES performance rating</h3></div><button type="button" className="tab" disabled={data.loading} onClick={refresh}>Refresh ratings</button></div>
    <KindPicker kind={kind} change={setKind}/>
    {data.loading || data.error ? <RatingError result={data}/> : !r || r.ovr === null ? <div className="rating-empty"><strong>Unrated</strong><p>{r?.maps || 0} / 10 approved maps required for an overall rating.</p><progress value={Math.min(r?.maps || 0,10)} max={10}/><small>{r?.rating_role || "Flex"} rating role</small></div> : <>
      <div className="rating-card">
        <div className="rating-score"><small>OVERALL RATING</small><strong>{r.ovr}</strong><b>{tier(r.ovr)}</b><span className="status">{status(r)}</span><p>{r.rating_role} · {r.maps} maps</p><p>Career high <b>{r.high ?? "—"}</b> · 7-day change <Change value={r.change_week}/></p></div>
        {r.attributes?.every(x=>x!==null) && <Radar values={r.attributes as number[]}/>}
        <div className="rating-attributes">{categories.map((c,i)=><div key={c}><div><span>{c}</span><strong>{r.attributes?.[i] ?? "—"}</strong></div><div className="rating-track"><i style={{width:((r.attributes?.[i]??0)/99*100)+"%"}}/></div></div>)}</div>
      </div>
      <div className="rating-mode-grid">{modeLabels.map(([m,label])=>{const a=r.modes[m];return <div key={m} className="rating-mode"><small>{label}</small><strong>{a?.ovr??"—"}</strong><span>{a?.maps??0} maps · {status(a)}</span></div>;})}</div>
      <h3>Rating history</h3><History r={r}/>
    </>}
  </div>;
}
function currentMembers(teamId:string,players:Player[],rosters:Roster[]) {
  const today = new Date().toISOString().slice(0,10);
  return [...new Set(rosters.filter(r=>r.team_id===teamId&&!r.ends_on&&r.starts_on<=today&&r.role_label!=="Substitute"&&players.some(p=>p.id===r.player_id&&p.is_active)).map(r=>r.player_id))];
}
function teamPower(teamId:string,players:Player[],rosters:Roster[],rows:Rating[]) {
  const members = currentMembers(teamId,players,rosters);
  const rated = members.map(id=>rows.find(r=>r.player_id===id)).filter((r):r is Rating=>!!r&&r.ovr!==null);
  return { count: rated.length, members:members.length, ovr: members.length>=4 && rated.length===members.length ? Math.round(rated.reduce((s,r)=>s+r.ovr!,0)/rated.length) : null, provisional:rated.some(r=>r.maps<25) };
}
export function TeamRating({ id, players, rosters, kind="official" }: {id:string;players:Player[];rosters:Roster[];kind?:Kind}) {
  const data = useRatings(kind);
  const t = teamPower(id,players,rosters,data.rows);
  return <div className="rating-team-inline"><span>{kind==="official"?"Official":"Scrim"} team power</span><strong>{data.loading||data.error?"—":t.ovr??"—"}</strong><small>{data.loading?"Loading…":data.error?"Unavailable":t.count+"/"+t.members+" rated starters"+(t.ovr!==null&&t.provisional?" · Provisional":"")}</small></div>;
}
function RankedPlayers({ data, players, onPlayer, limit, includeUnrated=false, mode="all" }: {data: Result;players:Player[];onPlayer:(id:string)=>void;limit?:number;includeUnrated?:boolean;mode?:string}) {
  const list = data.rows.filter(r=>players.some(p=>p.id===r.player_id&&p.is_active)).map(r=>({...r,display:mode==="all"?r:r.modes[mode]||{ovr:null,maps:0}})).filter(r=>includeUnrated||r.display.ovr!==null)
    .sort((a,b)=>(b.display.ovr??-1)-(a.display.ovr??-1)||b.display.maps-a.display.maps||a.player_id.localeCompare(b.player_id));
  if (data.loading||data.error) return <RatingError result={data}/>;
  if (!list.length) return <p className="muted">No eligible active players yet. Ratings unlock after 10 approved maps.</p>;
  let place=0,last:number|null=null;
  return <div className="rating-list">{list.slice(0,limit??list.length).map((r,i)=>{const v=r.display.ovr;if(v!==null&&(i===0||v!==last))place=i+1;last=v;return <div className="rating-list-row" key={r.player_id}><span className="rating-position">{v===null?"—":place}</span><button className="rating-name" type="button" onClick={()=>onPlayer(r.player_id)}>{players.find(p=>p.id===r.player_id)?.gamertag}<small>{r.rating_role} · {r.display.maps} maps · {status(r.display)}</small></button><strong>{v??"—"}</strong>{mode==="all"&&<Change value={r.change_week}/>}</div>;})}</div>;
}
export function RatingsPreview({ players, onPlayer, onAll }: {players:Player[];onPlayer:(id:string)=>void;onAll:()=>void}) {
  const official=useRatings("official");
  return <section className="panel"><div className="rating-heading"><h2>Official player ratings</h2><button className="tab" onClick={onAll}>All ratings</button></div><RankedPlayers data={official} players={players} onPlayer={onPlayer} limit={5}/></section>;
}
function RoleManager({orgId,players}: {orgId:string;players:Player[]}) {
  const { official, refresh } = useContext(Context);
  const [id,setId]=useState(""),[role,setRole]=useState("Flex"),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const saved=official.rows.find(r=>r.player_id===id);
  async function save() {
    if (!supabase||!id||busy||official.loading||official.error) return;
    setBusy(true);setMessage("");
    try {
      const q=await supabase.rpc("ies_rating_set_role",{p_org:orgId,p_player:id,p_role:role});
      if(q.error) throw q.error;
      setMessage("Rating role saved. Both rating categories are recalculating.");refresh();
    } catch(e:any) {setMessage(e.message||String(e));} finally {setBusy(false);}
  }
  return <details className="ratings-section"><summary>Staff · assign competitive rating roles</summary><p className="muted">Default: Flex. This role is independent of a player's editable biography or roster title. Changing it recalculates the current rating and reconstructed history.</p><label>Player<select disabled={busy||official.loading||!!official.error} value={id} onChange={e=>{const selected=e.target.value;setId(selected);setRole(official.rows.find(r=>r.player_id===selected)?.rating_role||"Flex");setMessage("");}}><option value="">Select player</option>{players.filter(p=>p.is_active).map(p=><option key={p.id} value={p.id}>{p.gamertag}</option>)}</select></label><label>Rating role<select disabled={!id||busy||official.loading} value={role} onChange={e=>setRole(e.target.value)}>{roleOptions.map(r=><option key={r}>{r}</option>)}</select></label>{saved&&<p>Current: {saved.rating_role}{saved.role_assigned?"":" (default)"}</p>}<button className="gold-button" disabled={!id||busy||official.loading||!!official.error} onClick={()=>void save()}>Save rating role</button>{message&&<p role="status">{message}</p>}</details>;
}
export function RatingsBoard({orgId,role,players,teams,rosters,onPlayer,onTeam}: {orgId:string;role:string;players:Player[];teams:Team[];rosters:Roster[];onPlayer:(id:string)=>void;onTeam:(id:string)=>void}) {
  const [kind,setKind] = useState<Kind>("official"),[mode,setMode]=useState("all");
  const { refresh } = useContext(Context);
  const data=useRatings(kind);
  const activeRated = data.rows.filter(r=>r.ovr!==null&&players.some(p=>p.id===r.player_id&&p.is_active));
  const movers = activeRated.filter(r=>r.change_week!==null);
  const up = [...movers].filter(r=>r.change_week!>0).sort((a,b)=>b.change_week!-a.change_week!).slice(0,3);
  const down = [...movers].filter(r=>r.change_week!<0).sort((a,b)=>a.change_week!-b.change_week!).slice(0,3);
  const rankedTeams=teams.filter(t=>t.is_active).map(t=>({...t,...teamPower(t.id,players,rosters,data.rows)})).sort((a,b)=>(b.ovr??-1)-(a.ovr??-1)||a.name.localeCompare(b.name));
  return <section className="panel ratings-panel">
    <div className="rating-heading"><div><div className="eyebrow">IES COMPETITIVE INTELLIGENCE</div><h2>Dynamic player ratings</h2></div><button type="button" className="tab" disabled={data.loading} onClick={refresh}>Refresh</button></div>
    <p className="muted">0–99 OVR · Approved maps only · Recent form, season and career performance</p>
    <div className="rating-filters"><KindPicker kind={kind} change={setKind}/><label>Rating scope<select value={mode} onChange={e=>setMode(e.target.value)}><option value="all">Overall</option>{modeLabels.map(([m,label])=><option key={m} value={m}>{label}</option>)}</select></label></div>
    {data.loading||data.error?<RatingError result={data}/>:<>
      <div className="rating-summary"><div><small>Rated players</small><strong>{activeRated.length}</strong></div><div><small>Established</small><strong>{activeRated.filter(r=>r.maps>=25).length}</strong></div><div><small>Provisional</small><strong>{activeRated.filter(r=>r.maps<25).length}</strong></div></div>
      <h3>{mode==="all"?"Overall rankings":modeLabels.find(([m])=>m===mode)?.[1]+" rankings"}</h3>
      <p className="muted">P = provisional (10–24 maps). Unrated players are not ranked. Right column: 7-day OVR change for overall ratings.</p>
      <RankedPlayers data={data} players={players} onPlayer={onPlayer} includeUnrated mode={mode}/>
      <div className="rating-movers">{[[up,"Rising · last 7 days"],[down,"Falling · last 7 days"]].map(([list,label])=><div className="mode-card" key={String(label)}><h3>{String(label)}</h3>{!(list as Rating[]).length?<p>No eligible changes.</p>:(list as Rating[]).map(r=><div className="rating-mover" key={r.player_id}><button type="button" className="rating-name" onClick={()=>onPlayer(r.player_id)}>{players.find(p=>p.id===r.player_id)?.gamertag}</button><Change value={r.change_week}/></div>)}</div>)}</div>
      <h3>Team power · overall</h3><p className="muted">Mean OVR of all active, current, non-substitute roster members. At least four members and all must be rated. Transfers affect current team power, not a player's past maps.</p>
      {rankedTeams.map(t=><div className="rating-list-row" key={t.id}><button type="button" className="rating-name" onClick={()=>onTeam(t.id)}>{t.name}<small>{t.count}/{t.members} rated · {t.ovr===null?"Unrated":t.provisional?"Provisional":"Established"}</small></button><strong>{t.ovr??"—"}</strong></div>)}
    </>}
    {["owner","admin"].includes(role)&&<RoleManager orgId={orgId} players={players}/>}
    <details className="ratings-section"><summary>How ratings are calculated</summary><p>Each attribute blends the last 20 maps (50%), active season (30%) and career (20%). Missing periods or attributes redistribute their weight. No active-season maps? Recent form and career are used instead. Ratings and mode ratings each require at least 10 maps, and become established at 25.</p><div className="rating-weights"><table><thead><tr><th>Attribute</th>{roleOptions.map(r=><th key={r}>{r}</th>)}</tr></thead><tbody>{categories.map((c,i)=><tr key={c}><td>{c}</td>{weightOptions.map((w,j)=><td key={j}>{w[i]}%</td>)}</tr>)}</tbody></table></div><p>Slaying blends kill share (65%) and kills per map (35%). Objective uses Hardpoint hill seconds or S&amp;D plants + defuses; Hijack objective is not scored. Damage and survival use mode-specific per-map benchmarks. Consistency measures the spread of slaying scores, capped by their average + 12. Winning uses 70% map and 30% series results.</p><p>Initial benchmarks: Hardpoint 25 kills/deaths, 3,000 damage, 60 hill seconds; S&amp;D 7 kills/deaths, 1,000 damage, one plant/defuse; Hijack 20 kills/deaths and 2,500 damage. These are starting anchors, not measured IES averages. No opponent-strength adjustment yet.</p><p>History is recalculated from currently approved results, using the season recorded on each series and the current rating role. Corrections, deletions and role changes may change previous ratings. Career high includes reconstructed eligible series and the current rating.</p></details>
  </section>;
}

export function CompareRatings({left,right,kind}:{left:string;right:string;kind:Kind}) {
  const data=useRatings(kind);
  const a=data.rows.find(r=>r.player_id===left),b=data.rows.find(r=>r.player_id===right);
  return <div className="ratings-section"><h3>Current {kind==="official"?"official":"scrim"} rating attributes</h3>
    {data.loading||data.error?<RatingError result={data}/>:<><p className="muted">Lifetime-based dynamic ratings, independent of the selected match filters. A dash means unavailable or fewer than 10 approved maps.</p>
    {categories.map((c,i)=>{const x=a?.attributes?.[i]??null,y=b?.attributes?.[i]??null;return <div className="compare-metric" key={c}><div className="compare-values"><strong className={x!==null&&y!==null&&x>y?"compare-leading":""}>{x??"—"}</strong><span>{c}</span><strong className={x!==null&&y!==null&&y>x?"compare-leading":""}>{y??"—"}</strong></div><div className="compare-bars"><div><i style={{width:((x??0)/99*100)+"%"}}/></div><div><i style={{width:((y??0)/99*100)+"%"}}/></div></div></div>;})}</>}
  </div>;
}
