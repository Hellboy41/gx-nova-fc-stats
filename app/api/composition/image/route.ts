import { compositionAccess, json, readSession } from "@/lib/composition/server";
import { validSessionDate } from "@/lib/composition/model";
import { readConfirmations } from "@/lib/composition/confirmation-server";
import { renderCompositionImage } from "@/lib/composition/render";
export const dynamic="force-dynamic";
export const maxDuration=60;
export async function GET(request:Request) {
  const p=new URL(request.url).searchParams, rosterId=p.get("rosterId"), date=p.get("date"), kind=p.get("kind");
  if(!rosterId || !validSessionDate(date) || (kind!=="composition" && kind!=="debrief"))
    return json({error:"Aperçu invalide."},400);
  const auth=await compositionAccess(rosterId);
  if(auth.error) return auth.error;
  try {
    const session=await readSession(rosterId,date);
    if(!session) return json({error:"Session introuvable."},404);
    const confirmations=kind==="composition"?await readConfirmations(rosterId,date,session.payload):{};
    const bytes=await renderCompositionImage(auth.roster!,date,kind,session.payload,confirmations);
    return new Response(bytes as BodyInit,{headers:{"Content-Type":"image/png","Cache-Control":"private, no-store"}});
  } catch { return json({error:"Génération du visuel impossible."},500); }
}
