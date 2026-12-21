import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { activeRosterById } from "@/lib/platform/rosters";
import { readSession } from "@/lib/composition/server";
import { announcementOf } from "@/lib/composition/model";
import { availabilityButtons, botRequest, DiscordRateLimitError, parisDeadline, type DiscordResponse } from "@/lib/composition/availability-discord";
import { availabilityEmbed } from "@/lib/composition/availability-message";

export async function availabilityPayload(requestId:string,closesOverride?:string) {
  const db=createAdminClient();
  const {data:request,error}=await db.from("team_availability_requests")
    .select("id,roster_id,session_date,channel_id,message_id,closes_at,is_open,rendered_payload_hash")
    .eq("id",requestId).single();
  if(error || !request) throw new Error("Collecte introuvable.");
  const [roster,session,responses]=await Promise.all([
    activeRosterById(request.roster_id),readSession(request.roster_id,request.session_date),
    db.from("team_availability_responses").select("discord_id,display_name,status,updated_at").eq("request_id",requestId),
  ]);
  if(!roster || !session || responses.error) throw new Error("Session ou réponses indisponibles.");
  const announcement=announcementOf(session.payload);
  const closesAt=closesOverride??request.closes_at;
  const entries:DiscordResponse[]=(responses.data??[]).map(r=>({
    discordId:r.discord_id,name:r.display_name,status:r.status,updatedAt:r.updated_at,
  }));
  const legacy=roster.id==="gx-nova-legacy";
  const embed=availabilityEmbed({
    team:legacy?"AY NOVA":roster.name,competition:announcement.competition,
    meetingAt:parisDeadline(request.session_date,announcement.meetingTime),closesAt,responses:entries,
    ...(legacy?{bannerUrl:"https://gx-nova-fc-stats.vercel.app/api/discord/availability-banner?date="+request.session_date}:{}),
  });
  const components=availabilityButtons(requestId).map(row=>({...row,components:row.components.map(button=>({
    ...button,...((!request.is_open && !closesOverride)||Date.parse(closesAt)<=Date.now()?{disabled:true}:{})
  }))}));
  const payload={content:"",embeds:[embed],components,allowed_mentions:{parse:[]}};
  const hash=createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  return {channelId:request.channel_id as string,messageId:request.message_id as string|null,
    renderedHash:request.rendered_payload_hash as string|null,hash,payload};
}

const pause=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));

export async function syncAvailabilityMessage(requestId:string) {
  const db=createAdminClient();
  let lockTime="",locked=false;
  try {
    // Le même verrou protège la publication manuelle et les mises à jour des réponses.
    await pause(300);
    for(let attempt=0;attempt<35;attempt++) {
      const now=new Date();
      lockTime=new Date(now.getTime()+30000).toISOString();
      const lock=await db.from("team_availability_requests").update({publish_lock_until:lockTime})
        .eq("id",requestId).or("publish_lock_until.is.null,publish_lock_until.lt."+now.toISOString())
        .select("id").maybeSingle();
      if(lock.error) throw lock.error;
      if(lock.data) {locked=true;break;}
      await pause(350+Math.floor(Math.random()*250));
    }
    if(!locked) throw new Error("Publication déjà en cours.");
    const {channelId,messageId,payload,hash,renderedHash}=await availabilityPayload(requestId);
    if(!messageId || hash===renderedHash) return;
    for(let attempt=0;;attempt++) {
      try {
        await botRequest("/channels/"+channelId+"/messages/"+messageId,"PATCH",payload);
        break;
      } catch(error) {
        if(!(error instanceof DiscordRateLimitError) || error.retryAfterMs>3000 || attempt>=2) throw error;
        await pause(error.retryAfterMs+100);
      }
    }
    const saved=await db.from("team_availability_requests").update({rendered_payload_hash:hash})
      .eq("id",requestId).eq("publish_lock_until",lockTime);
    if(saved.error) throw saved.error;
  } finally {
    if(locked) await db.from("team_availability_requests").update({publish_lock_until:null})
      .eq("id",requestId).eq("publish_lock_until",lockTime);
  }
}
