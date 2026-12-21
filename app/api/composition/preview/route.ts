import { compositionAccess, json, sameOrigin } from "@/lib/composition/server";
import { validSessionDate, validateComposition } from "@/lib/composition/model";
import { renderCompositionImage } from "@/lib/composition/render";
export const dynamic="force-dynamic";
export const maxDuration=60;
export async function POST(request:Request) {
  if(!sameOrigin(request)) return json({error:"Origine interdite."},403);
  const b=await request.json().catch(()=>null);
  if(!b || typeof b.rosterId!=="string" || !validSessionDate(b.date) ||
    !["composition","debrief"].includes(b.kind)) return json({error:"Aperçu invalide."},400);
  const auth=await compositionAccess(b.rosterId,true);
  if(auth.error) return auth.error;
  const data=validateComposition(b.data);
  if(!data) return json({error:"Composition invalide."},400);
  try {
    const bytes=await renderCompositionImage(auth.roster!,b.date,b.kind,data);
    return new Response(bytes as BodyInit,{headers:{"Content-Type":"image/png","Cache-Control":"private, no-store"}});
  } catch { return json({error:"Génération du visuel impossible."},500); }
}
