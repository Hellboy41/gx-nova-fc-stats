"use client";
import { useEffect, useState } from "react";
import { SlidersHorizontal, Save } from "lucide-react";
import { defaultAutomationSettings, type AutomationSettings as Settings } from "@/lib/composition/automations";

type Run={session_date:string;kind:"reminder"|"mvp";state:"processing"|"sent"|"retry"|"uncertain"|"skipped";detail:string};
const labels={processing:"En cours",sent:"Publié",retry:"Nouvelle tentative",uncertain:"À vérifier",skipped:"Ignoré"};
const btn="inline-flex items-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-sm font-bold text-white disabled:opacity-45";
export function AutomationSettings({rosterId,canWrite,previewMode,onSaved}:{
  rosterId:string;canWrite:boolean;previewMode:boolean;onSaved:()=>void;
}) {
  const [settings,setSettings]=useState<Settings>(defaultAutomationSettings);
  const [saved,setSaved]=useState<Settings>(defaultAutomationSettings);
  const [runs,setRuns]=useState<Run[]>([]);
  const [ready,setReady]=useState(false);
  const [loading,setLoading]=useState(true);
  const [feedback,setFeedback]=useState("");
  useEffect(()=>{
    let active=true;
    if(previewMode)return;
    queueMicrotask(()=>{if(active){setLoading(true);setFeedback("");}});
    void fetch("/api/composition/automations?"+new URLSearchParams({rosterId}),{cache:"no-store"})
      .then(async r=>{const b=await r.json();if(!r.ok)throw new Error(b.error);return b;})
      .then(b=>{if(active){setSettings(b.settings);setSaved(b.settings);setRuns(b.runs??[]);setReady(b.schedulerReady);}})
      .catch(e=>{if(active)setFeedback(e.message||"Chargement impossible.");})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[rosterId,previewMode]);
  async function save() {
    setLoading(true);setFeedback("");
    try {
      const r=await fetch("/api/composition/automations",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({rosterId,settings})});
      const b=await r.json();if(!r.ok)throw new Error(b.error??"Enregistrement impossible.");
      setSaved(b.settings);setFeedback("Réglages enregistrés pour cette équipe.");onSaved();
    } catch(e){setFeedback(e instanceof Error?e.message:"Enregistrement impossible.");}
    finally{setLoading(false);}
  }
  if(previewMode) return null;
  const items:[keyof Settings,string,string][]=[
    ["replacements","Suggestions de remplacement","Propose jusqu’à trois joueurs disponibles lorsqu’un titulaire refuse. Tu gardes la décision."],
    ["reminders","Relance des confirmations","Mentionne les titulaires sans réponse une heure avant la limite de la session."],
    ["mvp","Sondage MVP à 23 h","Publie dans Compo un vote parmi les titulaires ayant confirmé leur présence."],
  ];
  return <details className="rounded-2xl border border-white/10 bg-[#0d1926] p-4 sm:p-5">
    <summary className="cursor-pointer text-lg font-black"><SlidersHorizontal size={17} className="mr-2 inline text-[#b9a2ff]"/>Automatismes de l’équipe</summary>
    <p className="mt-2 text-xs text-slate-400">Les horaires suivent l’heure de Paris. Les envois concernent les compos publiées avec le bot.</p>
    <div className="mt-3 space-y-3">{items.map(([key,title,description])=>
      <label key={key} className="flex items-start gap-3 rounded-xl border border-white/10 p-3">
        <input type="checkbox" className="mt-1 accent-[#a98aff]" checked={settings[key]}
          disabled={!canWrite||loading||(!ready&&key!=="replacements")}
          onChange={e=>setSettings(s=>({...s,[key]:e.target.checked}))}/>
        <span><span className="block text-sm font-bold">{title}</span><span className="block text-xs text-slate-400">{description}</span></span>
      </label>)}</div>
    {!ready&&<p className="mt-2 text-xs text-amber-300">Les envois nécessitent le bot et le planificateur serveur.</p>}
    {canWrite&&<button type="button" className={btn+" mt-3"} disabled={loading||JSON.stringify(settings)===JSON.stringify(saved)}
      onClick={()=>void save()}><Save size={15}/> Enregistrer les réglages</button>}
    {feedback&&<p role="status" className="mt-2 text-sm text-sky-200">{feedback}</p>}
    {runs.length>0&&<div className="mt-4"><h3 className="text-sm font-bold">Dernières exécutions</h3>
      <ul className="mt-2 space-y-1 text-xs text-slate-300">{runs.map(r=><li key={r.session_date+r.kind}>
        {r.session_date.split("-").reverse().join("/")} · {r.kind==="mvp"?"MVP":"Relance"} · {labels[r.state]} · {r.detail}
      </li>)}</ul></div>}
  </details>;
}
