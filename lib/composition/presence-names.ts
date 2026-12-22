import { createAdminClient } from "@/lib/supabase/admin";
import { discordDisplayName } from "@/lib/composition/presence-presentation";
import type { Composition } from "@/lib/composition/model";

const CACHE_MS=24*60*60*1000;
const snowflake=(id:string)=>/^\d{15,24}$/.test(id);

export async function rememberDiscordName(rosterId:string,discordId:string,raw:unknown) {
  const name=discordDisplayName(raw);
  if(!name || !snowflake(discordId)) return;
  const {error}=await createAdminClient().from("team_discord_player_links")
    .update({discord_display_name:name,discord_name_updated_at:new Date().toISOString()})
    .eq("roster_id",rosterId).eq("discord_id",discordId);
  if(error) throw error;
}

/** Les pseudos sont mis en cache et une panne Discord laisse la publication utilisable. */
export async function readPresenceNames(rosterId:string,guildId:string,data:Composition) {
  const db=createAdminClient();
  const {data:links,error}=await db.from("team_discord_player_links")
    .select("discord_id,player_key,discord_display_name,discord_name_updated_at").eq("roster_id",rosterId);
  if(error) throw error;
  const selected=new Set([...Object.values(data.assignments),...data.bench]);
  const names:Record<string,string>={};
  const pending:{playerId:string;discordId:string;linked:boolean}[]=[];
  for(const player of data.players) {
    if(!selected.has(player.id)) continue;
    const link=(links??[]).find(l=>l.player_key===player.id && (!player.discordId||l.discord_id===player.discordId));
    const discordId=player.discordId||link?.discord_id;
    if(!discordId || !snowflake(discordId)) continue;
    const cached=discordDisplayName(link?.discord_display_name);
    if(cached) names[player.id]=cached;
    const updated=Date.parse(link?.discord_name_updated_at??"");
    if(!cached || !Number.isFinite(updated) || Date.now()-updated>CACHE_MS)
      pending.push({playerId:player.id,discordId,linked:Boolean(link)});
  }
  const token=process.env.DISCORD_BOT_TOKEN;
  if(!token || !snowflake(guildId)) return names;
  const deadline=Date.now()+6000;
  let cursor=0,stopped=false;
  async function worker() {
    while(!stopped && Date.now()<deadline) {
      const item=pending[cursor++];
      if(!item) return;
      try {
        const response=await fetch("https://discord.com/api/v10/guilds/"+guildId+"/members/"+item.discordId,{
          headers:{Authorization:"Bot "+token},cache:"no-store",signal:AbortSignal.timeout(Math.max(1,Math.min(2500,deadline-Date.now()))),
        });
        if(response.status===429 || response.status===403 || response.status===401) {stopped=true;return;}
        if(!response.ok) continue;
        const member=await response.json() as {nick?:string;user?:{id?:string;global_name?:string;username?:string}};
        if(member.user?.id!==item.discordId) continue;
        const name=discordDisplayName(member.nick||member.user.global_name||member.user.username);
        if(!name) continue;
        names[item.playerId]=name;
        if(item.linked) {
          const result=await db.from("team_discord_player_links")
            .update({discord_display_name:name,discord_name_updated_at:new Date().toISOString()})
            .eq("roster_id",rosterId).eq("discord_id",item.discordId).eq("player_key",item.playerId);
          if(result.error) console.error("Cache du pseudo Discord indisponible.");
        }
      } catch { /* Le nom enregistré dans la composition reste disponible. */ }
    }
  }
  await Promise.all([worker(),worker()]);
  return names;
}
