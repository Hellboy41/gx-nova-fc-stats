import { compositionAccess, compositionPreview, json } from "@/lib/composition/server";
import { searchDiscordMembers } from "@/lib/composition/discord";
export const dynamic="force-dynamic";
export async function GET(request:Request) {
  const params=new URL(request.url).searchParams, rosterId=params.get("rosterId"), query=params.get("q")?.trim()??"";
  if(!rosterId || query.length<2 || query.length>40) return json({error:"Recherche invalide."},400);
  const auth=await compositionAccess(rosterId,true);
  if(auth.error) return auth.error;
  if(compositionPreview()) return json({error:"La recherche Discord est désactivée sur les aperçus."},403);
  try { return json({members:await searchDiscordMembers(rosterId,query)}); }
  catch(e) { return json({error:e instanceof Error?e.message:"Recherche indisponible."},502); }
}
