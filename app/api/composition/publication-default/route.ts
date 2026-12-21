import { compositionAccess, compositionPreview, json, sameOrigin } from "@/lib/composition/server";
import { validateAnnouncement } from "@/lib/composition/announcement";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic="force-dynamic";
export async function POST(request:Request) {
  if(!sameOrigin(request)) return json({error:"Origine interdite."},403);
  if(compositionPreview()) return json({error:"Le modèle partagé ne peut pas être modifié en mode test."},403);
  const b=await request.json().catch(()=>null);
  if(!b || typeof b.rosterId!=="string") return json({error:"Équipe invalide."},400);
  const auth=await compositionAccess(b.rosterId,true);
  if(auth.error) return auth.error;
  const announcement=validateAnnouncement(b.announcement);
  if(!announcement) return json({error:"Texte ou paramètres invalides. Vérifie les heures, le lien et la limite de 2 000 caractères après remplacement des variables."},400);
  const {error}=await createAdminClient().from("team_composition_publication_defaults").upsert({
    roster_id:b.rosterId,announcement,updated_by:auth.profile!.userId,updated_at:new Date().toISOString(),
  },{onConflict:"roster_id"});
  if(error) return json({error:"Impossible d’enregistrer le modèle de l’équipe."},500);
  return json({announcement});
}
