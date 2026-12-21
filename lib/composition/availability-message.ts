import type { DiscordResponse, DiscordStatus } from "@/lib/composition/availability-discord";

const escapeName=(name:string)=>name.replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,40)
  .replace(/@/g,"@\u200b").replace(/[\\`*_~|>\[\]<>]/g,"\\$&") || "Joueur";

function responseField(responses:DiscordResponse[],status:DiscordStatus,label:string) {
  const names=responses.filter(r=>r.status===status).sort((a,b)=>a.name.localeCompare(b.name,"fr")).map(r=>escapeName(r.name));
  const lines:string[]=[];
  for(const name of names) {
    const remaining=names.length-lines.length-1;
    const candidate=[...lines,name].join("\n");
    if(candidate.length+(remaining>0?("\n+ "+remaining+" autres").length:0)>1024) break;
    lines.push(name);
  }
  if(lines.length<names.length) lines.push("+ "+(names.length-lines.length)+" autres");
  return {name:label+" ("+names.length+")",value:lines.join("\n")||"Aucune réponse",inline:true};
}

export function availabilityEmbed(input:{
  team:string; competition:string; meetingAt:string; closesAt:string; responses:DiscordResponse[]; bannerUrl?:string;
}) {
  const stamp=(date:string)=>Math.floor(Date.parse(date)/1000);
  return {
    title:"Disponibilités · "+input.team.slice(0,80),
    description:"📅 Rendez-vous <t:"+stamp(input.meetingAt)+":F>\n🏆 "+input.competition+
      "\nRépondez avec les boutons ci-dessous. Modification possible avant <t:"+stamp(input.closesAt)+":F>.",
    color:0x7356ef,
    fields:[
      responseField(input.responses,"available","✅ Disponibles"),
      responseField(input.responses,"absent","❌ Absents"),
      responseField(input.responses,"maybe","❔ Incertains"),
    ],
    ...(input.bannerUrl?{image:{url:input.bannerUrl}}:{}),
  };
}
