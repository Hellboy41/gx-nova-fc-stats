import { compositionFormation, type Composition } from "@/lib/composition/model";

export type MvpCandidate={id:string;name:string;position:string};
export type MvpPollView={
  candidates:MvpCandidate[];counts:number[];isOpen:boolean;messageUrl:string|null;
};

export function mvpCandidates(data:Composition,benchIds:string[]):MvpCandidate[]|null {
  const slots=compositionFormation(data.formation)?.slots??[];
  if(slots.length!==11 || slots.some(s=>!data.assignments[s.slot])) return null;
  if(new Set(benchIds).size!==benchIds.length || benchIds.some(id=>!data.bench.includes(id))) return null;
  const byId=new Map(data.players.map(p=>[p.id,p]));
  const candidates=[
    ...slots.map(s=>({id:data.assignments[s.slot],position:s.slot})),
    ...data.bench.filter(id=>benchIds.includes(id)).map(id=>({id,position:"REM"})),
  ];
  if(candidates.length>23 || new Set(candidates.map(c=>c.id)).size!==candidates.length ||
    candidates.some(c=>!byId.has(c.id))) return null;
  return candidates.map(c=>({...c,name:byId.get(c.id)!.name}));
}

const escape=(s:string)=>s.replace(/[\u0000-\u001f\u007f]/g," ").replace(/@/g,"@\u200b").replace(/[\\`*_~|>\[\]<>]/g,"\\$&");
export function mvpMessage(id:string,team:string,date:string,candidates:MvpCandidate[],counts:number[],isOpen:boolean) {
  const total=counts.reduce((sum,n)=>sum+n,0);
  const max=Math.max(0,...counts);
  const winners=max>0?candidates.filter((_,i)=>counts[i]===max).map(c=>escape(c.name)):[];
  const dateLabel=new Intl.DateTimeFormat("fr-FR",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"})
    .format(new Date(date+"T12:00:00Z"));
  const lines=candidates.map((c,i)=>"`"+c.position+"` "+escape(c.name)+" · "+(counts[i]??0)+" voix");
  const description=[
    isOpen?"Choisissez le MVP de la soirée dans la liste ci-dessous. Votre vote reste modifiable.":"Sondage clôturé.",
    ...(!isOpen?[winners.length?"🏆 "+(winners.length>1?"Ex æquo · ":"MVP · ")+winners.join(", "):"Aucun vote enregistré."]:[]),
    "",...lines,"", "**"+total+" vote"+(total>1?"s":"")+"**",
  ].join("\n");
  return {content:"",embeds:[{title:"🏆 MVP de la soirée · "+escape(team.slice(0,80)),description,
    color:isOpen?0x7356ef:0xfacc46,footer:{text:dateLabel}}],
    components:isOpen?[{type:1,components:[{type:3,custom_id:"atyom_mvp:"+id,placeholder:"Voter pour le MVP",
      min_values:1,max_values:1,options:candidates.map((c,i)=>({
        label:c.name.slice(0,100),description:c.position,value:String(i),
      }))}]}]:[],allowed_mentions:{parse:[]}};
}
