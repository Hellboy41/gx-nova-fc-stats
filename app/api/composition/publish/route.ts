import { compositionAccess, compositionPreview, json, readSession, sameOrigin } from "@/lib/composition/server";
import { validSessionDate } from "@/lib/composition/model";
import { syncCompositionPost } from "@/lib/composition/discord";
export const dynamic="force-dynamic";
export const maxDuration=60;
export async function POST(request:Request) {
  if(!sameOrigin(request)) return json({error:"Origine interdite."},403);
  if(compositionPreview()) return json({error:"La publication Discord est désactivée sur les aperçus."},403);
  const b=await request.json().catch(()=>null);
  if(!b || typeof b.rosterId!=="string" || !validSessionDate(b.date) ||
    !["composition","debrief"].includes(b.kind) || !Number.isSafeInteger(b.version))
    return json({error:"Publication invalide."},400);
  const auth=await compositionAccess(b.rosterId,true);
  if(auth.error) return auth.error;
  try {
    const session=await readSession(b.rosterId,b.date);
    if(!session || session.version!==b.version) return json({error:"Enregistre ou recharge la session avant de publier."},409);
    const result=await syncCompositionPost(auth.roster!,b.date,b.kind);
    return json({success:true,...result});
  } catch(e) {
    return json({error:e instanceof Error?e.message:"Publication impossible."},502);
  }
}
