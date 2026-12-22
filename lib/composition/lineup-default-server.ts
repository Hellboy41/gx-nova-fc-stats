import { createAdminClient } from "@/lib/supabase/admin";
import { validateLineupDefault, type LineupDefault } from "@/lib/composition/lineup-default";

export async function readLineupDefault(rosterId:string):Promise<LineupDefault|null> {
  const {data,error}=await createAdminClient().from("team_composition_lineup_defaults")
    .select("lineup").eq("roster_id",rosterId).maybeSingle();
  if(error) throw error;
  if(!data) return null;
  const lineup=validateLineupDefault(data.lineup);
  if(!lineup) throw new Error("Composition par défaut invalide.");
  return lineup;
}
