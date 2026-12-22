import { compositionAccess, compositionPreview, json, sameOrigin } from "@/lib/composition/server";
import { validSessionDate } from "@/lib/composition/model";
import { readEveningResults } from "@/lib/composition/evening-results-server";
import { eveningPublicationSettings, publishEveningResults, saveEveningTemplate } from "@/lib/composition/evening-results-discord";
import { validEveningTemplate } from "@/lib/composition/evening-results";
import { syncRosterResults } from "@/lib/ea/sync-roster-results";
import { syncEaMatches } from "@/lib/ea/sync-matches";
import { CLUB_ID } from "@/lib/platform/server-club";

export const dynamic="force-dynamic";
export const maxDuration=120;

export async function GET(request:Request) {
  const params=new URL(request.url).searchParams,rosterId=params.get("rosterId"),date=params.get("date");
  if(!rosterId || !validSessionDate(date)) return json({error:"Soirée invalide."},400);
  const auth=await compositionAccess(rosterId);
  if(auth.error) return auth.error;
  try {
    const [results,publication]=await Promise.all([
      readEveningResults(auth.roster!,date),eveningPublicationSettings(rosterId,date),
    ]);
    return json({results,publication});
  } catch { return json({error:"Impossible de charger les résultats de cette soirée."},500); }
}

export async function POST(request:Request) {
  if(!sameOrigin(request)) return json({error:"Origine interdite."},403);
  if(compositionPreview()) return json({error:"Les modifications sont désactivées sur les aperçus."},403);
  const body=await request.json().catch(()=>null);
  if(!body || typeof body.rosterId!=="string" || !validSessionDate(body.date) ||
    !["sync","save","publish"].includes(body.action) ||
    (body.action!=="sync" && !validEveningTemplate(body.template)))
    return json({error:"Demande invalide."},400);
  const auth=await compositionAccess(body.rosterId,true);
  if(auth.error) return auth.error;
  const roster=auth.roster!;
  try {
    if(body.action==="sync") {
      if(roster.workspace_mode==="legacy") {
        if(roster.ea_club_id!==CLUB_ID) return json({error:"Club historique incompatible."},400);
        await syncEaMatches({skipRepair:true});
      } else await syncRosterResults(roster);
    } else if(body.action==="save") await saveEveningTemplate(roster.id,body.date,body.template);
    else await publishEveningResults(roster,body.date,body.template);
    const [results,publication]=await Promise.all([
      readEveningResults(roster,body.date),eveningPublicationSettings(roster.id,body.date),
    ]);
    return json({success:true,results,publication});
  } catch(e) {
    const message=e instanceof Error?e.message:"Opération impossible. Réessaie ultérieurement.";
    return json({error:message},502);
  }
}
