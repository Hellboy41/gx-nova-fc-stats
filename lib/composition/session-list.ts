import type { Availability, Composition } from "@/lib/composition/model";
import type { DiscordResponse } from "@/lib/composition/availability-discord";

export type SessionCounts={available:number;absent:number;maybe:number};
export type SessionListItem={
  date:string;version:number;updatedAt:string;formation:string;
  compositionPublished:boolean;debriefPublished:boolean;availabilityPublished:boolean;mvpPublished:boolean;counts:SessionCounts;
};

export function summarizeAvailability(
  data:Pick<Composition,"players"|"availability">,responses:DiscordResponse[],
  links:Record<string,string>,savedAt:string,
):SessionCounts {
  const statuses=new Map<string,Availability>();
  const byDiscord=new Map<string,string>();
  for(const player of data.players??[]) {
    if(player.discordId) byDiscord.set(player.discordId,player.id);
    const status=data.availability?.[player.id];
    if(status) statuses.set("player:"+player.id,status);
  }
  for(const [discordId,playerId] of Object.entries(links)) {
    if(!byDiscord.has(discordId) && data.players?.some(p=>p.id===playerId)) byDiscord.set(discordId,playerId);
  }
  for(const response of responses) {
    const playerId=byDiscord.get(response.discordId);
    if(playerId) {
      if(Date.parse(response.updatedAt)>Date.parse(savedAt)) statuses.set("player:"+playerId,response.status);
    } else statuses.set("discord:"+response.discordId,response.status);
  }
  const counts={available:0,absent:0,maybe:0};
  for(const status of statuses.values()) if(status==="available"||status==="absent"||status==="maybe") counts[status]++;
  return counts;
}
