"use client";
import { useEffect, useState } from "react";
import type { Composition } from "@/lib/composition/model";
import type { Confirmations } from "@/lib/composition/confirmation";
import type { ReplacementSuggestion } from "@/lib/composition/automations";

export function ReplacementSuggestions({rosterId,date,version,data,confirmations,disabled,onReplace}:{
  rosterId:string;date:string;version:number;data:Composition;confirmations:Confirmations;disabled:boolean;
  onReplace:(slot:string,id:string)=>void;
}) {
  const [suggestions,setSuggestions]=useState<Record<string,ReplacementSuggestion[]>>({});
  const [enabled,setEnabled]=useState(false);
  const [error,setError]=useState("");
  const signature=JSON.stringify(confirmations);
  const hasDeclined=Object.values(confirmations).includes("declined");
  useEffect(()=>{
    let active=true;
    if(!hasDeclined)return;
    void fetch("/api/composition/replacements?"+new URLSearchParams({rosterId,date}),{cache:"no-store"})
      .then(async r=>{const b=await r.json();if(!r.ok)throw new Error(b.error);return b;})
      .then(b=>{if(active){setEnabled(b.enabled);setSuggestions(b.suggestions??{});setError("");}})
      .catch(e=>{if(active)setError(e.message||"Suggestions indisponibles.");});
    return ()=>{active=false;};
  },[rosterId,date,version,signature,hasDeclined]);
  if(!hasDeclined)return null;
  if(error)return <p role="status" className="text-xs text-amber-300">{error}</p>;
  if(!enabled)return null;
  const byId=new Map(data.players.map(p=>[p.id,p]));
  const declined=Object.entries(data.assignments).filter(([,id])=>confirmations[id]==="declined");
  if(!declined.length)return null;
  return <details open className="rounded-2xl border border-rose-400/25 bg-[#201521] p-4">
    <summary className="cursor-pointer font-black text-rose-200">Remplacements à prévoir · {declined.length}</summary>
    <p className="mt-2 text-xs text-slate-300">Suggestions selon les disponibilités et les postes déjà joués. Valide chaque changement.</p>
    <div className="mt-3 space-y-3">{declined.map(([slot,id])=><div key={slot} className="rounded-xl border border-white/10 p-3">
      <p className="text-sm font-bold">{slot} · {byId.get(id)?.name??"Joueur"} a refusé</p>
      {suggestions[slot]?.length?<ul className="mt-2 space-y-2">{suggestions[slot].map(p=>
        <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>{p.name} <span className="text-xs text-slate-400">· {p.reason}</span></span>
          <button type="button" disabled={disabled} onClick={()=>onReplace(slot,p.id)}
            className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-bold disabled:opacity-45">Remplacer</button>
        </li>)}</ul>:<p className="mt-2 text-xs text-slate-400">Aucun joueur disponible identifié. Choisis un remplaçant sur le terrain.</p>}
    </div>)}</div>
  </details>;
}
