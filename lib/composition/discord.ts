import { createAdminClient } from "@/lib/supabase/admin";
import { decryptWebhook, encryptWebhook, parseWebhook } from "@/lib/discord/crypto";
import { readSession } from "@/lib/composition/server";
import { renderCompositionImage } from "@/lib/composition/render";
import { announcementOf, compositionFormation, type Composition, type PublicationKind } from "@/lib/composition/model";
import { formatAnnouncement } from "@/lib/composition/announcement";
import { debriefMessageTemplateOf, formatDebriefMessage } from "@/lib/composition/debrief-announcement";
import { confirmationButtons } from "@/lib/composition/confirmation";
import { confirmationHash, readConfirmations } from "@/lib/composition/confirmation-server";
import { presenceEmbed } from "@/lib/composition/presence-presentation";
import { readPresenceNames } from "@/lib/composition/presence-names";
import { parisDeadline } from "@/lib/composition/availability-discord";
import type { AtyomRoster } from "@/lib/platform/rosters";
import { deliverDiscordMessage } from "@/lib/composition/discord-delivery";

type Channel = { webhook_ciphertext:string|null; delivery_mode:"webhook"|"bot"; guild_id:string; channel_id:string };
export async function channelSettings(rosterId:string) {
  const {data,error}=await createAdminClient().from("team_composition_channels")
    .select("kind,channel_id,guild_id").eq("roster_id",rosterId);
  if(error) throw error;
  return { channels:data??[], botConfigured:Boolean(process.env.DISCORD_BOT_TOKEN) };
}
export async function configureChannel(rosterId:string,kind:PublicationKind,raw:string) {
  const parsed=parseWebhook(raw);
  const response=await fetch(parsed.apiUrl,{cache:"no-store",signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw new Error("Discord refuse ce webhook. Vérifie son adresse.");
  const body=await response.json() as {id?:string;guild_id?:string;channel_id?:string;type?:number};
  if(body.id!==parsed.id || body.type!==1 || !/^\d{15,24}$/.test(body.guild_id??"") ||
      !/^\d{15,24}$/.test(body.channel_id??"")) throw new Error("Webhook de salon Discord invalide.");
  const admin=createAdminClient();
  const {data:other,error:readError}=await admin.from("team_composition_channels")
    .select("kind").eq("roster_id",rosterId).eq("channel_id",body.channel_id!).neq("kind",kind).maybeSingle();
  if(readError) throw readError;
  if(other) throw new Error("Choisis un salon différent pour la composition et le débrief.");
  const {error}=await admin.from("team_composition_channels").upsert({
    roster_id:rosterId,kind,delivery_mode:"webhook",webhook_ciphertext:encryptWebhook(parsed.apiUrl),
    guild_id:body.guild_id,channel_id:body.channel_id,updated_at:new Date().toISOString(),
  },{onConflict:"roster_id,kind"});
  if(error) throw error;
}
function ready(kind:PublicationKind,data:Composition) {
  const slots=compositionFormation(data.formation)?.slots ?? [];
  if(slots.length!==11 || slots.some(s=>!data.assignments[s.slot]))
    throw new Error("Complète les 11 postes avant de publier.");
  if(kind==="debrief" && !data.debrief.summary.trim())
    throw new Error("Renseigne le bilan collectif avant de publier le débrief.");
}
async function send(apiUrl:string,method:"POST"|"PATCH",messageId:string|null,bytes:Uint8Array,
                    roster:AtyomRoster,date:string,kind:PublicationKind,data:Composition,botChannel?:string,
                    buttons?:ReturnType<typeof confirmationButtons>,presence?:ReturnType<typeof presenceEmbed>) {
  const filename=kind+"-"+date+".png";
  const announcement=announcementOf(data);
  const content=kind==="composition"?formatAnnouncement(date,data.formation,announcement):
    formatDebriefMessage(date,roster.id==="gx-nova-legacy"?"AY NOVA":roster.name,debriefMessageTemplateOf(data.debrief));
  if(content.length>2000) throw new Error("Le texte de publication dépasse la limite de 2 000 caractères de Discord.");
  const payload={
    content,
    allowed_mentions:{parse:kind==="composition" && method==="POST" && announcement.mentionEveryone?["everyone"]:[]},
    ...(!botChannel && method==="POST"?{username:(roster.id==="gx-nova-legacy"?"AY NOVA":roster.name).slice(0,80)}:{}),
    ...(buttons?{components:buttons}:{}),
    // Un PNG joint directement profite de l’affichage des médias de Discord.
    embeds:kind==="debrief"?[]:[{...presence,image:{url:"attachment://"+filename}}],
    attachments:[{id:0,filename}],
  };
  const form=new FormData();
  form.set("payload_json",JSON.stringify(payload));
  form.set("files[0]",new Blob([new Uint8Array(bytes)],{type:"image/png"}),filename);
  const token=process.env.DISCORD_BOT_TOKEN;
  if(botChannel && !token) throw new Error("Le bot Discord n’est pas configuré.");
  const url=botChannel
    ? "https://discord.com/api/v10/channels/"+botChannel+"/messages"+(method==="PATCH"?"/"+messageId:"")
    : method==="PATCH"?apiUrl+"/messages/"+messageId:apiUrl+"?wait=true";
  const response=await fetch(url,{method,body:form,cache:"no-store",
    ...(botChannel?{headers:{Authorization:"Bot "+token}}:{}),signal:AbortSignal.timeout(20000)});
  const result=await response.json().catch(()=>null) as {id?:string;code?:number}|null;
  if(method==="PATCH" && response.status===404 && result?.code===10008) return null;
  if(!response.ok) throw new Error(response.status===429
    ?"Discord limite temporairement les envois. Réessaie dans un instant."
    :"Discord refuse la publication (HTTP "+response.status+"). Vérifie les droits du bot ou le webhook.");
  if(!result?.id || !/^\d{15,24}$/.test(result.id)) throw new Error("Réponse Discord invalide.");
  return result.id;
}
/** Une seule synchronisation par publication à la fois. Les aperçus Vercel restent silencieux. */
export async function syncCompositionPost(roster:AtyomRoster,date:string,kind:PublicationKind,onlyExisting=false,confirmationsOnly=false) {
  const admin=createAdminClient();
  const key={roster_id:roster.id,session_date:date,kind};
  const query=()=>admin.from("team_composition_posts").select("channel_id,webhook_id,message_id,synced_version,confirmation_token,confirmation_hash")
    .eq("roster_id",roster.id).eq("session_date",date).eq("kind",kind).maybeSingle();
  const initial=await query();
  let post=initial.data;
  const readError=initial.error;
  if(readError) throw readError;
  if(onlyExisting && !post?.message_id) return {skipped:true};
  if(process.env.VERCEL_ENV==="preview") throw new Error("La publication Discord est désactivée sur les aperçus.");
  const {data:channel,error:channelError}=await admin.from("team_composition_channels")
    .select("webhook_ciphertext,delivery_mode,guild_id,channel_id").eq("roster_id",roster.id).eq("kind",kind).maybeSingle();
  if(channelError) throw channelError;
  if(!channel) throw new Error("Le salon "+(kind==="composition"?"Compo":"Débrief")+" n’est pas configuré.");
  const config=channel as Channel;
  // Les boutons interactifs nécessitent une publication du bot.
  if(kind==="composition" && (!process.env.DISCORD_BOT_TOKEN ||
    !/^[0-9a-f]{64}$/i.test(process.env.DISCORD_APPLICATION_PUBLIC_KEY??"")))
    throw new Error("Configure le bot Discord pour publier les boutons de présence.");
  const botChannel=(kind==="composition" || config.delivery_mode==="bot")?config.channel_id:undefined;
  const parsed=botChannel?{id:"bot",apiUrl:""}:parseWebhook(decryptWebhook(config.webhook_ciphertext!));
  const legacyPost=Boolean(post?.message_id && post.webhook_id!==parsed.id);
  if(onlyExisting && post?.message_id && (post.webhook_id!==parsed.id || post.channel_id!==config.channel_id))
    throw new Error("Le mode ou le salon a changé. Publie manuellement la composition avec le bot.");
  const session=await readSession(roster.id,date);
  if(!session) throw new Error("Enregistre d’abord la session.");
  ready(kind,session.payload);
  if(!post) {
    const {error}=await admin.from("team_composition_posts").insert({
      ...key,channel_id:config.channel_id,webhook_id:parsed.id,synced_version:0,
    });
    if(error && error.code!=="23505") throw error;
    const reread=await query(); if(reread.error || !reread.data) throw new Error("Publication indisponible.");
    post=reread.data;
  }
  let until="",acquired=false;
  for(let attempt=0;attempt<(onlyExisting?25:1);attempt++) {
    const now=new Date();until=new Date(now.getTime()+90000).toISOString();
    const lock=await admin.from("team_composition_posts").update({sync_lock_until:until})
      .eq("roster_id",roster.id).eq("session_date",date).eq("kind",kind)
      .or("sync_lock_until.is.null,sync_lock_until.lt."+now.toISOString()).select("kind").maybeSingle();
    if(lock.error) throw lock.error;
    if(lock.data){acquired=true;break;}
    if(onlyExisting) await new Promise(resolve=>setTimeout(resolve,500+Math.floor(Math.random()*400)));
  }
  if(!acquired) throw new Error("Une synchronisation Discord est en cours. Réessaie dans un instant.");
  try {
    const latestPost=await query();
    if(latestPost.error || !latestPost.data) throw new Error("Publication indisponible.");
    post=latestPost.data;
    if(onlyExisting && post.message_id && (post.webhook_id!==parsed.id || post.channel_id!==config.channel_id))
      throw new Error("Le mode ou le salon a changé. Publie manuellement la composition avec le bot.");
    const latestSession=await readSession(roster.id,date);
    if(!latestSession) throw new Error("Session introuvable.");
    ready(kind,latestSession.payload);
    const confirmations=kind==="composition"?await readConfirmations(roster.id,date,latestSession.payload):{};
    const names=kind==="composition"?await readPresenceNames(roster.id,config.guild_id,latestSession.payload):{};
    const hash=confirmationHash(latestSession.version,confirmations,names);
    if(confirmationsOnly && post?.confirmation_hash===hash && post.synced_version===latestSession.version) {
      const {error}=await admin.from("team_composition_posts").update({sync_lock_until:null})
        .eq("roster_id",roster.id).eq("session_date",date).eq("kind",kind).eq("sync_lock_until",until);
      if(error) throw error;
      return {skipped:true};
    }
    const buttons=kind==="composition"?confirmationButtons(post!.confirmation_token,
      Date.parse(parisDeadline(date,announcementOf(latestSession.payload).deadlineTime))<=Date.now()):undefined;
    const bytes=await renderCompositionImage(roster,date,kind,latestSession.payload,confirmations);
    const presence=kind==="composition"?presenceEmbed(latestSession.payload,confirmations,names):undefined;
    const existingId=post?.webhook_id===parsed.id && post?.channel_id===config.channel_id ? post.message_id as string|null : null;
    const delivery=await deliverDiscordMessage(existingId,onlyExisting,(method,id)=>
      send(parsed.apiUrl,method,id,bytes,roster,date,kind,latestSession.payload,botChannel,buttons,presence));
    if(delivery.missing) {
      const {error}=await admin.from("team_composition_posts").update({
        message_id:null,synced_version:0,confirmation_hash:null,sync_lock_until:null,
        last_error:"Message Discord introuvable. Une publication manuelle est nécessaire.",updated_at:new Date().toISOString(),
      }).eq("roster_id",roster.id).eq("session_date",date).eq("kind",kind).eq("sync_lock_until",until);
      if(error) throw error;
      return {skipped:true,missing:true};
    }
    const id=delivery.id;
    const {error}=await admin.from("team_composition_posts").update({
      channel_id:config.channel_id,webhook_id:parsed.id,message_id:id,synced_version:latestSession.version,
      last_error:null,sync_lock_until:null,confirmation_hash:kind==="composition"?hash:null,updated_at:new Date().toISOString(),
    }).eq("roster_id",roster.id).eq("session_date",date).eq("kind",kind).eq("sync_lock_until",until);
    if(error) throw error;
    return {skipped:false,messageId:id,version:latestSession.version,previousMessageRetained:legacyPost};
  } catch(e) {
    await admin.from("team_composition_posts").update({
      sync_lock_until:null,last_error:e instanceof Error?e.message.slice(0,200):"Échec Discord",
      updated_at:new Date().toISOString(),
    }).eq("roster_id",roster.id).eq("session_date",date).eq("kind",kind).eq("sync_lock_until",until);
    throw e;
  }
}
export async function searchDiscordMembers(rosterId:string,query:string) {
  const token=process.env.DISCORD_BOT_TOKEN;
  if(!token) throw new Error("Le bot Discord n’est pas configuré.");
  const {data,error}=await createAdminClient().from("team_composition_channels")
    .select("guild_id").eq("roster_id",rosterId).eq("kind","composition").maybeSingle();
  if(error) throw error;
  if(!data || !/^\d{15,24}$/.test(data.guild_id)) throw new Error("Configure d’abord le salon Compo.");
  const url="https://discord.com/api/v10/guilds/"+data.guild_id+"/members/search?limit=20&query="+encodeURIComponent(query);
  const response=await fetch(url,{headers:{Authorization:"Bot "+token},cache:"no-store",signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw new Error("Recherche Discord indisponible. Vérifie le bot et ses autorisations.");
  const members=await response.json() as Array<{nick?:string;user?:{id:string;username:string;global_name?:string;bot?:boolean}}>;
  return members.filter(m=>m.user && !m.user.bot).map(m=>({
    id:m.user!.id,name:(m.nick || m.user!.global_name || m.user!.username).slice(0,40),
  }));
}
