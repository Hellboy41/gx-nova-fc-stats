import { createAdminClient } from "@/lib/supabase/admin";
import { botRequest } from "@/lib/composition/availability-discord";
import { recruitmentCommand, validSnowflake } from "@/lib/discord/recruitment";

type DiscordRole={id:string;name:string;position:number;managed?:boolean};
type DiscordChannel={id:string;name:string;type:number;guild_id?:string;position?:number};
export type RecruitmentSettings={roster_id:string;guild_id:string;staff_role_id:string;channel_id:string;command_id:string;command_revision:number};
const COMMAND_REVISION=2;

export async function recruitmentGuild(rosterId:string) {
  const {data,error}=await createAdminClient().from("team_composition_channels")
    .select("guild_id").eq("roster_id",rosterId).eq("kind","composition").maybeSingle();
  if(error) throw new Error("Impossible de lire la configuration Discord.");
  if(!validSnowflake(data?.guild_id)) throw new Error("Configure d’abord le salon Compo pour associer le serveur Discord.");
  return data.guild_id;
}
export async function recruitmentSettings(rosterId:string):Promise<RecruitmentSettings|null> {
  const {data,error}=await createAdminClient().from("team_discord_recruitment_settings")
    .select("roster_id,guild_id,staff_role_id,channel_id,command_id,command_revision").eq("roster_id",rosterId).maybeSingle();
  if(error) throw new Error("Impossible de lire le réglage de recrutement.");
  return data as RecruitmentSettings|null;
}
export async function recruitmentGuildOptions(guild:string) {
  const [roles,channels]=await Promise.all([
    botRequest("/guilds/"+guild+"/roles","GET") as Promise<DiscordRole[]>,
    botRequest("/guilds/"+guild+"/channels","GET") as Promise<DiscordChannel[]>,
  ]);
  return {roles:roles.filter(r=>validSnowflake(r.id)&&r.id!==guild&&!r.managed).sort((a,b)=>b.position-a.position)
    .map(({id,name})=>({id,name})),
    channels:channels.filter(c=>c.type===0&&validSnowflake(c.id)).sort((a,b)=>(a.position??0)-(b.position??0))
      .map(({id,name})=>({id,name}))};
}
export async function configureRecruitment(rosterId:string,role:string,channel:string) {
  if(!validSnowflake(role)||!validSnowflake(channel)) throw new Error("Rôle ou salon invalide.");
  const guild=await recruitmentGuild(rosterId),db=createAdminClient();
  const [options,previous,other]=await Promise.all([
    recruitmentGuildOptions(guild),recruitmentSettings(rosterId),
    db.from("team_discord_recruitment_settings").select("roster_id,command_id").eq("guild_id",guild).maybeSingle(),
  ]);
  if(other.error) throw new Error("Impossible de vérifier le serveur.");
  if(other.data && other.data.roster_id!==rosterId) throw new Error("Ce serveur est déjà associé au recrutement d’une autre équipe.");
  if(!options.roles.some(r=>r.id===role)||!options.channels.some(c=>c.id===channel))
    throw new Error("Le rôle et le salon doivent appartenir au serveur configuré.");
  const app=await botRequest("/applications/@me","GET") as {id?:string};
  if(!validSnowflake(app.id)) throw new Error("Application Discord introuvable.");
  const base="/applications/"+app.id+"/guilds/"+guild+"/commands";
  const commands=await botRequest(base,"GET") as Array<{id:string;name:string;type:number}>;
  const existing=commands.find(c=>c.name==="recrutement"&&c.type===1);
  if(existing && existing.id!==other.data?.command_id && !(previous?.guild_id===guild&&existing.id===previous.command_id))
    throw new Error("Une commande /recrutement existe déjà pour ce bot. Vérifie sa configuration.");
  const command=existing
    ?await botRequest(base+"/"+existing.id,"PATCH",recruitmentCommand)
    :await botRequest(base,"POST",recruitmentCommand);
  if(!validSnowflake(command?.id)) throw new Error("Discord n’a pas confirmé la commande.");
  const {error}=await db.from("team_discord_recruitment_settings").upsert({
    roster_id:rosterId,guild_id:guild,staff_role_id:role,channel_id:channel,command_id:command.id,command_revision:COMMAND_REVISION,updated_at:new Date().toISOString(),
  },{onConflict:"roster_id"});
  if(error) throw new Error("Commande créée, mais réglage non enregistré. Réessaie depuis les réglages.");
  return {guildId:guild,commandId:command.id};
}
export async function recruitmentSettingsForGuild(guild:string):Promise<RecruitmentSettings|null> {
  const {data,error}=await createAdminClient().from("team_discord_recruitment_settings")
    .select("roster_id,guild_id,staff_role_id,channel_id,command_id,command_revision").eq("guild_id",guild).maybeSingle();
  if(error) throw new Error("Configuration indisponible.");
  return data as RecruitmentSettings|null;
}
export async function refreshRecruitmentCommand(settings:RecruitmentSettings,applicationId:string) {
  if(settings.command_revision>=COMMAND_REVISION) return;
  if(!validSnowflake(applicationId)||!validSnowflake(settings.guild_id)||!validSnowflake(settings.command_id))
    throw new Error("Commande invalide.");
  await botRequest("/applications/"+applicationId+"/guilds/"+settings.guild_id+"/commands/"+settings.command_id,
    "PATCH",{options:recruitmentCommand.options});
  const {error}=await createAdminClient().from("team_discord_recruitment_settings")
    .update({command_revision:COMMAND_REVISION,updated_at:new Date().toISOString()})
    .eq("roster_id",settings.roster_id).eq("command_id",settings.command_id);
  if(error) throw new Error("Mise à jour de la commande non enregistrée.");
}
export async function maintainRecruitmentCommands() {
  const db=createAdminClient();
  const cleanup=await db.from("team_discord_recruitment_drafts").update({custom_photo:null})
    .lt("expires_at",new Date().toISOString()).not("custom_photo","is",null);
  if(cleanup.error) throw new Error("Nettoyage des aperçus indisponible.");
  const {data,error}=await db.from("team_discord_recruitment_settings")
    .select("roster_id,guild_id,staff_role_id,channel_id,command_id,command_revision")
    .lt("command_revision",COMMAND_REVISION);
  if(error) throw new Error("Réglages de recrutement indisponibles.");
  if(!data?.length) return;
  const app=await botRequest("/applications/@me","GET") as {id?:string};
  if(!validSnowflake(app.id)) throw new Error("Application Discord introuvable.");
  for(const settings of data as RecruitmentSettings[]) {
    try {await refreshRecruitmentCommand(settings,app.id);}
    catch {console.error("Mise à jour de la commande de recrutement impossible.");}
  }
}
