import Link from "next/link";
import { redirect } from "next/navigation";
import { compositionAccess } from "@/lib/composition/server";
import { ArrowRight, Shirt } from "lucide-react";

export const dynamic="force-dynamic";
export default async function TeamHome() {
  const auth=await compositionAccess();
  if(auth.error) redirect("/login");
  return <main className="min-h-screen bg-[#07111b] px-4 py-10 text-white">
    <div className="mx-auto max-w-xl">
      <p className="text-xs font-black uppercase tracking-[.22em] text-[#facc46]">ATYOM · Espace équipe</p>
      <h1 className="mt-2 text-3xl font-black">Accueil équipe</h1>
      <p className="mt-2 text-sm text-slate-400">Retrouvez votre espace de préparation des sessions.</p>
      <Link href="/composition" className="mt-6 flex items-center gap-3 rounded-2xl border border-white/15 bg-[#0d1926] p-5 hover:bg-white/10">
        <Shirt className="text-[#facc46]"/><span className="flex-1 font-bold">Composition & débrief</span><ArrowRight size={18}/>
      </Link>
    </div>
  </main>;
}
