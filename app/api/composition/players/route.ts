import { compositionAccess, compositionPreview, json, sameOrigin } from "@/lib/composition/server";
import { createAdminClient } from "@/lib/supabase/admin";
export const dynamic="force-dynamic";
export async function DELETE(request:Request) {
  if(!sameOrigin(request)) return json({error:"Origine interdite."},403);
  if(compositionPreview()) return json({error:"Cette action serveur est désactivée sur les aperçus."},403);
  const b=await request.json().catch(()=>null);
  if(!b || typeof b.rosterId!=="string" || typeof b.playerId!=="string" || !/^manual:[0-9a-f-]{36}$/.test(b.playerId))
    return json({error:"Invité invalide."},400);
  const auth=await compositionAccess(b.rosterId,true);
  if(auth.error) return auth.error;
  const {error}=await createAdminClient().from("team_composition_guests").update({is_active:false,updated_at:new Date().toISOString()})
    .eq("roster_id",b.rosterId).eq("player_key",b.playerId);
  if(error) return json({error:"Impossible de retirer cet invité de la liste."},500);
  const {error:linkError}=await createAdminClient().from("team_discord_player_links").delete()
    .eq("roster_id",b.rosterId).eq("player_key",b.playerId);
  if(linkError) return json({error:"Invité retiré, mais son association Discord reste à vérifier."},500);
  return json({success:true});
}
