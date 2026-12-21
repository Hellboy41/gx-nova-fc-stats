import { requireActiveStaff } from "@/lib/auth/require-staff";
import { compositionAccess, compositionPreview, json, sameOrigin } from "@/lib/composition/server";
import { botRequest, snowflake } from "@/lib/composition/availability-discord";
import { createAdminClient } from "@/lib/supabase/admin";
export const dynamic="force-dynamic";
export async function POST(request:Request) {
  if(!sameOrigin(request)) return json({error:"Origine interdite."},403);
  if(compositionPreview()) return json({error:"Configuration Discord désactivée en test."},403);
  const admin=await requireActiveStaff({requireStructure:true,write:true});
  if(admin.error) return admin.error;
  if(admin.profile?.role!=="admin") return json({error:"Administration requise."},403);
  const b=await request.json().catch(()=>null);
  if(!b || typeof b.rosterId!=="string" || !snowflake(b.channelId)) return json({error:"Salon invalide."},400);
  const auth=await compositionAccess(b.rosterId,true);
  if(auth.error) return auth.error;
  try {
    const db=createAdminClient();
    const {data:compo,error}=await db.from("team_composition_channels").select("guild_id")
      .eq("roster_id",b.rosterId).eq("kind","composition").maybeSingle();
    if(error) throw error;
    if(!compo) return json({error:"Configure d’abord le salon Compo."},400);
    const channel=await botRequest("/channels/"+b.channelId,"GET");
    if(channel.id!==b.channelId || channel.type!==0 || channel.guild_id!==compo.guild_id)
      return json({error:"Choisis un salon texte du même serveur que Compo."},400);
    const result=await db.from("team_availability_channels").upsert({
      roster_id:b.rosterId,guild_id:channel.guild_id,channel_id:channel.id,updated_at:new Date().toISOString(),
    });
    if(result.error) throw result.error;
    return json({success:true});
  } catch(e) { return json({error:e instanceof Error?e.message:"Configuration impossible."},400); }
}
