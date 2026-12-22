import { createAdminClient } from "@/lib/supabase/admin";
import { playerContributions, storedContributions, type Contribution } from "@/lib/composition/evening-results";
import type { AtyomRoster } from "@/lib/platform/rosters";

export async function syncRosterResults(roster:AtyomRoster) {
  const url="https://proclubs.ea.com/api/fc/clubs/matches?"+new URLSearchParams({
    platform:"common-gen5",clubIds:roster.ea_club_id,matchType:"friendlyMatch",maxResultCount:"50"
  });
  const response=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(12000),headers:{
    Accept:"application/json, text/plain, */*",
    "User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/154 Safari/537.36",
    Referer:"https://www.ea.com/",Origin:"https://www.ea.com"
  }});
  if(!response.ok) throw new Error("EA ne répond pas pour ce club (HTTP "+response.status+").");
  const raw:unknown=await response.json();
  if(!Array.isArray(raw)) throw new Error("Format EA inattendu.");
  const rows=new Map<string,{roster_id:string;ea_match_id:string;played_at:string;opponent_name:string;
    goals_for:number;goals_against:number;result:string;player_stats:Contribution[]|null;imported_at:string}>();
  for(const value of raw.slice(0,50)) {
    if(!value || typeof value!=="object" || Array.isArray(value)) continue;
    const m=value as Record<string,unknown>;
    if(!m.clubs || typeof m.clubs!=="object" || Array.isArray(m.clubs)) continue;
    const clubs=m.clubs as Record<string,{goals?:number|string;goalsAgainst?:number|string;details?:{name?:string}}>;
    const team=clubs[roster.ea_club_id];
    if(!team) continue;
    const id=String(m.matchId??""),timestamp=Number(m.timestamp);
    const gf=Number(team.goals??NaN),ga=Number(team.goalsAgainst??NaN);
    if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id) || !Number.isFinite(timestamp) || timestamp<1500000000 ||
      timestamp>Date.now()/1000+120 || !Number.isInteger(gf) || !Number.isInteger(ga) || gf<0 || ga<0 || gf>99 || ga>99) continue;
    const opponent=Object.entries(clubs).find(([key])=>key!==roster.ea_club_id)?.[1]?.details?.name;
    const allPlayers=m.players && typeof m.players==="object" && !Array.isArray(m.players)?m.players as Record<string,unknown>:{};
    rows.set(id,{roster_id:roster.id,ea_match_id:id,played_at:new Date(timestamp*1000).toISOString(),
      opponent_name:(typeof opponent==="string"?opponent.trim().slice(0,120):"")||"Adversaire inconnu",
      goals_for:gf,goals_against:ga,result:gf>ga?"V":gf<ga?"D":"N",
      player_stats:playerContributions(allPlayers[roster.ea_club_id]),imported_at:new Date().toISOString()});
  }
  if(rows.size) {
    const db=createAdminClient();
    // Une réponse EA incomplète ne doit pas effacer les contributions déjà enregistrées.
    if([...rows.values()].some(r=>!r.player_stats)) {
      const {data,error}=await db.from("atyom_roster_results").select("ea_match_id,player_stats")
        .eq("roster_id",roster.id).in("ea_match_id",[...rows.keys()]);
      if(error) throw error;
      for(const saved of data??[]) {
        const row=rows.get(saved.ea_match_id);
        if(row && !row.player_stats) row.player_stats=storedContributions(saved.player_stats);
      }
    }
    const {error}=await db.from("atyom_roster_results").upsert([...rows.values()],{onConflict:"roster_id,ea_match_id"});
    if(error) throw error;
  }
  return [...rows.values()];
}
