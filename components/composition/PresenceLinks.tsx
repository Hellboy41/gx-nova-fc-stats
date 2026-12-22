"use client";
import { useState } from "react";
import { Link2, Search } from "lucide-react";
import type { Composition } from "@/lib/composition/model";
import type { Confirmations } from "@/lib/composition/confirmation";
import { presenceGroups } from "@/lib/composition/presence-presentation";

type Member={id:string;name:string};
const field="w-full rounded-xl border border-white/15 bg-[#0a1420] px-3 py-2.5 text-sm text-white";
const button="inline-flex items-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-sm font-bold text-white hover:bg-white/10 disabled:opacity-40";
export function PresenceLinks({rosterId,date,data,confirmations,canWrite,botReady,onLink}:{
  rosterId:string;date:string;data:Composition;confirmations:Confirmations;canWrite:boolean;botReady:boolean;
  onLink:(playerId:string,member:Member)=>void;
}) {
  const ids=new Set([...Object.values(data.assignments),...data.bench]);
  const players=data.players.filter(p=>ids.has(p.id));
  const [target,setTarget]=useState("");
  const [query,setQuery]=useState("");
  const [members,setMembers]=useState<Member[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [copyState,setCopyState]=useState("");
  const [includeBench,setIncludeBench]=useState(false);
  const {groups,bench}=presenceGroups(data,confirmations);
  const pending=[...groups.flatMap(g=>g.players),...(includeBench?bench:[])].filter(p=>p.status==="pending");
  const mentions=pending.map(p=>{
    const player=data.players.find(x=>x.id===p.id);
    return player?.discordId && /^\d{15,24}$/.test(player.discordId)
      ?"<@"+player.discordId+">":p.name.replace(/@/g,"@\u200b")+" (compte à associer)";
  }).join(" ");
  const reminder="📣 Compo du "+date.slice(8,10)+"/"+date.slice(5,7)+"\nMerci de confirmer votre présence ou votre absence avec les boutons du message Compo. "+mentions;
  async function search(e:React.FormEvent) {
    e.preventDefault();setBusy(true);setError("");setMembers([]);
    try {
      const r=await fetch("/api/composition/members?"+new URLSearchParams({rosterId,q:query.trim()}),{cache:"no-store"});
      const body=await r.json();
      if(!r.ok) throw new Error(body.error??"Recherche impossible.");
      setMembers(body.members??[]);
      if(!body.members?.length)setError("Aucun compte trouvé.");
    } catch(e){setError(e instanceof Error?e.message:"Recherche impossible.");}
    finally{setBusy(false);}
  }
  return <section className="rounded-2xl border border-white/10 bg-[#0d1926] p-4 sm:p-5">
    <h2 className="flex items-center gap-2 text-lg font-black"><Link2 size={18} className="text-yellow-400"/> Confirmations de présence</h2>
    <p className="mt-1 text-xs text-slate-400">Associez chaque joueur à son compte Discord, puis enregistrez la session. Les réponses aux boutons apparaissent sur la composition.</p>
    {canWrite&&<details className="mt-3 rounded-xl border border-yellow-400/25 bg-yellow-400/5 p-3">
      <summary className="cursor-pointer text-sm font-bold text-yellow-200">Préparer une relance des joueurs en attente</summary>
      <label className="mt-3 flex items-center gap-2 text-sm text-slate-300">
        <input type="checkbox" checked={includeBench} onChange={e=>{setIncludeBench(e.target.checked);setCopyState("");}}/>
        Inclure les remplaçants
      </label>
      {pending.length?<div className="mt-3 space-y-2">
        <p className="text-sm text-slate-300">{pending.length} en attente · {pending.map(p=>p.name+" ("+p.slot+")").join(", ")}</p>
        <textarea readOnly value={reminder} aria-label="Message de relance Discord" onFocus={e=>e.currentTarget.select()}
          className={field+" min-h-24"}/>
        <button type="button" className={button} onClick={async()=>{
          try {await navigator.clipboard.writeText(reminder);setCopyState("Message copié.");}
          catch {setCopyState("Sélectionnez le texte ci-dessus pour le copier.");}
        }}>Copier la relance</button>
        {copyState&&<p role="status" className="text-xs text-slate-300">{copyState}</p>}
      </div>:<p className="mt-3 text-sm text-slate-300">Aucun joueur en attente.</p>}
    </details>}
    <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{players.map(p=><div key={p.id} className="rounded-xl border border-white/10 bg-black/15 px-3 py-2 text-sm">
      <strong>{p.name}</strong><p className={"mt-1 text-xs "+(confirmations[p.id]==="confirmed"?"text-emerald-300":
        confirmations[p.id]==="declined"?"text-rose-300":"text-slate-400")}>
        {confirmations[p.id]==="confirmed"?"✓ Présence confirmée":confirmations[p.id]==="declined"?"✕ Absence confirmée":
          p.discordId?"En attente de réponse":"Compte Discord à associer"}</p>
    </div>)}</div>
    {canWrite&&botReady&&players.some(p=>!p.discordId)&&<div className="mt-4 space-y-3">
      <label className="block text-xs font-bold text-slate-300">Joueur à associer
        <select className={field+" mt-1"} value={target} onChange={e=>{setTarget(e.target.value);setMembers([]);}}>
          <option value="">Choisir un joueur</option>{players.filter(p=>!p.discordId).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <form className="flex gap-2" onSubmit={search}>
        <input className={field} aria-label="Pseudo Discord à rechercher" placeholder="Pseudo Discord" minLength={2} maxLength={40}
          value={query} onChange={e=>setQuery(e.target.value)}/>
        <button className={button} disabled={!target||query.trim().length<2||busy}><Search size={16}/> Chercher</button>
      </form>
      {members.map(m=><div key={m.id} className="flex items-center justify-between gap-2 text-sm">{m.name}
        <button type="button" className={button} disabled={data.players.some(p=>p.discordId===m.id)}
          onClick={()=>{onLink(target,m);setTarget("");setQuery("");setMembers([]);}}>Associer</button></div>)}
      {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}
    </div>}
  </section>;
}
