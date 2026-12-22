import { createAdminClient } from "@/lib/supabase/admin";
import { decryptWebhook, parseWebhook } from "@/lib/discord/crypto";
import { DEFAULT_EVENING_MESSAGE, eveningPageCount, formatEveningMessage, MAX_EVENING_PAGES, validEveningTemplate } from "@/lib/composition/evening-results";
import { readEveningResults } from "@/lib/composition/evening-results-server";
import { renderEveningResultsImage } from "@/lib/composition/render";
import { deliverDiscordMessage } from "@/lib/composition/discord-delivery";
import type { AtyomRoster } from "@/lib/platform/rosters";

export async function eveningPublicationSettings(rosterId:string,date:string) {
  const db=createAdminClient();
  const [channel,post]=await Promise.all([
    db.from("team_composition_channels").select("channel_id,delivery_mode").eq("roster_id",rosterId).eq("kind","debrief").maybeSingle(),
    db.from("team_composition_evening_posts").select("message_template,message_id,last_error").eq("roster_id",rosterId).eq("session_date",date).maybeSingle(),
  ]);
  if(channel.error || post.error) throw channel.error??post.error;
  return {configured:Boolean(channel.data && (channel.data.delivery_mode!=="bot" || process.env.DISCORD_BOT_TOKEN)),
    messageTemplate:post.data?.message_template??DEFAULT_EVENING_MESSAGE,published:Boolean(post.data?.message_id),
    lastError:post.data?.last_error??null};
}
export async function saveEveningTemplate(rosterId:string,date:string,template:unknown) {
  if(!validEveningTemplate(template)) throw new Error("Le texte proposé est invalide.");
  const db=createAdminClient();
  const insert=await db.from("team_composition_evening_posts").upsert(
    {roster_id:rosterId,session_date:date},{onConflict:"roster_id,session_date",ignoreDuplicates:true});
  if(insert.error) throw insert.error;
  const {error}=await db.from("team_composition_evening_posts").update({message_template:template,updated_at:new Date().toISOString()})
    .eq("roster_id",rosterId).eq("session_date",date);
  if(error) throw error;
}

export async function publishEveningResults(roster:AtyomRoster,date:string,template:unknown) {
  if(process.env.VERCEL_ENV==="preview") throw new Error("La publication est désactivée sur les aperçus.");
  if(!validEveningTemplate(template)) throw new Error("Le texte proposé est invalide.");
  const db=createAdminClient(),key={roster_id:roster.id,session_date:date};
  const {data:channel,error:channelError}=await db.from("team_composition_channels")
    .select("webhook_ciphertext,delivery_mode,guild_id,channel_id").eq("roster_id",roster.id).eq("kind","debrief").maybeSingle();
  if(channelError) throw channelError;
  if(!channel) throw new Error("Configure d’abord le salon Débrief.");
  const bot=channel.delivery_mode==="bot",token=process.env.DISCORD_BOT_TOKEN;
  if(bot && !token) throw new Error("Le bot Discord n’est pas configuré.");
  const target=bot?{id:"bot",apiUrl:""}:parseWebhook(decryptWebhook(channel.webhook_ciphertext!));
  const insert=await db.from("team_composition_evening_posts").upsert(key,{onConflict:"roster_id,session_date",ignoreDuplicates:true});
  if(insert.error) throw insert.error;
  const now=new Date().toISOString(),until=new Date(Date.now()+180000).toISOString();
  const lock=await db.from("team_composition_evening_posts").update({sync_lock_until:until})
    .eq("roster_id",roster.id).eq("session_date",date)
    .or("sync_lock_until.is.null,sync_lock_until.lt."+now).select("session_date").maybeSingle();
  if(lock.error) throw lock.error;
  if(!lock.data) throw new Error("Une publication est déjà en cours. Réessaie dans un instant.");
  try {
    const {data:post,error}=await db.from("team_composition_evening_posts")
      .select("message_id,channel_id,webhook_id").eq("roster_id",roster.id).eq("session_date",date).single();
    if(error) throw error;
    const results=await readEveningResults(roster,date),count=eveningPageCount(results.matches.length);
    if(!results.matches.length) throw new Error("Aucun résultat pour cette soirée.");
    if(count>MAX_EVENING_PAGES) throw new Error("Trop de matchs pour un seul message Discord (60 maximum).");
    const content=formatEveningMessage(template,roster.id==="gx-nova-legacy"?"AY NOVA":roster.name,results);
    if(content.length>2000) throw new Error("Le message dépasse la limite Discord de 2 000 caractères.");
    const files:Uint8Array[]=[];
    for(let i=0;i<count;i+=2) {
      files.push(...await Promise.all(Array.from({length:Math.min(2,count-i)},(_,j)=>renderEveningResultsImage(roster,results,i+j))));
    }
    const names=files.map((_,i)=>"resultats-"+date+(count>1?"-"+(i+1):"")+".png");
    const send=async(method:"POST"|"PATCH",id:string|null)=>{
      const payload={content,allowed_mentions:{parse:[]},embeds:[],
        ...(!bot && method==="POST"?{username:(roster.id==="gx-nova-legacy"?"AY NOVA":roster.name).slice(0,80)}:{}),
        attachments:names.map((filename,id)=>({id,filename}))};
      const form=new FormData();
      form.set("payload_json",JSON.stringify(payload));
      files.forEach((bytes,i)=>form.set("files["+i+"]",new Blob([new Uint8Array(bytes)],{type:"image/png"}),names[i]));
      const url=bot?"https://discord.com/api/v10/channels/"+channel.channel_id+"/messages"+(method==="PATCH"?"/"+id:""):
        method==="PATCH"?target.apiUrl+"/messages/"+id:target.apiUrl+"?wait=true";
      const response=await fetch(url,{method,body:form,cache:"no-store",
        ...(bot?{headers:{Authorization:"Bot "+token}}:{}),signal:AbortSignal.timeout(25000)});
      const result=await response.json().catch(()=>null) as {id?:string;code?:number}|null;
      if(method==="PATCH" && response.status===404 && result?.code===10008) return null;
      if(!response.ok) throw new Error("Discord refuse la publication (HTTP "+response.status+"). Vérifie le salon et les droits.");
      if(!result?.id || !/^\d{15,24}$/.test(result.id)) throw new Error("Discord n’a pas confirmé le message. Vérifie le salon avant de réessayer.");
      return result.id;
    };
    const existing=post.channel_id===channel.channel_id && post.webhook_id===target.id?post.message_id:null;
    const delivery=await deliverDiscordMessage(existing,false,send);
    const saved=await db.from("team_composition_evening_posts").update({
      message_template:template,message_id:delivery.id,channel_id:channel.channel_id,webhook_id:target.id,
      sync_lock_until:null,last_error:null,updated_at:new Date().toISOString(),
    }).eq("roster_id",roster.id).eq("session_date",date).eq("sync_lock_until",until);
    if(saved.error) throw new Error("Le message a été envoyé, mais son suivi n’a pas été enregistré. Vérifie Discord avant de réessayer.");
    return {messageId:delivery.id,pages:count};
  } catch(e) {
    // Une coupure réseau peut survenir après réception par Discord.
    const message=e instanceof Error?e.message:"Publication impossible.";
    await db.from("team_composition_evening_posts").update({sync_lock_until:null,last_error:message.slice(0,200),updated_at:new Date().toISOString()})
      .eq("roster_id",roster.id).eq("session_date",date).eq("sync_lock_until",until);
    throw new Error(message+" Vérifie le salon avant de réessayer.");
  }
}
