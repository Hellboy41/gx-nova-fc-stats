import { compositionAccess, compositionPreview, json, sameOrigin } from "@/lib/composition/server";
import { validateLineupDefault } from "@/lib/composition/lineup-default";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic="force-dynamic";

export async function POST(request:Request) {
  if(!sameOrigin(request)) return json({error:"Origine interdite."},403);
  if(compositionPreview()) return json({error:"Le modèle partagé ne peut pas être modifié en mode test."},403);
  const b=await request.json().catch(()=>null);
  if(!b || typeof b.rosterId!=="string") return json({error:"Équipe invalide."},400);
  const auth=await compositionAccess(b.rosterId,true);
  if(auth.error) return auth.error;
  const lineup=validateLineupDefault(b.lineup);
  if(!lineup) return json({error:"Complète les 11 postes avant d’enregistrer la composition par défaut."},400);
  const {error}=await createAdminClient().from("team_composition_lineup_defaults").upsert({
    roster_id:b.rosterId,lineup,updated_by:auth.profile!.userId,updated_at:new Date().toISOString(),
  },{onConflict:"roster_id"});
  if(error) return json({error:"Impossible d’enregistrer la composition par défaut."},500);
  return json({lineup});
}

export async function DELETE(request:Request) {
  if(!sameOrigin(request)) return json({error:"Origine interdite."},403);
  if(compositionPreview()) return json({error:"Le modèle partagé ne peut pas être modifié en mode test."},403);
  const b=await request.json().catch(()=>null);
  if(!b || typeof b.rosterId!=="string") return json({error:"Équipe invalide."},400);
  const auth=await compositionAccess(b.rosterId,true);
  if(auth.error) return auth.error;
  const {error}=await createAdminClient().from("team_composition_lineup_defaults").delete().eq("roster_id",b.rosterId);
  if(error) return json({error:"Impossible de retirer la composition par défaut."},500);
  return json({lineup:null});
}
