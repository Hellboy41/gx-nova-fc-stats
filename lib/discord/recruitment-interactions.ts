import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { activeRosterById } from "@/lib/platform/rosters";
import { recruitmentSettingsForGuild, refreshRecruitmentCommand } from "@/lib/discord/recruitment-server";
import { downloadRecruitmentPhoto, type RecruitmentAttachment } from "@/lib/discord/recruitment-photo";
import { discordAvatarUrl, recruitmentAuthorized, recruitmentMessage, recruitmentName, validAvatarUrl,
  validPosition, validSnowflake } from "@/lib/discord/recruitment";
import { renderRecruitmentImage } from "@/lib/discord/recruitment-render";
import { uuid } from "@/lib/composition/availability-discord";

type User={id?:string;username?:string;global_name?:string;avatar?:string|null;discriminator?:string;bot?:boolean};
type Member={nick?:string;avatar?:string|null;roles?:string[];user?:User};
type Event={
  type:number;application_id?:string;token?:string;guild_id?:string;
  member?:Member;
  data?:{id?:string;name?:string;custom_id?:string;component_type?:number;
    options?:Array<{name:string;value:string|number}>;
    resolved?:{users?:Record<string,User>;members?:Record<string,Member>;attachments?:Record<string,RecruitmentAttachment>}};
};
type Draft={id:string;roster_id:string;guild_id:string;channel_id:string;author_id:string;player_id:string;
  player_name:string;avatar_url:string;custom_photo:string|null;position:string;shirt_number:number|null;message:string;status:string;expires_at:string};
const privateReply=(content:string)=>Response.json({type:4,data:{content,flags:64,allowed_mentions:{parse:[]}}});
function validCallback(e:Event) {
  return validSnowflake(e.application_id) && typeof e.token==="string" && /^[a-zA-Z0-9._-]{20,250}$/.test(e.token);
}
async function editOriginal(e:Event,content:string,options?:{image?:Uint8Array;draftId?:string}) {
  if(!validCallback(e)) throw new Error("Interaction invalide.");
  const url="https://discord.com/api/v10/webhooks/"+e.application_id+"/"+e.token+"/messages/@original";
  const components=options?.draftId?[{type:1,components:[
    {type:2,style:3,label:"Publier l’annonce",custom_id:"atyom_recruit:publish:"+options.draftId},
    {type:2,style:2,label:"Annuler",custom_id:"atyom_recruit:cancel:"+options.draftId},
  ]}]:[];
  const payload={content,components,allowed_mentions:{parse:[]},
    attachments:options?.image?[{id:0,filename:"recrutement.png"}]:[]};
  let body:BodyInit,headers:Record<string,string>={};
  if(options?.image) {
    const form=new FormData();
    form.set("payload_json",JSON.stringify(payload));
    form.set("files[0]",new Blob([new Uint8Array(options.image)],{type:"image/png"}),"recrutement.png");
    body=form;
  } else {body=JSON.stringify(payload);headers={"Content-Type":"application/json"};}
  const res=await fetch(url,{method:"PATCH",body,headers,cache:"no-store",signal:AbortSignal.timeout(15000)});
  if(!res.ok) throw new Error("Impossible d’actualiser l’aperçu Discord.");
}
async function prepare(e:Event) {
  const guild=e.guild_id,author=e.member?.user;
  if(!validSnowflake(guild)||!validSnowflake(author?.id)||author?.bot) throw new Error("Interaction invalide.");
  const settings=await recruitmentSettingsForGuild(guild);
  if(!settings || settings.command_id!==e.data?.id || !recruitmentAuthorized(e.member?.roles,settings.staff_role_id))
    throw new Error("Cette commande est réservée au rôle Staff configuré.");
  const options=new Map((e.data?.options??[]).map(o=>[o.name,o.value]));
  const playerId=options.get("joueur"),position=options.get("poste"),numberValue=options.get("numero"),custom=options.get("message"),photoId=options.get("photo");
  if(!validSnowflake(playerId)||!validPosition(position)||
      (numberValue!==undefined && (typeof numberValue!=="number"||!Number.isInteger(numberValue)||numberValue<1||numberValue>99)) ||
      (custom!==undefined && (typeof custom!=="string"||custom.length>700||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(custom))) ||
      (photoId!==undefined && !validSnowflake(photoId)))
    throw new Error("Informations de recrutement invalides.");
  const user=e.data?.resolved?.users?.[playerId],member=e.data?.resolved?.members?.[playerId];
  if(!user || user.id!==playerId || !member || user.bot) throw new Error("Choisis un membre du serveur.");
  const playerName=recruitmentName(member.nick||user.global_name||user.username);
  const avatar=discordAvatarUrl(playerId,user.avatar,member.avatar,guild,user.discriminator);
  if(!playerName||!avatar) throw new Error("Profil Discord indisponible.");
  const roster=await activeRosterById(settings.roster_id);
  if(!roster) throw new Error("Équipe indisponible.");
  const number=typeof numberValue==="number"?numberValue:null;
  const message=recruitmentMessage(playerName,roster.id==="gx-nova-legacy"?"AY NOVA":roster.name,position,number,
    typeof custom==="string"?custom:undefined);
  const customPhoto=typeof photoId==="string"
    ?await downloadRecruitmentPhoto(e.data?.resolved?.attachments?.[photoId],photoId):null;
  const visual={playerName,position,number,avatarUrl:avatar,customPhoto};
  const refresh=validSnowflake(e.application_id)
    ?refreshRecruitmentCommand(settings,e.application_id).then(()=>settings.command_revision<2).catch(()=>false)
    :Promise.resolve(false);
  const image=await renderRecruitmentImage(roster,visual);
  const db=createAdminClient();
  // Les anciens aperçus privés sont purgés au fil des utilisations.
  await db.from("team_discord_recruitment_drafts").delete().lt("expires_at",new Date(Date.now()-86400000).toISOString());
  const {data:draft,error}=await db.from("team_discord_recruitment_drafts").insert({
    roster_id:roster.id,guild_id:guild,channel_id:settings.channel_id,author_id:author.id,player_id:playerId,
    player_name:playerName,avatar_url:avatar,custom_photo:customPhoto,position,shirt_number:number,message,
  }).select("id").single();
  if(error || !uuid(draft?.id)) throw new Error("Impossible de préparer l’annonce.");
  const updated=await refresh;
  await editOriginal(e,message+"\n\nAperçu privé · Publication dans <#"+settings.channel_id+">."+
    (updated?"\nLa nouvelle option photo sera disponible à la prochaine commande.":""),{image,draftId:draft.id});
}
async function updateDraft(e:Event,id:string,action:"publish"|"cancel") {
  const guild=e.guild_id,author=e.member?.user;
  if(!validSnowflake(guild)||!validSnowflake(author?.id)||author?.bot) throw new Error("Interaction invalide.");
  const settings=await recruitmentSettingsForGuild(guild);
  if(!settings || !recruitmentAuthorized(e.member?.roles,settings.staff_role_id))
    throw new Error("Cette action est réservée au rôle Staff configuré.");
  const db=createAdminClient();
  const {data,error}=await db.from("team_discord_recruitment_drafts").select("*").eq("id",id).maybeSingle();
  if(error || !data) throw new Error("Aperçu introuvable.");
  const draft=data as Draft;
  if(draft.guild_id!==guild || draft.roster_id!==settings.roster_id || draft.channel_id!==settings.channel_id ||
     draft.author_id!==author.id) throw new Error("Cet aperçu n’est pas accessible.");
  const now=new Date().toISOString();
  const claim=await db.from("team_discord_recruitment_drafts").update(action==="cancel"?{status:"cancelled",custom_photo:null}:{status:"publishing"})
    .eq("id",id).eq("status","pending").gt("expires_at",now).select("id").maybeSingle();
  if(claim.error || !claim.data) throw new Error("Cet aperçu a expiré ou a déjà été traité.");
  if(action==="cancel") { await editOriginal(e,"Annonce annulée.");return; }
  let attempted=false;
  try {
    if(!validPosition(draft.position)||!validAvatarUrl(draft.avatar_url)) throw new Error("Aperçu invalide.");
    const roster=await activeRosterById(draft.roster_id);
    if(!roster) throw new Error("Équipe indisponible.");
    const token=process.env.DISCORD_BOT_TOKEN;
    if(!token) throw new Error("Le bot Discord n’est pas configuré.");
    const image=await renderRecruitmentImage(roster,{playerName:draft.player_name,position:draft.position,
      number:draft.shirt_number,avatarUrl:draft.avatar_url,customPhoto:draft.custom_photo});
    const form=new FormData();
    form.set("payload_json",JSON.stringify({content:draft.message,allowed_mentions:{parse:[]},
      attachments:[{id:0,filename:"recrutement.png"}]}));
    form.set("files[0]",new Blob([new Uint8Array(image)],{type:"image/png"}),"recrutement.png");
    attempted=true;
    const response=await fetch("https://discord.com/api/v10/channels/"+draft.channel_id+"/messages",{
      method:"POST",headers:{Authorization:"Bot "+token},body:form,cache:"no-store",signal:AbortSignal.timeout(20000),
    });
    if(!response.ok) {
      if(response.status>=400 && response.status<500) attempted=false;
      throw new Error("Discord a refusé la publication (HTTP "+response.status+"). Vérifie les droits du bot.");
    }
    const result=await response.json() as {id?:string};
    if(!validSnowflake(result.id)) throw new Error("Discord n’a pas confirmé le message.");
    const saved=await db.from("team_discord_recruitment_drafts").update({status:"published",discord_message_id:result.id,custom_photo:null}).eq("id",id);
    if(saved.error) throw new Error("Le suivi de la publication est indisponible.");
    await editOriginal(e,"✅ Annonce publiée dans <#"+draft.channel_id+">.");
  } catch(err) {
    const message=err instanceof Error?err.message:"Publication impossible.";
    if(attempted) {
      await db.from("team_discord_recruitment_drafts").update({status:"uncertain"}).eq("id",id).eq("status","publishing");
      throw new Error(message+" Vérifie le salon avant de créer une nouvelle annonce.");
    }
    await db.from("team_discord_recruitment_drafts").update({status:"cancelled",custom_photo:null}).eq("id",id).eq("status","publishing");
    throw new Error(message);
  }
}
function runAfter(e:Event,work:()=>Promise<void>) {
  after(async()=>{
    try {await work();}
    catch(err) {
      const message=err instanceof Error?err.message:"Opération impossible.";
      try {await editOriginal(e,"⚠️ "+message);} catch {console.error("Réponse de recrutement Discord impossible.");}
    }
  });
}
export function recruitmentInteraction(event:unknown):Response|null {
  const e=event as Event;
  if(e.type===2 && e.data?.name==="recrutement") {
    if(!validCallback(e)) return privateReply("Interaction invalide.");
    runAfter(e,()=>prepare(e));
    return Response.json({type:5,data:{flags:64}});
  }
  if(e.type===3 && typeof e.data?.custom_id==="string" && e.data.custom_id.startsWith("atyom_recruit:")) {
    const match=e.data.custom_id.match(/^atyom_recruit:(publish|cancel):([0-9a-f-]{36})$/i);
    if(!match||!uuid(match[2])||e.data.component_type!==2||!validCallback(e)) return privateReply("Action invalide.");
    runAfter(e,()=>updateDraft(e,match[2],match[1].toLowerCase() as "publish"|"cancel"));
    return Response.json({type:6});
  }
  return null;
}
