import { requireActiveStaff } from "@/lib/auth/require-staff";
import { compositionAccess, compositionPreview, json, sameOrigin } from "@/lib/composition/server";
import { botRequest, snowflake } from "@/lib/composition/availability-discord";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic="force-dynamic";
export const runtime="nodejs";

async function adminAccess(rosterId:unknown) {
  if(typeof rosterId!=="string") return json({error:"Équipe invalide."},400);
  const admin=await requireActiveStaff({requireStructure:true,write:true});
  if(admin.error) return admin.error;
  if(admin.profile?.role!=="admin") return json({error:"Administration requise."},403);
  const auth=await compositionAccess(rosterId,true);
  return auth.error;
}

export async function GET(request:Request) {
  const params=new URL(request.url).searchParams;
  const error=await adminAccess(params.get("rosterId"));
  if(error) return error;
  if(compositionPreview()) return json({error:"Connexion Discord désactivée en aperçu."},403);
  try {
    const guildId=params.get("guildId");
    if(guildId!==null) {
      if(!snowflake(guildId)) return json({error:"Serveur invalide."},400);
      const channels=await botRequest("/guilds/"+guildId+"/channels","GET") as Array<{id:string;name:string;type:number;position:number}>;
      return json({channels:channels.filter(c=>c.type===0 && snowflake(c.id)).sort((a,b)=>a.position-b.position)
        .map(({id,name})=>({id,name}))});
    }
    const guilds=await botRequest("/users/@me/guilds?limit=200","GET") as Array<{id:string;name:string}>;
    return json({guilds:guilds.filter(g=>snowflake(g.id)).map(({id,name})=>({id,name})),hasMore:guilds.length===200});
  } catch(e) { return json({error:e instanceof Error?e.message:"Connexion Discord impossible."},502); }
}

export async function POST(request:Request) {
  if(!sameOrigin(request)) return json({error:"Origine interdite."},403);
  if(compositionPreview()) return json({error:"Configuration Discord désactivée en aperçu."},403);
  const b=await request.json().catch(()=>null);
  const error=await adminAccess(b?.rosterId);
  if(error) return error;
  if(!snowflake(b?.guildId)||!snowflake(b?.composition)||!snowflake(b?.debrief)||!snowflake(b?.availability)||
      new Set([b.composition,b.debrief,b.availability]).size!==3)
    return json({error:"Choisis trois salons texte différents."},400);
  try {
    const channels=await Promise.all([b.composition,b.debrief,b.availability].map(id=>botRequest("/channels/"+id,"GET")));
    if(channels.some((c,i)=>c.id!==[b.composition,b.debrief,b.availability][i] || c.type!==0 || c.guild_id!==b.guildId))
      return json({error:"Les trois salons doivent appartenir au serveur sélectionné."},400);
    const result=await createAdminClient().rpc("configure_team_discord_bot_channels",{
      p_roster:b.rosterId,p_guild:b.guildId,p_composition:b.composition,p_debrief:b.debrief,p_availability:b.availability,
    });
    if(result.error) throw new Error("Impossible d’enregistrer les salons.");
    return json({success:true});
  } catch(e) { return json({error:e instanceof Error?e.message:"Configuration impossible."},502); }
}
