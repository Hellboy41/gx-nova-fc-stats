import { requireActiveStaff } from "@/lib/auth/require-staff";
import { compositionAccess, json, sameOrigin } from "@/lib/composition/server";
import { configureChannel } from "@/lib/composition/discord";
export const dynamic="force-dynamic";
export async function POST(request:Request) {
  if(!sameOrigin(request)) return json({error:"Origine interdite."},403);
  const admin=await requireActiveStaff({requireStructure:true,write:true});
  if(admin.error) return admin.error;
  if(admin.profile?.role!=="admin") return json({error:"Administration requise."},403);
  const b=await request.json().catch(()=>null);
  if(!b || typeof b.rosterId!=="string" || !["composition","debrief"].includes(b.kind) ||
    typeof b.webhook!=="string" || b.webhook.length>300)
    return json({error:"Configuration invalide."},400);
  const auth=await compositionAccess(b.rosterId,true);
  if(auth.error) return auth.error;
  if(process.env.VERCEL_ENV==="preview") return json({error:"Configuration Discord désactivée sur les aperçus."},403);
  try {
    await configureChannel(b.rosterId,b.kind,b.webhook);
    return json({success:true});
  } catch(e) { return json({error:e instanceof Error?e.message:"Configuration impossible."},400); }
}
