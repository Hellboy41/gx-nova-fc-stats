import { compositionAccess, compositionPreview, json, sameOrigin } from "@/lib/composition/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { summarizeAvailability, type SessionListItem } from "@/lib/composition/session-list";
import { validSessionDate, type Composition } from "@/lib/composition/model";
import type { DiscordResponse } from "@/lib/composition/availability-discord";

export const dynamic="force-dynamic";
export const maxDuration=60;
export async function GET(request:Request) {
  const rosterId=new URL(request.url).searchParams.get("rosterId");
  if(!rosterId) return json({error:"Équipe requise."},400);
  const auth=await compositionAccess(rosterId);
  if(auth.error) return auth.error;
  if(compositionPreview()) return json({sessions:[]});
  try {
    const db=createAdminClient();
    const sessions:{session_date:string;version:number;updated_at:string;payload:Composition}[]=[];
    for(let offset=0;;offset+=100) {
      const r=await db.from("team_composition_sessions").select("session_date,version,updated_at,payload")
        .eq("roster_id",rosterId).order("session_date",{ascending:false}).range(offset,offset+99);
      if(r.error) throw r.error;
      sessions.push(...(r.data??[]));
      if((r.data?.length??0)<100) break;
    }
    async function readAll<T>(page:(start:number,end:number)=>PromiseLike<{data:T[]|null;error:unknown}>) {
      const rows:T[]=[];
      for(let offset=0;;offset+=500) {
        const r=await page(offset,offset+499);
        if(r.error) throw r.error;
        rows.push(...(r.data??[]));
        if((r.data?.length??0)<500) return rows;
      }
    }
    const [posts,requests,links,polls]=await Promise.all([
      readAll((a,b)=>db.from("team_composition_posts").select("session_date,kind,message_id")
        .eq("roster_id",rosterId).order("session_date").order("kind").range(a,b)),
      readAll((a,b)=>db.from("team_availability_requests").select("id,session_date,message_id")
        .eq("roster_id",rosterId).order("session_date").range(a,b)),
      readAll((a,b)=>db.from("team_discord_player_links").select("discord_id,player_key")
        .eq("roster_id",rosterId).order("discord_id").range(a,b)),
      readAll((a,b)=>db.from("team_composition_mvp_polls").select("session_date,message_id")
        .eq("roster_id",rosterId).order("session_date").range(a,b)),
    ]);
    const linkMap=Object.fromEntries(links.map(l=>[l.discord_id,l.player_key])) as Record<string,string>;
    const requestByDate=new Map(requests.map(r=>[r.session_date,r]));
    const responses=new Map<string,DiscordResponse[]>();
    const ids=requests.map(r=>r.id as string);
    for(let i=0;i<ids.length;i+=100) {
      for(let offset=0;;offset+=500) {
        const r=await db.from("team_availability_responses").select("request_id,discord_id,display_name,status,updated_at")
          .in("request_id",ids.slice(i,i+100)).order("request_id").order("discord_id").range(offset,offset+499);
        if(r.error) throw r.error;
        for(const row of r.data??[]) {
          const list=responses.get(row.request_id)??[];
          list.push({discordId:row.discord_id,name:row.display_name,status:row.status,updatedAt:row.updated_at});
          responses.set(row.request_id,list);
        }
        if((r.data?.length??0)<500) break;
      }
    }
    const items:SessionListItem[]=sessions.map(s=>{
      const req=requestByDate.get(s.session_date);
      const published=(kind:string)=>posts.some(p=>p.session_date===s.session_date&&p.kind===kind&&p.message_id);
      return {date:s.session_date,version:s.version,updatedAt:s.updated_at,formation:s.payload.formation,
        compositionPublished:published("composition"),debriefPublished:published("debrief"),
        availabilityPublished:Boolean(req?.message_id),mvpPublished:polls.some(p=>p.session_date===s.session_date&&Boolean(p.message_id)),
        counts:summarizeAvailability(s.payload,responses.get(req?.id??"")??[],linkMap,s.updated_at)};
    });
    return json({sessions:items});
  } catch { return json({error:"Impossible de charger la liste des sessions."},500); }
}

export async function DELETE(request:Request) {
  if(!sameOrigin(request)) return json({error:"Origine interdite."},403);
  if(compositionPreview()) return json({error:"Suppression désactivée sur les aperçus."},403);
  const b=await request.json().catch(()=>null);
  if(!b || typeof b.rosterId!=="string" || !validSessionDate(b.date) ||
    !Number.isSafeInteger(b.version) || b.version<1)
    return json({error:"Session invalide."},400);
  const auth=await compositionAccess(b.rosterId,true);
  if(auth.error) return auth.error;
  try {
    const {data,error}=await createAdminClient().rpc("delete_composition_session",{
      p_roster:b.rosterId,p_date:b.date,p_version:b.version,
    });
    if(error) throw error;
    if(data==="missing") return json({error:"Cette session a déjà été supprimée."},404);
    if(data==="changed") return json({error:"Cette session a été modifiée. Actualise la liste avant de la supprimer."},409);
    if(data==="busy") return json({error:"Une publication est en cours. Réessaie dans un instant."},409);
    if(data!=="deleted") throw new Error("Suppression impossible.");
    return json({success:true});
  } catch { return json({error:"Impossible de supprimer la session."},500); }
}
