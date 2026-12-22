import { compositionFormation, type Composition } from "@/lib/composition/model";
import type { Confirmations } from "@/lib/composition/confirmation";

export type AutomationSettings = {
  replacements: boolean; reminders: boolean; mvp: boolean;
};
export const defaultAutomationSettings = ():AutomationSettings => ({replacements:true,reminders:false,mvp:false});
export function validAutomationSettings(value:unknown):value is AutomationSettings {
  if(!value || typeof value!=="object") return false;
  const s=value as Record<string,unknown>;
  return typeof s.replacements==="boolean" && typeof s.reminders==="boolean" && typeof s.mvp==="boolean";
}

export function parisParts(now:Date) {
  const parts=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{
    timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23",
  }).formatToParts(now).map(p=>[p.type,p.value]));
  return {date:parts.year+"-"+parts.month+"-"+parts.day,minutes:Number(parts.hour)*60+Number(parts.minute)};
}
export function shiftDay(day:string,amount:number) {
  const d=new Date(day+"T12:00:00Z");
  d.setUTCDate(d.getUTCDate()+amount);
  return d.toISOString().slice(0,10);
}
export function reminderDue(now:number,deadline:number) {
  return now>=deadline-60*60*1000 && now<deadline;
}
export function mvpDue(now:Date,sessionDate:string) {
  const p=parisParts(now);
  return (p.date===sessionDate && p.minutes>=23*60) ||
    (p.date===shiftDay(sessionDate,1) && p.minutes<15);
}
export function pendingRecipients(data:Composition,confirmations:Confirmations) {
  const players=new Map(data.players.map(p=>[p.id,p]));
  return [...new Set(Object.values(data.assignments))].flatMap(id=>{
    const p=players.get(id);
    return p?.discordId && /^\d{15,24}$/.test(p.discordId) && !confirmations[id]?[p.discordId]:[];
  }).filter((id,i,all)=>all.indexOf(id)===i);
}
export function confirmedStarters(data:Composition,confirmations:Confirmations) {
  return new Set(Object.values(data.assignments).filter(id=>confirmations[id]==="confirmed"));
}
function family(slot:string) {
  if(["GK","GB","G"].includes(slot)) return "goal";
  if(slot.startsWith("D")) return "defense";
  if(slot.startsWith("M")) return "midfield";
  if(slot.startsWith("AT")||slot.startsWith("BU")||["AG","AD","AC"].includes(slot)) return "attack";
  return "";
}
export type ReplacementSuggestion={id:string;name:string;reason:string};
export type PositionHistory=Record<string,string[]>;
export function replacementSuggestions(data:Composition,confirmations:Confirmations,history:PositionHistory) {
  const result:Record<string,ReplacementSuggestion[]>={};
  const starters=new Set(Object.values(data.assignments));
  const slots=compositionFormation(data.formation)?.slots??[];
  for(const {slot} of slots) {
    if(confirmations[data.assignments[slot]]!=="declined") continue;
    result[slot]=data.players.filter(p=>!starters.has(p.id) && confirmations[p.id]!=="declined" &&
      (confirmations[p.id]==="confirmed" || data.availability[p.id]==="available"))
      .map(p=>{
        const positions=history[p.id]??[];
        const exact=positions.filter(s=>s===slot).length;
        const similar=family(slot)?positions.filter(s=>family(s)===family(slot)).length:0;
        const score=(exact?300:similar?200:positions.length?0:100)+Math.min(exact||similar,20)*2+
          (confirmations[p.id]==="confirmed"?1:0)+(data.bench.includes(p.id)?0.5:0);
        const reason=exact?"A déjà joué à ce poste":similar?"A déjà joué dans cette ligne":
          positions.length?"Autre poste dans l’historique":"Poste à vérifier";
        return {id:p.id,name:p.name,reason,score};
      }).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name,"fr")).slice(0,3)
      .map(({id,name,reason})=>({id,name,reason}));
  }
  return result;
}
export function replaceStarter(data:Composition,slot:string,id:string):Composition|null {
  if(!data.assignments[slot] || !data.players.some(p=>p.id===id) || Object.values(data.assignments).includes(id)) return null;
  const ratings={...data.debrief.ratings},benchRatings={...data.debrief.benchRatings};
  delete ratings[slot];delete benchRatings[id];
  return {...data,assignments:{...data.assignments,[slot]:id},bench:data.bench.filter(p=>p!==id),
    debrief:{...data.debrief,ratings,benchRatings,bestSlot:data.debrief.bestSlot===slot?"":data.debrief.bestSlot,
      bestJustification:data.debrief.bestSlot===slot?"":data.debrief.bestJustification}};
}
