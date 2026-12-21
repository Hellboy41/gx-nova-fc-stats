import type { Composition } from "@/lib/composition/model";
export type ConfirmationStatus="confirmed"|"declined";
export type Confirmations=Record<string,ConfirmationStatus>;
export const confirmationLabels:Record<ConfirmationStatus,string>={confirmed:"Présence confirmée",declined:"Absence confirmée"};
export const confirmationButtons=(token:string,closed:boolean)=>[{type:1,components:[
  {type:2,style:3,label:"Je serai présent",custom_id:"atyom_presence:"+token+":confirmed",...(closed?{disabled:true}:{})},
  {type:2,style:4,label:"Je serai absent",custom_id:"atyom_presence:"+token+":declined",...(closed?{disabled:true}:{})},
]}];
export function selectedConfirmations(data:Composition,rows:{player_key:string;discord_id:string;status:string}[],
  links:Record<string,string>):Confirmations {
  const selected=new Set([...Object.values(data.assignments),...data.bench]);
  const players=new Map(data.players.map(p=>[p.id,p]));
  const result:Confirmations={};
  for(const row of rows) {
    const player=players.get(row.player_key);
    const linked=player?.discordId??Object.entries(links).find(([,id])=>id===row.player_key)?.[0];
    if(selected.has(row.player_key) && linked===row.discord_id && (row.status==="confirmed"||row.status==="declined"))
      result[row.player_key]=row.status;
  }
  return result;
}
