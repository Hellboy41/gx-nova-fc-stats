import { compositionFormation, type Composition } from "@/lib/composition/model";
import type { Confirmations } from "@/lib/composition/confirmation";

export type PresencePlayer = { id:string; name:string; slot:string; status:"confirmed"|"declined"|"pending" };
export type PresenceGroup = { label:string; players:PresencePlayer[] };

const groups = [
  {label:"Gardien",match:(slot:string)=>slot==="GK"},
  {label:"Défense",match:(slot:string)=>slot.startsWith("D")},
  {label:"Milieu",match:(slot:string)=>slot.startsWith("M")},
  {label:"Attaque",match:(slot:string)=>slot.startsWith("AT")||slot==="BU"},
];

export function presenceGroups(data:Composition, confirmations:Confirmations, names:Record<string,string>={}) {
  const players=new Map(data.players.map(p=>[p.id,p]));
  const slots=compositionFormation(data.formation)?.slots??[];
  const starters:PresencePlayer[]=slots.flatMap(({slot}):PresencePlayer[]=>{
    const player=players.get(data.assignments[slot]);
    return player?[{id:player.id,name:names[player.id]||player.name,slot,
      status:confirmations[player.id]??"pending"} satisfies PresencePlayer]:[];
  });
  const grouped:PresenceGroup[]=groups.map(g=>({label:g.label,players:starters.filter(p=>g.match(p.slot))}))
    .filter(g=>g.players.length>0);
  const bench:PresencePlayer[]=data.bench.flatMap(id=>{
    const player=players.get(id);
    return player?[{id,name:names[id]||player.name,slot:"Remplaçant",status:confirmations[id]??"pending"}]:[];
  });
  const counts={
    confirmed:starters.filter(p=>p.status==="confirmed").length,
    declined:starters.filter(p=>p.status==="declined").length,
    pending:starters.filter(p=>p.status==="pending").length,
  };
  return {groups:grouped,bench,counts};
}

export const presenceIcon=(status:PresencePlayer["status"])=>status==="confirmed"?"🟢":status==="declined"?"🔴":"🟡";

export function discordDisplayName(value:unknown):string {
  return typeof value==="string"?Array.from(value.replace(/[\u0000-\u001f\u007f]/g," ").trim()).slice(0,40).join(""):"";
}
function escapeDiscordName(value:string) {
  return discordDisplayName(value).replace(/@/g,"@\u200b").replace(/[\\`*_~|[\]<>]/g,"\\$&");
}
export function presenceEmbed(data:Composition,confirmations:Confirmations,names:Record<string,string>) {
  const {groups,bench,counts}=presenceGroups(data,confirmations,names);
  const line=(p:PresencePlayer)=>presenceIcon(p.status)+" **"+escapeDiscordName(p.name)+"** · "+p.slot;
  const benchFields:{name:string;value:string;inline:boolean}[]=[];
  let value="";
  for(const player of bench) {
    const row=line(player);
    if(value && value.length+row.length+1>1000) {
      benchFields.push({name:benchFields.length?"Remplaçants · suite":"Remplaçants",value,inline:false});
      value="";
    }
    value+= (value?"\n":"")+row;
  }
  if(value) benchFields.push({name:benchFields.length?"Remplaçants · suite":"Remplaçants",value,inline:false});
  return {
    title:"Présences de la composition",
    description:"🟢 **"+counts.confirmed+" confirmés** · 🔴 **"+counts.declined+" absents** · 🟡 **"+counts.pending+" en attente**",
    fields:[
      ...groups.map(g=>({name:g.label,value:g.players.map(line).join("\n"),inline:false})),
      ...benchFields,
    ],
  };
}
