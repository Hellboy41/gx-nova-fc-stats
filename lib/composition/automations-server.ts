import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { announcementOf, type Composition } from "@/lib/composition/model";
import { defaultAutomationSettings, type AutomationSettings, type PositionHistory, replacementSuggestions,
  confirmedStarters, mvpDue, parisParts, pendingRecipients, reminderDue, shiftDay } from "@/lib/composition/automations";
import { applyAvailability, botRequest, DiscordRateLimitError, parisDeadline, readAvailability, snowflake } from "@/lib/composition/availability-discord";
import { readConfirmations } from "@/lib/composition/confirmation-server";
import { readSession } from "@/lib/composition/server";
import { publishMvpPoll } from "@/lib/composition/mvp-poll";

type Kind="reminder"|"mvp";
type RunState="processing"|"sent"|"retry"|"uncertain"|"skipped";
type RunKey={roster_id:string;session_date:string;kind:Kind};
const db=()=>createAdminClient();
const at=()=>new Date().toISOString();
const nonce=(key:RunKey)=>createHash("sha256").update(JSON.stringify(key)).digest("hex").slice(0,24);
const matchKey=(key:RunKey)=>({roster_id:key.roster_id,session_date:key.session_date,kind:key.kind});

export async function readAutomationSettings(rosterId:string):Promise<AutomationSettings> {
  const {data,error}=await db().from("team_composition_automation_settings")
    .select("replacements_enabled,reminders_enabled,mvp_enabled").eq("roster_id",rosterId).maybeSingle();
  if(error) throw error;
  return data?{replacements:data.replacements_enabled,reminders:data.reminders_enabled,mvp:data.mvp_enabled}:defaultAutomationSettings();
}
export async function readAutomationRuns(rosterId:string) {
  const {data,error}=await db().from("team_composition_automation_runs")
    .select("session_date,kind,state,detail,updated_at").eq("roster_id",rosterId)
    .order("updated_at",{ascending:false}).limit(6);
  if(error) throw error;
  return data??[];
}
export async function suggestionsFor(rosterId:string,date:string) {
  const [settings,session,availability]=await Promise.all([
    readAutomationSettings(rosterId),readSession(rosterId,date),readAvailability(rosterId,date),
  ]);
  if(!settings.replacements || !session) return {enabled:settings.replacements,suggestions:{}};
  const data=applyAvailability(session.payload,availability.state.responses,availability.links,session.updated_at).data;
  const confirmations=await readConfirmations(rosterId,date,data);
  if(!Object.values(confirmations).includes("declined")) return {enabled:true,suggestions:{}};
  const history:PositionHistory={};
  const r=await db().from("team_composition_sessions").select("payload").eq("roster_id",rosterId)
    .lt("session_date",date).order("session_date",{ascending:false}).limit(60);
  if(r.error) throw r.error;
  for(const row of r.data??[]) {
    const past=row.payload as Composition;
    for(const [slot,id] of Object.entries(past.assignments??{})) (history[id]??=[]).push(slot);
  }
  return {enabled:true,suggestions:replacementSuggestions(data,confirmations,history)};
}
async function claim(key:RunKey,now:Date) {
  const admin=db(), stamp=now.toISOString();
  const inserted=await admin.from("team_composition_automation_runs")
    .insert({...matchKey(key),state:"processing",updated_at:stamp}).select("kind").maybeSingle();
  if(!inserted.error) return Boolean(inserted.data);
  if(inserted.error.code!=="23505") throw inserted.error;
  // Une exécution interrompue peut avoir déjà envoyé un message. On demande alors une vérification humaine.
  const stale=new Date(now.getTime()-3*60*1000).toISOString();
  await admin.from("team_composition_automation_runs").update({state:"uncertain",
    detail:"Envoi interrompu. Vérifie le salon avant toute publication manuelle.",updated_at:stamp})
    .match(matchKey(key)).eq("state","processing").lt("updated_at",stale);
  const retry=await admin.from("team_composition_automation_runs").update({state:"processing",updated_at:stamp,next_attempt_at:null})
    .match(matchKey(key)).eq("state","retry").lte("next_attempt_at",stamp).select("kind").maybeSingle();
  if(retry.error) throw retry.error;
  return Boolean(retry.data);
}
async function finish(key:RunKey,state:RunState,detail:string,messageId?:string,next?:Date) {
  const r=await db().from("team_composition_automation_runs").update({
    state,detail:detail.slice(0,240),message_id:messageId&&snowflake(messageId)?messageId:null,
    next_attempt_at:next?.toISOString()??null,updated_at:at(),
  }).match(matchKey(key)).eq("state","processing");
  if(r.error) throw r.error;
}
async function processRun(key:RunKey,now:Date) {
  if(!await claim(key,now)) return;
  let sending=false;
  try {
    const [session,channel,post]=await Promise.all([
      readSession(key.roster_id,key.session_date),
      db().from("team_composition_channels").select("guild_id,channel_id").eq("roster_id",key.roster_id).eq("kind","composition").maybeSingle(),
      db().from("team_composition_posts").select("message_id,channel_id,webhook_id").eq("roster_id",key.roster_id)
        .eq("session_date",key.session_date).eq("kind","composition").maybeSingle(),
    ]);
    if(channel.error||post.error) throw new Error("Configuration indisponible.");
    if(!session||!channel.data||!post.data?.message_id||post.data.webhook_id!=="bot"||
      post.data.channel_id!==channel.data.channel_id||!snowflake(channel.data.channel_id)||!snowflake(channel.data.guild_id)) {
      await finish(key,"skipped","Composition publiée avec le bot dans le salon actuel requise.");return;
    }
    const settings=await readAutomationSettings(key.roster_id);
    if(!(key.kind==="reminder"?settings.reminders:settings.mvp)) {
      await finish(key,"skipped","Automatisme désactivé.");return;
    }
    const availability=await readAvailability(key.roster_id,key.session_date);
    const data=applyAvailability(session.payload,availability.state.responses,availability.links,session.updated_at).data;
    const confirmations=await readConfirmations(key.roster_id,key.session_date,data);
    if(key.kind==="reminder") {
      const deadline=announcementOf(data).deadlineTime;
      if(!reminderDue(Date.now(),Date.parse(parisDeadline(key.session_date,deadline)))) {
        await finish(key,"skipped","La période de relance est terminée.");return;
      }
      const recipients=pendingRecipients(data,confirmations);
      if(!recipients.length) {await finish(key,"skipped","Aucun titulaire lié en attente de réponse.");return;}
      sending=true;
      const sent=await botRequest("/channels/"+channel.data.channel_id+"/messages","POST",{
        content:"⏰ "+recipients.map(id=>"<@"+id+">").join(" ")+
          " merci de confirmer votre présence sur la composition avant "+deadline.replace(":","h")+" via les boutons du message.",
        allowed_mentions:{parse:[],users:recipients,replied_user:false},
        message_reference:{message_id:post.data.message_id,fail_if_not_exists:false},
        nonce:nonce(key),enforce_nonce:true,
      });
      if(!snowflake(sent?.id)) throw new Error("Réponse Discord inconnue.");
      await finish(key,"sent","Relance envoyée à "+recipients.length+" titulaire(s).",sent.id);
    } else {
      if(!mvpDue(new Date(),key.session_date)) {await finish(key,"skipped","La période de publication est terminée.");return;}
      const confirmed=confirmedStarters(data,confirmations);
      if(Object.keys(data.assignments).length!==11) {
        await finish(key,"skipped","La composition doit comporter onze titulaires.");return;
      }
      if(confirmed.size<2) {await finish(key,"skipped","Au moins deux titulaires confirmés sont nécessaires.");return;}
      sending=true;
      const poll=await publishMvpPoll(key.roster_id,key.session_date,data,[],{confirmed,nonce:nonce(key)});
      const id=poll.messageUrl?.split("/").at(-1);
      await finish(key,"sent","Sondage MVP publié ou déjà présent.",id);
    }
  } catch(e) {
    if(e instanceof DiscordRateLimitError) {
      await finish(key,"retry","Discord demande de patienter.",undefined,new Date(Date.now()+Math.max(e.retryAfterMs,1000)));
    } else if(sending) {
      await finish(key,"uncertain","Envoi non confirmé. Vérifie le salon Discord avant toute publication manuelle.");
    } else {
      await finish(key,"retry","Préparation indisponible. Nouvelle tentative prévue.",undefined,new Date(Date.now()+5*60000));
    }
  }
}
export async function runCompositionAutomations(now=new Date()) {
  const p=parisParts(now), dates=[shiftDay(p.date,-1),p.date,shiftDay(p.date,1)];
  const stale=await db().from("team_composition_automation_runs").update({
    state:"uncertain",detail:"Exécution interrompue. Vérifie le salon avant toute publication manuelle.",
    updated_at:now.toISOString(),
  }).eq("state","processing").lt("updated_at",new Date(now.getTime()-3*60000).toISOString());
  if(stale.error) throw stale.error;
  const settings=await db().from("team_composition_automation_settings")
    .select("roster_id,reminders_enabled,mvp_enabled").or("reminders_enabled.eq.true,mvp_enabled.eq.true");
  if(settings.error) throw settings.error;
  const teams=settings.data??[];
  if(!teams.length) return {processed:0};
  const sessions=await db().from("team_composition_sessions").select("roster_id,session_date,payload")
    .in("roster_id",teams.map(t=>t.roster_id)).in("session_date",dates);
  if(sessions.error) throw sessions.error;
  const posts=await db().from("team_composition_posts").select("roster_id,session_date")
    .in("roster_id",teams.map(t=>t.roster_id)).in("session_date",dates).eq("kind","composition").not("message_id","is",null);
  if(posts.error) throw posts.error;
  const published=new Set((posts.data??[]).map(r=>r.roster_id+"|"+r.session_date));
  const jobs:RunKey[]=[];
  for(const session of sessions.data??[]) {
    if(!published.has(session.roster_id+"|"+session.session_date)) continue;
    const team=teams.find(t=>t.roster_id===session.roster_id)!;
    const data=session.payload as Composition;
    if(team.reminders_enabled) {
      try {
        const deadline=Date.parse(parisDeadline(session.session_date,announcementOf(data).deadlineTime));
        if(reminderDue(now.getTime(),deadline)) jobs.push({roster_id:team.roster_id,session_date:session.session_date,kind:"reminder"});
      } catch { /* Une heure inexistante lors du changement d’heure ne doit pas bloquer les autres sessions. */ }
    }
    if(team.mvp_enabled && mvpDue(now,session.session_date))
      jobs.push({roster_id:team.roster_id,session_date:session.session_date,kind:"mvp"});
  }
  // Limite le temps d’exécution et la pression sur Discord.
  let processed=0;
  for(let i=0;i<jobs.length && Date.now()-now.getTime()<38000;i+=2) {
    await Promise.all(jobs.slice(i,i+2).map(key=>processRun(key,new Date())));
    processed+=Math.min(2,jobs.length-i);
  }
  return {processed};
}
