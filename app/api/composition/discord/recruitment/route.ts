import { requireActiveStaff } from "@/lib/auth/require-staff";
import { compositionAccess, compositionPreview, json, sameOrigin } from "@/lib/composition/server";
import { configureRecruitment, recruitmentGuild, recruitmentGuildOptions, recruitmentSettings } from "@/lib/discord/recruitment-server";

export const dynamic="force-dynamic";
export const runtime="nodejs";
async function authorize(rosterId:unknown) {
  if(typeof rosterId!=="string") return json({error:"Équipe invalide."},400);
  const admin=await requireActiveStaff({requireStructure:true,write:true});
  if(admin.error) return admin.error;
  if(admin.profile?.role!=="admin") return json({error:"Administration requise."},403);
  const access=await compositionAccess(rosterId,true);
  return access.error;
}
export async function GET(request:Request) {
  const rosterId=new URL(request.url).searchParams.get("rosterId");
  const error=await authorize(rosterId);
  if(error) return error;
  if(compositionPreview()) return json({error:"Configuration Discord désactivée en aperçu."},403);
  try {
    const guildId=await recruitmentGuild(rosterId!);
    const [options,settings]=await Promise.all([recruitmentGuildOptions(guildId),recruitmentSettings(rosterId!)]);
    return json({...options,guildId,settings:settings?.guild_id===guildId?{
      staffRoleId:settings.staff_role_id,channelId:settings.channel_id,commandId:settings.command_id,
    }:null});
  } catch(e) {return json({error:e instanceof Error?e.message:"Chargement impossible."},502);}
}
export async function POST(request:Request) {
  if(!sameOrigin(request)) return json({error:"Origine interdite."},403);
  if(compositionPreview()) return json({error:"Configuration Discord désactivée en aperçu."},403);
  const b=await request.json().catch(()=>null);
  const error=await authorize(b?.rosterId);
  if(error) return error;
  try {
    const result=await configureRecruitment(b.rosterId,b.staffRoleId,b.channelId);
    return json({success:true,...result});
  } catch(e) {return json({error:e instanceof Error?e.message:"Configuration impossible."},502);}
}
