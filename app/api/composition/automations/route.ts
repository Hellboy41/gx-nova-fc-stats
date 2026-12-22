import { compositionAccess, compositionPreview, json, sameOrigin } from "@/lib/composition/server";
import { readAutomationRuns, readAutomationSettings } from "@/lib/composition/automations-server";
import { validAutomationSettings } from "@/lib/composition/automations";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic="force-dynamic";
export async function GET(request:Request) {
  const rosterId=new URL(request.url).searchParams.get("rosterId");
  if(!rosterId) return json({error:"Équipe invalide."},400);
  const auth=await compositionAccess(rosterId);
  if(auth.error) return auth.error;
  try {
    const [settings,runs]=await Promise.all([readAutomationSettings(rosterId),readAutomationRuns(rosterId)]);
    return json({settings,runs,schedulerReady:Boolean(process.env.ATYOM_AUTOMATION_SECRET && process.env.DISCORD_BOT_TOKEN)});
  } catch {return json({error:"Impossible de charger les automatismes."},500);}
}
export async function POST(request:Request) {
  if(!sameOrigin(request) || compositionPreview()) return json({error:"Modification interdite."},403);
  const body=await request.json().catch(()=>null);
  if(!body || typeof body.rosterId!=="string" || !validAutomationSettings(body.settings))
    return json({error:"Réglages invalides."},400);
  const auth=await compositionAccess(body.rosterId,true);
  if(auth.error) return auth.error;
  if((body.settings.reminders || body.settings.mvp) && !(process.env.ATYOM_AUTOMATION_SECRET && process.env.DISCORD_BOT_TOKEN))
    return json({error:"Le planificateur et le bot Discord doivent être configurés."},409);
  const {error}=await createAdminClient().from("team_composition_automation_settings").upsert({
    roster_id:body.rosterId,replacements_enabled:body.settings.replacements,reminders_enabled:body.settings.reminders,
    mvp_enabled:body.settings.mvp,updated_by:auth.profile!.userId,updated_at:new Date().toISOString(),
  },{onConflict:"roster_id"});
  if(error) return json({error:"Enregistrement des automatismes impossible."},500);
  return json({settings:body.settings});
}
