import { compositionAccess, compositionPreview, json, readSession, sameOrigin } from "@/lib/composition/server";
import { validSessionDate, announcementOf } from "@/lib/composition/model";
import { availabilityButtons, botRequest, parisDeadline } from "@/lib/composition/availability-discord";
import { createAdminClient } from "@/lib/supabase/admin";
export const dynamic="force-dynamic";
export const maxDuration=30;
export async function POST(request:Request) {
  if(!sameOrigin(request)) return json({error:"Origine interdite."},403);
  if(compositionPreview()) return json({error:"Publication Discord désactivée en test."},403);
  const b=await request.json().catch(()=>null);
  if(!b || typeof b.rosterId!=="string" || !validSessionDate(b.date) || !Number.isSafeInteger(b.version))
    return json({error:"Session invalide."},400);
  const auth=await compositionAccess(b.rosterId,true);
  if(auth.error) return auth.error;
  if(!process.env.DISCORD_BOT_TOKEN || !/^[0-9a-f]{64}$/i.test(process.env.DISCORD_APPLICATION_PUBLIC_KEY??""))
    return json({error:"Configure le token et la clé publique de l’application Discord."},400);
  const db=createAdminClient();
  let lockedId:string|null=null, lockTime="";
  try {
    const session=await readSession(b.rosterId,b.date);
    if(!session || session.version!==b.version) return json({error:"Enregistre ou recharge la session avant publication."},409);
    const closes=parisDeadline(b.date,announcementOf(session.payload).deadlineTime);
    if(Date.parse(closes)<=Date.now()) return json({error:"La limite de confirmation est déjà passée."},400);
    const {data:channel,error:ce}=await db.from("team_availability_channels").select("guild_id,channel_id")
      .eq("roster_id",b.rosterId).maybeSingle();
    if(ce) throw ce;
    if(!channel) return json({error:"Configure d’abord le salon Disponibilités."},400);
    const inserted=await db.from("team_availability_requests").insert({
      roster_id:b.rosterId,session_date:b.date,guild_id:channel.guild_id,channel_id:channel.channel_id,closes_at:closes,
    });
    if(inserted.error && inserted.error.code!=="23505") throw inserted.error;
    const {data:row,error:re}=await db.from("team_availability_requests").select("id,channel_id,guild_id,message_id")
      .eq("roster_id",b.rosterId).eq("session_date",b.date).single();
    if(re || !row) throw re??new Error("Collecte introuvable.");
    if(row.channel_id!==channel.channel_id || row.guild_id!==channel.guild_id)
      return json({error:"Cette collecte existe dans un autre salon. Conserve son salon d’origine."},409);
    const now=new Date(); lockTime=new Date(now.getTime()+60000).toISOString();
    const lock=await db.from("team_availability_requests").update({publish_lock_until:lockTime})
      .eq("id",row.id).or("publish_lock_until.is.null,publish_lock_until.lt."+now.toISOString()).select("id").maybeSingle();
    if(lock.error) throw lock.error;
    if(!lock.data) return json({error:"Une publication est déjà en cours. Réessaie."},409);
    lockedId=row.id;
    const day=b.date.slice(8,10)+"/"+b.date.slice(5,7);
    const name=auth.roster!.id==="gx-nova-legacy"?"AY NOVA":auth.roster!.name;
    const content="**Disponibilités · "+name+" · "+day+"**\nChoisissez votre statut pour cette session. Vous pouvez le modifier avant <t:"+Math.floor(Date.parse(closes)/1000)+":F>.";
    const payload={content,components:availabilityButtons(row.id),allowed_mentions:{parse:[]}};
    let messageId=row.message_id as string|null;
    if(messageId) await botRequest("/channels/"+channel.channel_id+"/messages/"+messageId,"PATCH",payload);
    else {
      const sent=await botRequest("/channels/"+channel.channel_id+"/messages","POST",payload);
      if(!sent?.id) throw new Error("Discord n’a pas confirmé le message.");
      messageId=sent.id;
    }
    const updated=await db.from("team_availability_requests").update({message_id:messageId,closes_at:closes,is_open:true})
      .eq("id",row.id).eq("publish_lock_until",lockTime);
    if(updated.error) throw updated.error;
    return json({success:true});
  } catch(e) { return json({error:e instanceof Error?e.message:"Publication impossible."},502); }
  finally {
    if(lockedId) await db.from("team_availability_requests").update({publish_lock_until:null})
      .eq("id",lockedId).eq("publish_lock_until",lockTime);
  }
}
