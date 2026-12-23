"use client";
import { useState } from "react";

type Item={id:string;name:string};
type Settings={staffRoleId:string;channelId:string;commandId:string};
const select="w-full rounded-xl border border-white/15 bg-[#0a1420] px-3 py-2.5 text-sm text-white";
const button="rounded-xl border border-white/15 px-3 py-2.5 text-sm font-bold text-white disabled:opacity-45";
export function DiscordRecruitmentSettings({rosterId}:{rosterId:string}) {
  const [roles,setRoles]=useState<Item[]>([]),[channels,setChannels]=useState<Item[]>([]);
  const [role,setRole]=useState(""),[channel,setChannel]=useState("");
  const [loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[configured,setConfigured]=useState(false);
  const [notice,setNotice]=useState(""),[error,setError]=useState("");
  async function load() {
    setBusy(true);setError("");setNotice("");
    try {
      const r=await fetch("/api/composition/discord/recruitment?"+new URLSearchParams({rosterId}),{cache:"no-store"});
      const b=await r.json();if(!r.ok) throw new Error(b.error??"Chargement impossible.");
      setRoles(b.roles??[]);setChannels(b.channels??[]);
      const s=b.settings as Settings|null;
      setRole(s?.staffRoleId??"");setChannel(s?.channelId??"");setConfigured(Boolean(s));setLoaded(true);
    } catch(e){setError(e instanceof Error?e.message:"Chargement impossible.");}
    finally{setBusy(false);}
  }
  async function save(e:React.FormEvent) {
    e.preventDefault();setBusy(true);setError("");setNotice("");
    try {
      const r=await fetch("/api/composition/discord/recruitment",{method:"POST",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({rosterId,staffRoleId:role,channelId:channel})});
      const b=await r.json();if(!r.ok) throw new Error(b.error??"Configuration impossible.");
      setConfigured(true);setNotice("Commande /recrutement enregistrée sur Discord.");
    } catch(e){setError(e instanceof Error?e.message:"Configuration impossible.");}
    finally{setBusy(false);}
  }
  return <section className="mt-4 space-y-3 rounded-xl border border-cyan-400/20 bg-black/15 p-4">
    <h3 className="font-black text-white">Commande de recrutement Discord</h3>
    <p className="text-sm text-slate-400">Associe le rôle Staff et le salon de publication au serveur du salon Compo.</p>
    {!loaded?<button type="button" className={button} disabled={busy} onClick={()=>void load()}>Charger les rôles et salons</button>:
      <form className="space-y-3" onSubmit={save}>
        <label className="block text-xs font-bold text-slate-300">Rôle autorisé
          <select className={select} value={role} disabled={busy} required onChange={e=>setRole(e.target.value)}>
            <option value="">Choisir le rôle Staff</option>{roles.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <label className="block text-xs font-bold text-slate-300">Salon des annonces
          <select className={select} value={channel} disabled={busy} required onChange={e=>setChannel(e.target.value)}>
            <option value="">Choisir un salon</option>{channels.map(c=><option key={c.id} value={c.id}># {c.name}</option>)}
          </select>
        </label>
        <button className={button} disabled={busy||!role||!channel}>{configured?"Mettre à jour la commande":"Activer /recrutement"}</button>
      </form>}
    <p className="text-xs text-slate-400">Le rôle est vérifié à chaque action. Pour masquer la commande aux autres membres, ajuste aussi ses autorisations dans les intégrations Discord.</p>
    {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}
    {notice&&<p role="status" className="text-sm text-emerald-300">{notice}</p>}
  </section>;
}
