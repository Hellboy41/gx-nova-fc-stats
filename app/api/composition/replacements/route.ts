import { compositionAccess, json } from "@/lib/composition/server";
import { suggestionsFor } from "@/lib/composition/automations-server";
import { validSessionDate } from "@/lib/composition/model";

export const dynamic="force-dynamic";
export async function GET(request:Request) {
  const params=new URL(request.url).searchParams,rosterId=params.get("rosterId"),date=params.get("date");
  if(!rosterId || !validSessionDate(date)) return json({error:"Session invalide."},400);
  const auth=await compositionAccess(rosterId);
  if(auth.error) return auth.error;
  try {return json(await suggestionsFor(rosterId,date));}
  catch {return json({error:"Suggestions de remplacement indisponibles."},500);}
}
