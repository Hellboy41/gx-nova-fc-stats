import { createAdminClient } from "@/lib/supabase/admin";
import { parisDeadline } from "@/lib/composition/availability-discord";
import { shiftDay } from "@/lib/composition/automations";
import { programmePeriodWeeks } from "@/lib/programme-period";
import { playerContributions, storedContributions, type Contribution, type EveningMatch, type EveningResults } from "@/lib/composition/evening-results";
import type { AtyomRoster } from "@/lib/platform/rosters";

export function eveningWindow(date:string) {
  return {start:parisDeadline(date,"10:00"),end:parisDeadline(shiftDay(date,1),"10:00")};
}
export async function readEveningResults(roster:AtyomRoster,date:string):Promise<EveningResults> {
  const db=createAdminClient(),{start,end}=eveningWindow(date);
  const query=db.from(roster.workspace_mode==="legacy"?"matches":"atyom_roster_results")
    .select(roster.workspace_mode==="legacy"
      ?"id,ea_match_id,played_at,opponent_name,goals_for,goals_against,result,raw_data"
      :"ea_match_id,played_at,opponent_name,goals_for,goals_against,result,player_stats")
    .eq(roster.workspace_mode==="legacy"?"club_id":"roster_id",roster.workspace_mode==="legacy"?roster.ea_club_id:roster.id)
    .gte("played_at",start).lt("played_at",end).order("played_at",{ascending:true});
  const [results,manual]=await Promise.all([query,db.from("atyom_manual_results")
    .select("event_id,event_date,event_time,opponent_name,goals_for,goals_against,result")
    .eq("roster_id",roster.id).gte("event_date",date).lte("event_date",shiftDay(date,1))]);
  if(results.error) throw results.error;
  if(manual.error) throw manual.error;
  // Les deux sources historiques ont des colonnes différentes.
  const rows=(results.data??[]) as unknown as Array<{id?:number;ea_match_id:string;played_at:string;opponent_name:string;
    goals_for:number;goals_against:number;result:"V"|"N"|"D";raw_data?:{players?:Record<string,unknown>};player_stats?:unknown}>;
  const playersByMatch=new Map<number,Contribution[]>();
  if(roster.workspace_mode==="legacy" && rows.length) {
    const {data,error}=await db.from("match_players").select("match_id,player_name,goals,assists,raw_data")
      .in("match_id",rows.flatMap(m=>m.id===undefined?[]:[m.id]));
    if(error) throw error;
    for(const p of data??[]) {
      const raw=p.raw_data && typeof p.raw_data==="object" && !Array.isArray(p.raw_data)?p.raw_data as Record<string,unknown>:null;
      const parsed=playerContributions([{...(raw??{goals:p.goals,assists:p.assists}),playername:p.player_name}]);
      if(parsed) playersByMatch.set(p.match_id,[...(playersByMatch.get(p.match_id)??[]),...parsed]);
    }
  }
  const matches:EveningMatch[]=rows.map(m=>({
    id:m.ea_match_id,playedAt:m.played_at,opponent:m.opponent_name,goalsFor:m.goals_for,
    goalsAgainst:m.goals_against,result:m.result,manual:false,
    players:roster.workspace_mode==="legacy"
      ?playersByMatch.get(m.id??0)??playerContributions(m.raw_data?.players?.[roster.ea_club_id])
      :storedContributions(m.player_stats),
  }));
  const linkedEvents=new Set<string>();
  if(roster.workspace_mode==="legacy" && manual.data?.length) {
    const weeks=await db.from("weekly_programs").select("schedule").eq("club_id",roster.ea_club_id)
      .in("week_start",programmePeriodWeeks(date));
    if(weeks.error) throw weeks.error;
    for(const week of weeks.data??[]) {
      if(!week.schedule || typeof week.schedule!=="object" || Array.isArray(week.schedule)) continue;
      for(const events of Object.values(week.schedule as Record<string,unknown>)) {
        if(!Array.isArray(events)) continue;
        for(const event of events) {
          if(!event || typeof event!=="object" || Array.isArray(event)) continue;
          const e=event as Record<string,unknown>;
          if(typeof e.id==="string" && (e.linkedMatchId || e.linkedEaMatchId || e.status==="played")) linkedEvents.add(e.id);
        }
      }
    }
  }
  for(const m of manual.data??[]) {
    if(linkedEvents.has(m.event_id)) continue;
    const time=String(m.event_time??"21:00").slice(0,5);
    if((m.event_date===date && time<"10:00") || (m.event_date!==date && time>="10:00")) continue;
    matches.push({id:"manual:"+m.event_id,playedAt:parisDeadline(m.event_date,time),opponent:m.opponent_name,
      goalsFor:m.goals_for,goalsAgainst:m.goals_against,result:m.result,manual:true,timeKnown:Boolean(m.event_time),players:null});
  }
  matches.sort((a,b)=>a.playedAt.localeCompare(b.playedAt)||a.id.localeCompare(b.id));
  return {date,matches};
}
