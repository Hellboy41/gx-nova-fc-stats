import { verifyDiscordSignature, snowflake, uuid } from "@/lib/composition/availability-discord";
import { createAdminClient } from "@/lib/supabase/admin";
import { after } from "next/server";
import { syncConfirmedComposition } from "@/lib/composition/confirmation-sync";
import { syncMvpPoll } from "@/lib/composition/mvp-poll";
import { syncAvailabilityMessage } from "@/lib/composition/availability-publication";
import { recruitmentInteraction } from "@/lib/discord/recruitment-interactions";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=60;
const reply=(content:string)=>Response.json({type:4,data:{content,flags:64,allowed_mentions:{parse:[]}}});
export async function POST(request:Request) {
  const size=Number(request.headers.get("content-length")||0);
  if(size>65536) return new Response(null,{status:413});
  const body=await request.text();
  if(Buffer.byteLength(body)>65536) return new Response(null,{status:413});
  if(!verifyDiscordSignature(body,request.headers.get("x-signature-ed25519"),
      request.headers.get("x-signature-timestamp"),process.env.DISCORD_APPLICATION_PUBLIC_KEY))
    return new Response(null,{status:401});
  let event;
  try { event=JSON.parse(body); } catch { return new Response(null,{status:400}); }
  if(event.type===1) return Response.json({type:1});
  if(process.env.VERCEL_ENV==="preview") return reply("Les interactions sont désactivées en test.");
  const recruitment=recruitmentInteraction(event);
  if(recruitment) return recruitment;
  if(event.type!==3) return reply("Interaction inconnue.");
  const user=event.member?.user;
  if(event.data?.component_type===2 && typeof event.data?.custom_id==="string" &&
    event.data.custom_id.startsWith("atyom_presence:")) {
    const match=event.data.custom_id.match(/^atyom_presence:([0-9a-f-]{36}):(confirmed|declined)$/i);
    if(!match || !uuid(match[1]) || !snowflake(event.guild_id) || !snowflake(event.channel_id) ||
      !snowflake(event.message?.id) || !snowflake(user?.id) || user.bot) return reply("Réponse invalide.");
    try {
      const {data,error}=await createAdminClient().rpc("record_composition_confirmation",{
        p_token:match[1],p_guild:event.guild_id,p_channel:event.channel_id,p_message:event.message.id,
        p_user:user.id,p_status:match[2],
      }).abortSignal(AbortSignal.timeout(1800));
      if(error) return reply("Impossible d’enregistrer ta réponse. Réessaie.");
      if(data==="unlinked") return reply("Ton compte Discord doit d’abord être associé à ton joueur par le staff dans la composition.");
      if(data==="unselected") return reply("Tu ne figures pas dans cette composition.");
      if(data!=="recorded") return reply("La confirmation de cette session est close ou indisponible.");
      const token=match[1];
      const member={id:user.id,name:event.member?.nick||user.global_name||user.username};
      after(async()=>{try {await syncConfirmedComposition(token,member);} catch {console.error("Actualisation Discord de la composition impossible.");}});
      return reply(match[2]==="confirmed"?"Ta présence est confirmée.":"Ton absence est enregistrée.");
    } catch {return reply("Impossible d’enregistrer ta réponse. Réessaie.");}
  }
  if(event.data?.component_type===3) {
    const match=typeof event.data.custom_id==="string"?event.data.custom_id.match(/^atyom_mvp:([0-9a-f-]{36})$/i):null;
    const values=event.data.values;
    if(!match || !uuid(match[1]) || !Array.isArray(values) || values.length!==1 ||
      typeof values[0]!=="string" || !/^(?:[0-9]|1[0-9]|2[0-2])$/.test(values[0]) ||
      !snowflake(event.guild_id) || !snowflake(event.channel_id) || !snowflake(event.message?.id) ||
      !snowflake(user?.id) || user.bot) return reply("Ce vote ne peut pas être enregistré.");
    try {
      const {data,error}=await createAdminClient().rpc("record_composition_mvp_vote",{
        p_poll:match[1],p_guild:event.guild_id,p_channel:event.channel_id,p_message:event.message.id,
        p_user:user.id,p_choice:Number(values[0]),
      }).abortSignal(AbortSignal.timeout(1800));
      if(error) return reply("Impossible d’enregistrer ton vote. Réessaie.");
      if(!data) return reply("Ce sondage est clos ou indisponible.");
      const pollId=match[1];
      after(async()=>{try {await syncMvpPoll(pollId);} catch {console.error("Actualisation Discord du sondage MVP impossible.");}});
      return reply("Ton vote MVP est enregistré. Tu peux le modifier avant la clôture.");
    } catch {return reply("Impossible d’enregistrer ton vote. Réessaie.");}
  }
  if(event.data?.component_type!==2) return reply("Interaction inconnue.");
  const match=typeof event.data?.custom_id==="string"
    ? event.data.custom_id.match(/^atyom_avail:([0-9a-f-]{36}):(available|maybe|absent)$/i):null;
  if(!match || !uuid(match[1]) || !snowflake(event.guild_id) || !snowflake(event.channel_id) ||
     !snowflake(event.message?.id) || !snowflake(user?.id) || user.bot)
    return reply("Cette interaction ne peut pas être enregistrée.");
  const rawName=event.member?.nick || user.global_name || user.username || "";
  const name=typeof rawName==="string"?rawName.trim().replace(/[\u0000-\u001f\u007f]/g,"").slice(0,40):"";
  try {
    const {data,error}=await createAdminClient().rpc("record_team_availability",{
      p_request:match[1],p_guild:event.guild_id,p_channel:event.channel_id,p_message:event.message.id,
      p_user:user.id,p_name:name.length>=2?name:"Joueur "+user.id.slice(-4),p_status:match[2],
    }).abortSignal(AbortSignal.timeout(1800));
    if(error) return reply("Impossible d’enregistrer ta réponse pour le moment. Réessaie.");
    if(!data) return reply("Cette collecte est close ou indisponible.");
    const requestId=match[1];
    after(async()=>{
      try { await syncAvailabilityMessage(requestId); }
      catch { console.error("Actualisation Discord des disponibilités impossible."); }
    });
    const label=match[2]==="available"?"disponible":match[2]==="maybe"?"incertain":"absent";
    return reply("Ta disponibilité est enregistrée · "+label+". Tu peux la modifier avant la clôture.");
  } catch { return reply("Impossible d’enregistrer ta réponse pour le moment. Réessaie."); }
}
