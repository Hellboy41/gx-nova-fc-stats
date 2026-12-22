import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { selectedConfirmations, type Confirmations } from "@/lib/composition/confirmation";
import type { Composition } from "@/lib/composition/model";

export async function readConfirmations(rosterId:string,date:string,data:Composition):Promise<Confirmations> {
  const db=createAdminClient();
  const [rows,links]=await Promise.all([
    db.from("team_composition_confirmations").select("player_key,discord_id,status").eq("roster_id",rosterId).eq("session_date",date),
    db.from("team_discord_player_links").select("discord_id,player_key").eq("roster_id",rosterId),
  ]);
  if(rows.error||links.error) throw new Error("Lecture des confirmations impossible.");
  return selectedConfirmations(data,rows.data??[],Object.fromEntries((links.data??[]).map(l=>[l.discord_id,l.player_key])));
}
export const confirmationHash=(version:number,values:Confirmations,names:Record<string,string>={})=>createHash("sha256")
  .update(JSON.stringify([2,version,Object.entries(values).sort(([a],[b])=>a.localeCompare(b)),
    Object.entries(names).sort(([a],[b])=>a.localeCompare(b))])).digest("hex");
