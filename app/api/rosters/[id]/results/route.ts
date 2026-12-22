import { syncRosterResults } from "@/lib/ea/sync-roster-results";
import { after, NextResponse } from "next/server";
import { refreshDiscordPublications } from "@/lib/discord/publish";
import { parisDay } from "@/lib/discord/week";
import { requireActiveStaff } from "@/lib/auth/require-staff";
import { createAdminClient } from "@/lib/supabase/admin";
import { activeRosterById,rosterWithLogo } from "@/lib/platform/rosters";
export const dynamic="force-dynamic";
const NO_CACHE={"Cache-Control":"private, no-store"};
type RouteContext={params:Promise<{id:string}>};
async function authorize(ctx:RouteContext,write=false){
 const {id}=await ctx.params;
 if(!/^(gx-nova-legacy|roster-[a-f0-9]{32})$/.test(id))return {error:NextResponse.json({error:"Roster introuvable."},{status:404,headers:NO_CACHE}),roster:null};
 const auth=await requireActiveStaff({rosterId:id,write});
 if(auth.error)return {error:auth.error,roster:null};
 const roster=await activeRosterById(id);
 if(!roster)return {error:NextResponse.json({error:"Roster inactif ou introuvable."},{status:404,headers:NO_CACHE}),roster:null};
 return {error:null,roster};
}
export async function GET(_request:Request,ctx:RouteContext){
 try{
  const access=await authorize(ctx);
  if(access.error)return access.error;
  const r=access.roster!,admin=createAdminClient();
  const matchSource=r.workspace_mode==="legacy"?"matches":"atyom_roster_results";
  const q=admin.from(matchSource).select("ea_match_id,played_at,opponent_name,goals_for,goals_against,result")
    .eq(r.workspace_mode==="legacy"?"club_id":"roster_id",r.workspace_mode==="legacy"?r.ea_club_id:r.id)
    .order("played_at",{ascending:false}).limit(50);
  const {data,error}=await q;
  if(error)throw error;
  const {count:stored}=await admin.from(matchSource).select("ea_match_id",{head:true,count:"exact"})
    .eq(r.workspace_mode==="legacy"?"club_id":"roster_id",r.workspace_mode==="legacy"?r.ea_club_id:r.id);
  const {data:manual,error:manualError}=await admin.from("atyom_manual_results")
    .select("event_id,event_date,event_time,opponent_name,goals_for,goals_against,result,kind")
    .eq("roster_id",r.id).order("event_date",{ascending:false}).limit(200);
  if(manualError)throw manualError;
  const matches=(data??[]).map(m=>({matchId:m.ea_match_id,playedAt:m.played_at,opponent:m.opponent_name,
   goalsFor:m.goals_for,goalsAgainst:m.goals_against,result:m.result}));
  const otherResults=(manual??[]).map(m=>({
   matchId:"manual:"+m.event_id,
   playedAt:m.event_date+"T"+String(m.event_time??"21:00").slice(0,5)+":00",
   opponent:m.opponent_name,goalsFor:m.goals_for,goalsAgainst:m.goals_against,
   result:m.result,kind:m.kind,
  }));
  const combined=[...matches.map(m=>({...m,kind:"ea"})),...otherResults]
   .sort((a,b)=>(b.playedAt??"").localeCompare(a.playedAt??"")).slice(0,50);
  const record=combined.reduce((out,m)=>{out.played++;if(m.result==="V")out.wins++;if(m.result==="N")out.draws++;if(m.result==="D")out.losses++;return out;},
   {played:0,wins:0,draws:0,losses:0});
  return NextResponse.json({roster:await rosterWithLogo(r),matches:combined,storedCount:(stored??0)+otherResults.length,shownCount:combined.length,form:combined.slice(0,5).map(m=>m.result),totals:record,
   note:r.workspace_mode==="legacy"?"Historique GX NØVA (base historique).":"Historique indépendant : derniers matchs EA synchronisés, sans correction tactique des matchs."},{headers:NO_CACHE});
 }catch(e){console.error("Roster results:",e);return NextResponse.json({error:"Résultats indisponibles."},{status:500,headers:NO_CACHE});}
}
export async function POST(request:Request,ctx:RouteContext){
 const origin=request.headers.get("origin");
 if(origin&&origin!==new URL(request.url).origin)return NextResponse.json({error:"Origine interdite."},{status:403,headers:NO_CACHE});
 let access:Awaited<ReturnType<typeof authorize>>;
 try{access=await authorize(ctx,true);}catch{return NextResponse.json({error:"Roster indisponible."},{status:500,headers:NO_CACHE});}
 if(access.error)return access.error;
 const roster=access.roster!;
 if(roster.workspace_mode==="legacy")
  return NextResponse.json({error:"Utilise la synchronisation historique de GX NØVA."},{status:400,headers:NO_CACHE});
 try{
  const rows=await syncRosterResults(roster);
  if(rows.length)after(() => refreshDiscordPublications(roster.id,rows.map(m=>parisDay(new Date(m.played_at))),["results"]));
  return NextResponse.json({success:true,imported:rows.length,roster:roster.name},{headers:NO_CACHE});
 }catch(e){console.error("EA roster sync:",e);return NextResponse.json({error:"Synchronisation EA impossible. Vérifie l'identifiant ou réessaie ultérieurement."},{status:502,headers:NO_CACHE});}
}
