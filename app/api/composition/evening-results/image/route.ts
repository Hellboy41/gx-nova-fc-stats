import { compositionAccess, json } from "@/lib/composition/server";
import { validSessionDate } from "@/lib/composition/model";
import { readEveningResults } from "@/lib/composition/evening-results-server";
import { eveningPageCount } from "@/lib/composition/evening-results";
import { renderEveningResultsImage } from "@/lib/composition/render";

export const dynamic="force-dynamic";
export const maxDuration=60;
export async function GET(request:Request) {
  const p=new URL(request.url).searchParams,rosterId=p.get("rosterId"),date=p.get("date"),page=Number(p.get("page")??"0");
  if(!rosterId || !validSessionDate(date) || !Number.isSafeInteger(page) || page<0)
    return json({error:"Aperçu invalide."},400);
  const auth=await compositionAccess(rosterId);
  if(auth.error) return auth.error;
  try {
    const data=await readEveningResults(auth.roster!,date);
    if(!data.matches.length || page>=eveningPageCount(data.matches.length))
      return json({error:"Page introuvable."},404);
    const bytes=await renderEveningResultsImage(auth.roster!,data,page);
    return new Response(bytes as BodyInit,{headers:{"Content-Type":"image/png","Cache-Control":"private, no-store"}});
  } catch { return json({error:"Génération du visuel impossible."},500); }
}
