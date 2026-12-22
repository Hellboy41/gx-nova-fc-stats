import { timingSafeEqual } from "node:crypto";
import { runCompositionAutomations } from "@/lib/composition/automations-server";

export const dynamic="force-dynamic";
export const maxDuration=60;
export async function POST(request:Request) {
  const secret=process.env.ATYOM_AUTOMATION_SECRET;
  const given=request.headers.get("authorization")??"";
  const expected=secret?"Bearer "+secret:"";
  if(process.env.VERCEL_ENV==="preview" || !secret || Buffer.byteLength(given)!==Buffer.byteLength(expected) ||
    !timingSafeEqual(Buffer.from(given),Buffer.from(expected)))
    return Response.json({error:"Accès refusé."},{status:401,headers:{"Cache-Control":"no-store"}});
  try {
    const result=await runCompositionAutomations();
    return Response.json(result,{headers:{"Cache-Control":"no-store"}});
  } catch {
    console.error("Exécution des automatismes de composition impossible.");
    return Response.json({error:"Exécution indisponible."},{status:500,headers:{"Cache-Control":"no-store"}});
  }
}
