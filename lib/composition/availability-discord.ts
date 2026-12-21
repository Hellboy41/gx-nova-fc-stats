import { createHash, createPublicKey, verify } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { type Composition, type Availability } from "@/lib/composition/model";

export type DiscordStatus = Exclude<Availability,"unknown">;
export type DiscordResponse = {discordId:string;name:string;status:DiscordStatus;updatedAt:string};
export type AvailabilityState = {
  configured:boolean; botReady:boolean; requestId:string|null; messageId:string|null;
  closesAt:string|null; responses:DiscordResponse[]; revision:string;
};
export const snowflake=(v:unknown):v is string=>typeof v==="string" && /^\d{15,24}$/.test(v);
export const uuid=(v:unknown):v is string=>typeof v==="string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function verifyDiscordSignature(body:string,signature:string|null,timestamp:string|null,key:string|undefined,now=Date.now()) {
  if(!signature || !/^[0-9a-f]{128}$/i.test(signature) || !timestamp || !/^\d{10}$/.test(timestamp) ||
     Math.abs(now-Number(timestamp)*1000)>300000 || !key || !/^[0-9a-f]{64}$/i.test(key)) return false;
  try {
    const publicKey=createPublicKey({key:Buffer.concat([Buffer.from("302a300506032b6570032100","hex"),Buffer.from(key,"hex")]),format:"der",type:"spki"});
    return verify(null,Buffer.from(timestamp+body),publicKey,Buffer.from(signature,"hex"));
  } catch { return false; }
}
export function parisDeadline(date:string,time:string):string {
  const target=Date.parse(date+"T"+time+":00Z");
  if(!Number.isFinite(target)) throw new Error("Échéance invalide.");
  const fmt=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  let guess=target;
  for(let i=0;i<3;i++){
    const parts=Object.fromEntries(fmt.formatToParts(new Date(guess)).map(p=>[p.type,p.value]));
    const represented=Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:00Z`);
    const delta=target-represented;
    if(!delta) return new Date(guess).toISOString();
    guess+=delta;
  }
  throw new Error("Cette heure n’existe pas à cause du changement d’heure.");
}
export async function readAvailability(rosterId:string,date:string) {
  const admin=createAdminClient();
  const [channel,request,links]=await Promise.all([
    admin.from("team_availability_channels").select("channel_id").eq("roster_id",rosterId).maybeSingle(),
    admin.from("team_availability_requests").select("id,message_id,closes_at").eq("roster_id",rosterId).eq("session_date",date).maybeSingle(),
    admin.from("team_discord_player_links").select("discord_id,player_key").eq("roster_id",rosterId),
  ]);
  if(channel.error || request.error || links.error) throw channel.error??request.error??links.error;
  const responses:DiscordResponse[]=[];
  if(request.data) {
    const r=await admin.from("team_availability_responses").select("discord_id,display_name,status,updated_at")
      .eq("request_id",request.data.id).order("display_name");
    if(r.error) throw r.error;
    for(const row of r.data??[]) responses.push({discordId:row.discord_id,name:row.display_name,status:row.status,updatedAt:row.updated_at});
  }
  const linkMap=Object.fromEntries((links.data??[]).map(l=>[l.discord_id,l.player_key])) as Record<string,string>;
  const state:AvailabilityState={configured:Boolean(channel.data),
    botReady:Boolean(process.env.DISCORD_BOT_TOKEN && /^[0-9a-f]{64}$/i.test(process.env.DISCORD_APPLICATION_PUBLIC_KEY??"")),
    requestId:request.data?.id??null,messageId:request.data?.message_id??null,closesAt:request.data?.closes_at??null,
    responses,revision:createHash("sha256").update(JSON.stringify([request.data,responses,linkMap])).digest("hex")};
  return {state,links:linkMap};
}
export function applyAvailability(data:Composition,responses:DiscordResponse[],links:Record<string,string>,savedAt?:string|null) {
  const players=data.players.map(p=>{
    const linked=Object.entries(links).find(([,id])=>id===p.id)?.[0];
    return linked && !p.discordId?{...p,discordId:linked}:p;
  });
  const availability={...data.availability};
  for(const response of responses) {
    if(savedAt && Date.parse(response.updatedAt)<=Date.parse(savedAt)) continue;
    const player=players.find(p=>p.discordId===response.discordId);
    if(player) availability[player.id]=response.status;
  }
  const updated={...data,players,availability};
  return {data:updated,changed:JSON.stringify(updated)!==JSON.stringify(data)};
}
export async function saveDiscordLinks(rosterId:string,data:Composition) {
  const links=data.players.filter(p=>p.discordId).map(p=>({roster_id:rosterId,discord_id:p.discordId!,player_key:p.id}));
  if(!links.length) return;
  const {error}=await createAdminClient().from("team_discord_player_links").upsert(links,{onConflict:"roster_id,discord_id"});
  if(error) throw new Error("Association Discord impossible. Vérifie que chaque compte correspond à un seul joueur.");
}
export class DiscordRateLimitError extends Error {
  constructor(public readonly retryAfterMs:number) { super("Limite temporaire Discord."); }
}
export async function botRequest(endpoint:string,method:"GET"|"POST"|"PATCH",body?:unknown) {
  const token=process.env.DISCORD_BOT_TOKEN;
  if(!token) throw new Error("Le bot Discord n’est pas configuré.");
  const response=await fetch("https://discord.com/api/v10"+endpoint,{
    method,headers:{Authorization:"Bot "+token,...(body?{"Content-Type":"application/json"}:{})},
    ...(body?{body:JSON.stringify(body)}:{}),cache:"no-store",signal:AbortSignal.timeout(10000),
  });
  if(response.status===429) {
    const details=await response.json().catch(()=>({}));
    const seconds=Number(details.retry_after);
    throw new DiscordRateLimitError(Number.isFinite(seconds)&&seconds>0?Math.ceil(seconds*1000):1000);
  }
  if(!response.ok) throw new Error("Discord refuse l’opération (HTTP "+response.status+"). Vérifie les droits du bot.");
  return response.status===204?null:await response.json();
}
export const availabilityButtons=(id:string)=>[{type:1,components:[
  {type:2,style:3,label:"Disponible",custom_id:"atyom_avail:"+id+":available"},
  {type:2,style:2,label:"Incertain",custom_id:"atyom_avail:"+id+":maybe"},
  {type:2,style:4,label:"Absent",custom_id:"atyom_avail:"+id+":absent"},
]}];
