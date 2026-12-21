import { createAdminClient } from "@/lib/supabase/admin";
import { defaultAnnouncement, validateAnnouncement, type Announcement } from "@/lib/composition/announcement";

export function builtInPublicationDefault(rosterId:string):Announcement {
  return {...defaultAnnouncement(),...(rosterId==="gx-nova-legacy"?{}:{instructionsUrl:""})};
}
export async function readPublicationDefault(rosterId:string):Promise<Announcement> {
  const {data,error}=await createAdminClient().from("team_composition_publication_defaults")
    .select("announcement").eq("roster_id",rosterId).maybeSingle();
  if(error) throw error;
  if(!data) return builtInPublicationDefault(rosterId);
  const announcement=validateAnnouncement(data.announcement);
  if(!announcement) throw new Error("Modèle de publication invalide.");
  return announcement;
}
