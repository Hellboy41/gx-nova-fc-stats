import { createAdminClient } from "@/lib/supabase/admin";
import { activeRosterById } from "@/lib/platform/rosters";
import { syncCompositionPost } from "@/lib/composition/discord";
import { rememberDiscordName } from "@/lib/composition/presence-names";

export async function syncConfirmedComposition(token:string,member?:{id:string;name:unknown}) {
  const {data,error}=await createAdminClient().from("team_composition_posts").select("roster_id,session_date")
    .eq("confirmation_token",token).eq("kind","composition").maybeSingle();
  if(error || !data) throw new Error("Publication introuvable.");
  const roster=await activeRosterById(data.roster_id);
  if(!roster) throw new Error("Équipe introuvable.");
  if(member) {
    try { await rememberDiscordName(data.roster_id,member.id,member.name); }
    catch { console.error("Cache du pseudo Discord indisponible."); }
  }
  await syncCompositionPost(roster,data.session_date,"composition",true,true);
}
