import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { activeRosterById } from "@/lib/platform/rosters";
import { botRequest, DiscordRateLimitError, snowflake } from "@/lib/composition/availability-discord";
import { mvpCandidates, mvpMessage, type MvpCandidate, type MvpPollView } from "@/lib/composition/mvp";
import type { Composition } from "@/lib/composition/model";

type Poll={
  id:string;roster_id:string;session_date:string;guild_id:string;channel_id:string;message_id:string|null;
  candidates:MvpCandidate[];is_open:boolean;rendered_payload_hash:string|null;
};
const fields="id,roster_id,session_date,guild_id,channel_id,message_id,candidates,is_open,rendered_payload_hash";
const pause=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
async function byId(id:string):Promise<Poll> {
  const {data,error}=await createAdminClient().from("team_composition_mvp_polls").select(fields).eq("id",id).single();
  if(error||!data) throw new Error("Sondage introuvable.");
  return data as Poll;
}
async function votes(poll:Poll) {
  const counts=Array.from({length:poll.candidates.length},()=>0);
  for(let offset=0;;offset+=500) {
    const {data,error}=await createAdminClient().from("team_composition_mvp_votes").select("candidate_index")
      .eq("poll_id",poll.id).order("discord_id").range(offset,offset+499);
    if(error) throw new Error("Lecture des votes impossible.");
    for(const row of data??[]) if(Number.isInteger(row.candidate_index)&&row.candidate_index in counts) counts[row.candidate_index]++;
    if((data?.length??0)<500) return counts;
  }
}
function view(poll:Poll,counts:number[]):MvpPollView {
  return {candidates:poll.candidates,counts,isOpen:poll.is_open,
    messageUrl:poll.message_id&&snowflake(poll.guild_id)&&snowflake(poll.channel_id)&&snowflake(poll.message_id)
      ?"https://discord.com/channels/"+poll.guild_id+"/"+poll.channel_id+"/"+poll.message_id:null};
}
export async function readMvpPoll(rosterId:string,date:string):Promise<MvpPollView|null> {
  const {data,error}=await createAdminClient().from("team_composition_mvp_polls").select(fields)
    .eq("roster_id",rosterId).eq("session_date",date).maybeSingle();
  if(error) throw new Error("Lecture du sondage impossible.");
  if(!data || !data.message_id) return null;
  const poll=data as Poll;
  return view(poll,await votes(poll));
}
async function withLock<T>(id:string,fn:(poll:Poll,lock:string)=>Promise<T>) {
  const db=createAdminClient();
  let lock="";
  for(let attempt=0;attempt<35;attempt++) {
    const now=new Date();
    lock=new Date(now.getTime()+60000).toISOString();
    const r=await db.from("team_composition_mvp_polls").update({sync_lock_until:lock}).eq("id",id)
      .or("sync_lock_until.is.null,sync_lock_until.lt."+now.toISOString()).select("id").maybeSingle();
    if(r.error) throw new Error("Verrouillage du sondage impossible.");
    if(r.data) {
      try { return await fn(await byId(id),lock); }
      finally { await db.from("team_composition_mvp_polls").update({sync_lock_until:null}).eq("id",id).eq("sync_lock_until",lock); }
    }
    await pause(350+Math.floor(Math.random()*250));
  }
  throw new Error("Une actualisation du sondage est en cours. Réessaie.");
}
async function render(poll:Poll) {
  const roster=await activeRosterById(poll.roster_id);
  if(!roster) throw new Error("Équipe introuvable.");
  const counts=await votes(poll);
  const payload=mvpMessage(poll.id,roster.id==="gx-nova-legacy"?"AY NOVA":roster.name,poll.session_date,poll.candidates,counts,poll.is_open);
  const hash=createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  return {counts,payload,hash};
}
async function patchLocked(poll:Poll,lock:string) {
  if(!poll.message_id) throw new Error("Le sondage n’est pas encore publié.");
  const {counts,payload,hash}=await render(poll);
  if(hash!==poll.rendered_payload_hash) {
    for(let attempt=0;;attempt++) {
      try {
        await botRequest("/channels/"+poll.channel_id+"/messages/"+poll.message_id,"PATCH",payload);break;
      } catch(error) {
        if(!(error instanceof DiscordRateLimitError) || error.retryAfterMs>3000 || attempt>=2) throw error;
        await pause(error.retryAfterMs+100);
      }
    }
    const saved=await createAdminClient().from("team_composition_mvp_polls").update({rendered_payload_hash:hash})
      .eq("id",poll.id).eq("sync_lock_until",lock);
    if(saved.error) throw new Error("État du sondage indisponible.");
  }
  return view(poll,counts);
}
export async function syncMvpPoll(id:string) {
  await pause(300);
  return withLock(id,patchLocked);
}
export async function publishMvpPoll(rosterId:string,date:string,data:Composition,benchIds:string[],
  automatic?:{confirmed:ReadonlySet<string>;nonce:string}) {
  const fullCandidates=mvpCandidates(data,benchIds);
  const candidates=automatic?fullCandidates?.filter(c=>automatic.confirmed.has(c.id)):fullCandidates;
  if(!candidates || candidates.length<2) throw new Error("Au moins deux joueurs sont nécessaires pour le sondage.");
  if(!process.env.DISCORD_BOT_TOKEN) throw new Error("Le bot Discord n’est pas configuré.");
  const db=createAdminClient();
  const channel=await db.from("team_composition_channels").select("guild_id,channel_id")
    .eq("roster_id",rosterId).eq("kind","composition").maybeSingle();
  if(channel.error || !channel.data || !snowflake(channel.data.guild_id) || !snowflake(channel.data.channel_id))
    throw new Error("Configure d’abord le salon Compo.");
  const inserted=await db.from("team_composition_mvp_polls").insert({
    roster_id:rosterId,session_date:date,guild_id:channel.data.guild_id,channel_id:channel.data.channel_id,candidates,
  });
  if(inserted.error && inserted.error.code!=="23505") throw new Error("Création du sondage impossible.");
  const r=await db.from("team_composition_mvp_polls").select("id").eq("roster_id",rosterId).eq("session_date",date).single();
  if(r.error || !r.data) throw new Error("Sondage introuvable.");
  return withLock(r.data.id,async(poll,lock)=>{
    if(poll.message_id) return view(poll,await votes(poll));
    if(poll.guild_id!==channel.data!.guild_id || poll.channel_id!==channel.data!.channel_id)
      throw new Error("Le salon Compo a changé depuis la préparation du sondage.");
    const updated=await db.from("team_composition_mvp_polls").update({candidates,is_open:true})
      .eq("id",poll.id).eq("sync_lock_until",lock);
    if(updated.error) throw new Error("Préparation du sondage impossible.");
    poll={...poll,candidates,is_open:true};
    const {counts,payload,hash}=await render(poll);
    const sent=await botRequest("/channels/"+poll.channel_id+"/messages","POST",
      automatic?{...payload,nonce:automatic.nonce,enforce_nonce:true}:payload);
    if(!snowflake(sent?.id)) throw new Error("Discord n’a pas confirmé le message.");
    const saved=await db.from("team_composition_mvp_polls").update({message_id:sent.id,rendered_payload_hash:hash})
      .eq("id",poll.id).eq("sync_lock_until",lock);
    if(saved.error) throw new Error("Impossible de conserver la référence du message Discord.");
    return view({...poll,message_id:sent.id},counts);
  });
}
export async function manageMvpPoll(rosterId:string,date:string,close:boolean) {
  const r=await createAdminClient().from("team_composition_mvp_polls").select("id")
    .eq("roster_id",rosterId).eq("session_date",date).maybeSingle();
  if(r.error || !r.data) throw new Error("Sondage introuvable.");
  return withLock(r.data.id,async(poll,lock)=>{
    if(!poll.message_id) throw new Error("Le sondage n’est pas encore publié.");
    if(close && poll.is_open) {
      const updated=await createAdminClient().from("team_composition_mvp_polls").update({is_open:false})
        .eq("id",poll.id).eq("sync_lock_until",lock);
      if(updated.error) throw new Error("Clôture du sondage impossible.");
      poll={...poll,is_open:false};
    }
    return patchLocked(poll,lock);
  });
}
