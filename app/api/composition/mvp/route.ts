import { compositionAccess, compositionPreview, json, readSession, sameOrigin } from "@/lib/composition/server";
import { validSessionDate } from "@/lib/composition/model";
import { manageMvpPoll, publishMvpPoll, readMvpPoll } from "@/lib/composition/mvp-poll";

export const dynamic="force-dynamic";
export const maxDuration=60;
export async function GET(request:Request) {
  const params=new URL(request.url).searchParams;
  const rosterId=params.get("rosterId"),date=params.get("date");
  if(!rosterId || !validSessionDate(date)) return json({error:"Session invalide."},400);
  const auth=await compositionAccess(rosterId);
  if(auth.error) return auth.error;
  if(compositionPreview()) return json({poll:null});
  try {return json({poll:await readMvpPoll(rosterId,date)});}
  catch {return json({error:"Impossible de charger le sondage MVP."},500);}
}
export async function POST(request:Request) {
  if(!sameOrigin(request)) return json({error:"Origine interdite."},403);
  if(compositionPreview()) return json({error:"Publication désactivée en test."},403);
  const b=await request.json().catch(()=>null);
  if(!b || typeof b.rosterId!=="string" || !validSessionDate(b.date) || !Number.isSafeInteger(b.version) ||
    !["publish","refresh","close"].includes(b.action) || (b.action==="publish" &&
      (!Array.isArray(b.benchIds) || b.benchIds.length>12 || b.benchIds.some((id:unknown)=>typeof id!=="string"))))
    return json({error:"Sondage invalide."},400);
  const auth=await compositionAccess(b.rosterId,true);
  if(auth.error) return auth.error;
  try {
    const session=await readSession(b.rosterId,b.date);
    if(!session || session.version!==b.version) return json({error:"Enregistre ou recharge la session avant de continuer."},409);
    const poll=b.action==="publish"
      ?await publishMvpPoll(b.rosterId,b.date,session.payload,b.benchIds)
      :await manageMvpPoll(b.rosterId,b.date,b.action==="close");
    return json({poll});
  } catch(e) {return json({error:e instanceof Error?e.message:"Opération sur le sondage impossible."},502);}
}
