import { createAdminClient } from "@/lib/supabase/admin";
import { compositionAccess, compositionPreview, compositionRosters, json, readPosts, readSession, sameOrigin, sourceComposition } from "@/lib/composition/server";
import { validSessionDate, validateComposition } from "@/lib/composition/model";
import { syncCompositionPost, channelSettings } from "@/lib/composition/discord";
import { readConfirmations } from "@/lib/composition/confirmation-server";
import { builtInPublicationDefault, readPublicationDefault } from "@/lib/composition/announcement-server";
import { readLineupDefault } from "@/lib/composition/lineup-default-server";
import { applyLineupDefault } from "@/lib/composition/lineup-default";
import { applyAvailability, readAvailability, saveDiscordLinks } from "@/lib/composition/availability-discord";
import { compositionPublicationChanged } from "@/lib/composition/publication-changes";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request:Request) {
  try {
    const params=new URL(request.url).searchParams;
    const rosterId=params.get("rosterId");
    if(!rosterId) {
      const result=await compositionRosters();
      return result.error ?? json(result);
    }
    const date=params.get("date");
    if(!validSessionDate(date)) return json({error:"Date de session invalide."},400);
    const auth=await compositionAccess(rosterId);
    if(auth.error) return auth.error;
    if(compositionPreview()) {
      const [source,lineupDefault]=await Promise.all([sourceComposition(auth.roster!,date,true),readLineupDefault(rosterId)]);
      const applied=lineupDefault && params.get("source")!=="1"?applyLineupDefault(source,lineupDefault):null;
      return json({data:applied?.data??source,lineupDefault,lineupDefaultApplied:Boolean(applied&&!applied.error),
        lineupDefaultWarning:applied?.error??null,publicationDefault:builtInPublicationDefault(rosterId),version:0,posts:[],channels:[],botConfigured:false,
        canWrite:auth.profile!.role!=="viewer",canConfigure:false,
        previewMode:true,previewOwner:auth.profile!.userId});
    }
    const [session,posts,settings,discord,publicationDefault,lineupDefault]=await Promise.all([
      readSession(rosterId,date),readPosts(rosterId,date),channelSettings(rosterId),readAvailability(rosterId,date),
      readPublicationDefault(rosterId),readLineupDefault(rosterId),
    ]);
    const source=params.get("source")==="1";
    const original=source || !session ? await sourceComposition(auth.roster!,date) : session.payload;
    const base=source || !session ? {...original,announcement:publicationDefault} : original;
    const availability=applyAvailability(base,discord.state.responses,discord.links,source?null:session?.updated_at);
    const applied=!session&&!source&&lineupDefault?applyLineupDefault(availability.data,lineupDefault):null;
    const data=applied?.data??availability.data;
    const confirmations=session?await readConfirmations(rosterId,date,data):{};
    return json({data,publicationDefault,lineupDefault,lineupDefaultApplied:Boolean(applied&&!applied.error),
      lineupDefaultWarning:applied?.error??null,confirmations,needsSave:availability.changed,discordAvailability:discord.state,version:session?.version??0,updatedAt:session?.updated_at??null,posts,
      channels:settings.channels,botConfigured:settings.botConfigured,canWrite:auth.profile!.role!=="viewer",
      canConfigure:auth.profile!.role==="admin" && auth.profile!.accessScope==="structure"});
  } catch(e) {
    console.error("Chargement composition",e instanceof Error?e.message:(e && typeof e==="object" && "code" in e?String(e.code):"Erreur"));
    return json({error:"Impossible de charger la session de composition."},500);
  }
}

export async function PUT(request:Request) {
  if(!sameOrigin(request)) return json({error:"Origine interdite."},403);
  if(compositionPreview()) return json({error:"L’enregistrement serveur est désactivé sur les aperçus."},403);
  try {
    const b=await request.json().catch(()=>null);
    if(!b || typeof b.rosterId!=="string" || !validSessionDate(b.date) ||
      !Number.isSafeInteger(b.version) || b.version<0) return json({error:"Session invalide."},400);
    const auth=await compositionAccess(b.rosterId,true);
    if(auth.error) return auth.error;
    const data=validateComposition(b.data);
    if(!data) return json({error:"Composition invalide. Vérifie les joueurs, postes et notes."},400);
    const previous=b.version>0?await readSession(b.rosterId,b.date):null;
    if(b.version>0 && (!previous || previous.version!==b.version))
      return json({error:"Cette session a été modifiée ailleurs. Recharge-la."},409);
    const compositionChanged=previous?compositionPublicationChanged(previous.payload,data):false;
    const admin=createAdminClient(), version=b.version+1, now=new Date().toISOString();
    if(b.version===0) {
      const {error}=await admin.from("team_composition_sessions").insert({
        roster_id:b.rosterId,session_date:b.date,payload:data,version,updated_by:auth.profile!.userId,updated_at:now,
      });
      if(error) {
        if(error.code==="23505") return json({error:"Cette session a été modifiée ailleurs. Recharge-la."},409);
        throw error;
      }
    } else {
      const {data:updated,error}=await admin.from("team_composition_sessions").update({
        payload:data,version,updated_by:auth.profile!.userId,updated_at:now,
      }).eq("roster_id",b.rosterId).eq("session_date",b.date).eq("version",b.version).select("version").maybeSingle();
      if(error) throw error;
      if(!updated) return json({error:"Cette session a été modifiée ailleurs. Recharge-la."},409);
    }
    const warnings:string[]=[];
    try { await saveDiscordLinks(b.rosterId,data); }
    catch(e) { warnings.push(e instanceof Error?e.message:"Association Discord indisponible."); }
    const guests=data.players.filter(p=>/^manual:[0-9a-f-]{36}$/.test(p.id));
    if(guests.length) {
      const {error}=await admin.from("team_composition_guests").upsert(guests.map(p=>({
        roster_id:b.rosterId,player_key:p.id,display_name:p.name,shirt_number:p.number,
        discord_id:p.discordId??null,updated_at:now,
      })),{onConflict:"roster_id,player_key"});
      if(error) warnings.push("Les invités n’ont pas pu être ajoutés à l’effectif réutilisable.");
    }
    try {
      const posts=await readPosts(b.rosterId,b.date);
      const post=posts.find(p=>p.kind==="composition" && p.message_id);
      if(post && compositionChanged) {
        try {
          const result=await syncCompositionPost(auth.roster!,b.date,"composition",true);
          if("missing" in result && result.missing) warnings.push("Le message Compo a été supprimé de Discord. Aucune republication automatique.");
        } catch(e) { warnings.push("Compo · "+(e instanceof Error?e.message:"Synchronisation impossible.")); }
      } else if(post && previous) {
        // Le débrief seul laisse la compo inchangée. Conserver l’état de synchronisation si elle était à jour.
        const advanced=await admin.from("team_composition_posts").update({synced_version:version})
          .eq("roster_id",b.rosterId).eq("session_date",b.date).eq("kind","composition")
          .eq("synced_version",b.version).is("last_error",null).is("sync_lock_until",null).not("message_id","is",null);
        if(advanced.error) warnings.push("État de synchronisation Compo indisponible.");
      }
    } catch { warnings.push("État Discord indisponible. Vérifie la publication."); }
    const posts=await readPosts(b.rosterId,b.date).catch(()=>[]);
    return json({success:true,version,updatedAt:now,posts,warnings});
  } catch(e) {
    console.error("Enregistrement composition",e instanceof Error?e.message:"Erreur");
    return json({error:"Enregistrement impossible."},500);
  }
}
