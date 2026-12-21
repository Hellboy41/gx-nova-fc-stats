"use client";
import { useEffect, useState } from "react";
import { ExternalLink, RefreshCw, Send, Trophy } from "lucide-react";
import { mvpCandidates, type MvpPollView } from "@/lib/composition/mvp";
import type { Composition } from "@/lib/composition/model";

const button="inline-flex items-center gap-2 rounded-xl border border-white/15 px-3 py-2.5 text-sm font-bold text-white hover:bg-white/10 disabled:opacity-40";
const primary="inline-flex items-center gap-2 rounded-xl bg-[#facc46] px-4 py-2.5 text-sm font-black text-[#111820] disabled:opacity-40";
export function MvpPanel({rosterId,date,version,draft,dirty,canWrite,previewMode,configured}:{
  rosterId:string;date:string;version:number;draft:Composition;dirty:boolean;canWrite:boolean;
  previewMode:boolean;configured:boolean;
}) {
  const [poll,setPoll]=useState<MvpPollView|null>(null);
  const [bench,setBench]=useState<string[]>(draft.bench);
  const [loading,setLoading]=useState(!previewMode);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const candidates=mvpCandidates(draft,bench);
  useEffect(()=>{
    let active=true;
    if(previewMode)return;
    const refresh=async()=>{
      try {
        const response=await fetch("/api/composition/mvp?"+new URLSearchParams({rosterId,date}),{cache:"no-store"});
        const data=await response.json();
        if(!response.ok) throw new Error(data.error??"Chargement impossible.");
        if(active){setPoll(data.poll??null);setError("");}
      } catch(e){if(active)setError(e instanceof Error?e.message:"Chargement impossible.");}
      finally{if(active)setLoading(false);}
    };
    void refresh();
    const timer=window.setInterval(()=>{if(!busy)void refresh();},30000);
    return ()=>{active=false;window.clearInterval(timer);};
  },[rosterId,date,previewMode,busy]);
  async function act(action:"publish"|"refresh"|"close") {
    if(action==="close"&&!window.confirm("Clôturer définitivement le sondage et publier le résultat ?"))return;
    setBusy(true);setError("");setNotice("");
    try {
      const response=await fetch("/api/composition/mvp",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({rosterId,date,version,action,benchIds:bench})});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error??"Opération impossible.");
      setPoll(data.poll);
      setNotice(action==="publish"?"Sondage publié dans le salon Compo.":action==="close"?"Sondage clôturé.":"Sondage actualisé.");
    } catch(e){setError(e instanceof Error?e.message:"Opération impossible.");}
    finally{setBusy(false);}
  }
  return <section className="rounded-2xl border border-white/10 bg-[#0d1926] p-4 sm:p-5">
    <h2 className="flex items-center gap-2 text-xl font-black text-[#facc46]"><Trophy size={21}/> MVP de la soirée</h2>
    <p className="mt-1 text-sm text-slate-400">Publiez manuellement un sondage dans le salon Compo. Chaque compte Discord dispose d’un vote modifiable jusqu’à la clôture.</p>
    {previewMode&&<p className="mt-3 text-sm text-sky-300">La publication est désactivée en mode test.</p>}
    {error&&<p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
    {notice&&<p role="status" className="mt-3 text-sm text-emerald-300">{notice}</p>}
    {loading?<p className="mt-3 text-sm text-slate-400">Chargement du sondage…</p>:poll?
      <div className="mt-4">
        <p className="text-sm font-bold text-yellow-300">{poll.isOpen?"Sondage ouvert":"Sondage clôturé"} · {poll.counts.reduce((a,b)=>a+b,0)} vote(s)</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{poll.candidates.map((c,i)=><div key={c.id}
          className="flex items-center justify-between rounded-xl border border-white/10 bg-black/15 px-3 py-2 text-sm">
          <span><span className="mr-2 text-xs text-yellow-400">{c.position}</span>{c.name}</span><strong>{poll.counts[i]} voix</strong>
        </div>)}</div>
        <div className="mt-4 flex flex-wrap gap-2">
          {poll.messageUrl&&<a className={button} href={poll.messageUrl} target="_blank" rel="noreferrer"><ExternalLink size={16}/> Voir sur Discord</a>}
          {canWrite&&!previewMode&&<button className={button} disabled={busy||dirty} onClick={()=>void act("refresh")}><RefreshCw size={16}/> Actualiser</button>}
          {canWrite&&poll.isOpen&&!previewMode&&<button className={primary} disabled={busy||dirty} onClick={()=>void act("close")}>Clôturer le sondage</button>}
        </div>
      </div>:
      <div className="mt-4">
        <p className="text-sm font-bold">{candidates?.length??0} candidats sélectionnés</p>
        <p className="mt-1 text-xs text-slate-400">Les 11 titulaires sont inclus. Décochez les remplaçants qui n’ont pas joué. Les candidats sont figés à la publication.</p>
        {candidates&&<div className="mt-3 flex flex-wrap gap-2">{candidates.filter(c=>c.position!=="REM").map(c=><span key={c.id}
          className="rounded-full bg-white/10 px-2 py-1 text-xs"><span className="mr-1 text-yellow-400">{c.position}</span>{c.name}</span>)}</div>}
        {draft.bench.length>0&&<div className="mt-3 space-y-2">{draft.bench.map(id=><label key={id} className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={bench.includes(id)} disabled={!canWrite||busy}
            onChange={e=>setBench(old=>e.target.checked?[...old,id]:old.filter(x=>x!==id))}/>
          {draft.players.find(p=>p.id===id)?.name??"Remplaçant"} · REM
        </label>)}</div>}
        {canWrite&&!previewMode&&<button className={primary+" mt-4"} disabled={busy||dirty||!version||!configured||!candidates}
          onClick={()=>void act("publish")}><Send size={16}/> Publier le sondage MVP</button>}
        {dirty&&<p className="mt-2 text-xs text-amber-300">Enregistrez la session avant de publier.</p>}
        {!candidates&&<p className="mt-2 text-xs text-amber-300">Complétez les 11 postes de la composition.</p>}
        {!configured&&!previewMode&&<p className="mt-2 text-xs text-amber-300">Configurez le salon Compo dans Salons Discord.</p>}
      </div>}
  </section>;
}
