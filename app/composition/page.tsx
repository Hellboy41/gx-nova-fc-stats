import { redirect } from "next/navigation";
import { compositionAccess } from "@/lib/composition/server";
import { CompositionWorkspace } from "@/components/composition/CompositionWorkspace";
export const dynamic="force-dynamic";
export default async function CompositionPage() {
  const auth=await compositionAccess();
  if(auth.error) redirect("/login");
  return <CompositionWorkspace />;
}
