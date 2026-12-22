export type Contribution={name:string;goals:number|null;assists:number|null};
export type EveningMatch={id:string;playedAt:string;opponent:string;goalsFor:number;goalsAgainst:number;
  result:"V"|"N"|"D";manual:boolean;timeKnown?:boolean;players:Contribution[]|null};
export type EveningResults={date:string;matches:EveningMatch[]};
export const DEFAULT_EVENING_MESSAGE=[
  "🏁 **Bilan de la soirée du {date}** · **{equipe}**",
  "{bilan}",
  "",
  "👏 Merci à tous pour la session ! Retrouvez les scores, les buteurs et les passes décisives sur le visuel.",
].join("\n");

const record=(v:unknown):Record<string,unknown>|null =>
  v && typeof v==="object" && !Array.isArray(v)?v as Record<string,unknown>:null;
function count(v:unknown):number|null {
  if(v===null || v===undefined || v==="" || typeof v==="boolean") return null;
  const n=Number(v);
  return Number.isInteger(n) && n>=0 && n<=99?n:null;
}
export function playerContributions(raw:unknown):Contribution[]|null {
  const values=Array.isArray(raw)?raw:record(raw)?Object.values(raw as Record<string,unknown>):[];
  const result:Contribution[]=[];
  const seen=new Set<string>();
  for(const item of values) {
    const p=record(item);
    if(!p) continue;
    const name=[p.playername,p.playerName,p.name,p.gamertag,p.personaName]
      .find(v=>typeof v==="string" && v.trim()) as string|undefined;
    if(!name) continue;
    const clean=name.replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,40);
    if(!clean || /^(any|any player|cpu|unknown)$/i.test(clean)) continue;
    const key=String(p.blazeId??p.playerId??p.personaId??p.id??clean);
    if(seen.has(key)) continue;
    seen.add(key);
    result.push({name:clean,goals:count(p.goals),assists:count(p.assists)});
  }
  return result.some(p=>p.goals!==null || p.assists!==null)?result:null;
}
export function storedContributions(raw:unknown):Contribution[]|null {
  if(!Array.isArray(raw)) return null;
  const players=raw.flatMap(item=>{
    const p=record(item);
    if(!p || typeof p.name!=="string" || !p.name.trim()) return [];
    return [{name:p.name.replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,40),goals:count(p.goals),assists:count(p.assists)}];
  });
  return players.some(p=>p.goals!==null || p.assists!==null)?players:null;
}
export function contributors(match:EveningMatch,metric:"goals"|"assists") {
  return (match.players??[]).filter(p=>(p[metric]??0)>0)
    .sort((a,b)=>(b[metric]??0)-(a[metric]??0)||a.name.localeCompare(b.name,"fr"));
}
export function contributionText(match:EveningMatch,metric:"goals"|"assists") {
  if(!match.players || !match.players.some(p=>p[metric]!==null)) return "Non renseigné";
  const list=contributors(match,metric);
  return list.length?list.map(p=>p.name+(p[metric]!>1?" ×"+p[metric]:"")).join(", "):"Aucun";
}
export function eveningTotals(matches:EveningMatch[]) {
  return matches.reduce((a,m)=>{
    a.played++;a.goalsFor+=m.goalsFor;a.goalsAgainst+=m.goalsAgainst;
    if(m.result==="V") a.wins++; else if(m.result==="N") a.draws++; else a.losses++;
    return a;
  },{played:0,wins:0,draws:0,losses:0,goalsFor:0,goalsAgainst:0});
}
export function formatEveningMessage(template:string,team:string,data:EveningResults) {
  const t=eveningTotals(data.matches);
  const values:Record<string,string>={date:data.date.split("-").reverse().join("/"),equipe:team,
    bilan:t.played+" match(s) · "+t.wins+" V · "+t.draws+" N · "+t.losses+" D · "+t.goalsFor+"–"+t.goalsAgainst+" buts"};
  return template.replace(/\{(date|equipe|bilan)\}/g,(_,key:string)=>values[key]);
}
export function validEveningTemplate(v:unknown):v is string {
  return typeof v==="string" && Boolean(v.trim()) && v.length<=1700 &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v) &&
    v.replace(/\{(date|equipe|bilan)\}/g,(_,key:string)=>"X".repeat(key==="date"?10:key==="equipe"?80:100)).length<=2000;
}

export const EVENING_PAGE_SIZE=6;
export const MAX_EVENING_PAGES=10;
export function eveningPageCount(count:number) {
  return Math.max(1,Math.ceil(count/EVENING_PAGE_SIZE));
}
export function eveningPage(matches:EveningMatch[],page:number) {
  return matches.slice(page*EVENING_PAGE_SIZE,(page+1)*EVENING_PAGE_SIZE);
}
