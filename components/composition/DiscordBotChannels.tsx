"use client";
import { useRef, useState } from "react";

type Item={id:string;name:string};
type Selection={composition:string;debrief:string;availability:string};
const empty:Selection={composition:"",debrief:"",availability:""};
const normalize=(s:string)=>s.toLowerCase().replace(/ø/g,"o").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const selectClass="w-full rounded-xl border border-white/15 bg-[#0a1420] px-3 py-2.5 text-sm text-white";
const buttonClass="rounded-xl border border-white/15 px-3 py-2.5 text-sm font-bold text-white disabled:opacity-45";
async function request(url:string,options?:RequestInit) {
  const response=await fetch(url,{cache:"no-store",...options});
  const body=await response.json().catch(()=>({error:"Réponse Discord invalide."}));
  if(!response.ok) throw new Error(body.error??"Connexion Discord impossible.");
  return body;
}
export function DiscordBotChannels({rosterId,onSaved}:{rosterId:string;onSaved:()=>Promise<void>}) {
  const [guilds,setGuilds]=useState<Item[]>([]);
  const [channels,setChannels]=useState<Item[]>([]);
  const [guild,setGuild]=useState("");
  const [selection,setSelection]=useState<Selection>(empty);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");
  const [error,setError]=useState("");
  const [opened,setOpened]=useState(false);
  const generation=useRef(0);
  const url=(guildId?:string)=>"/api/composition/discord/bot-channels?"+new URLSearchParams({
    rosterId,...(guildId?{guildId}:{})
  });
  async function loadChannels(id:string) {
    const current=++generation.current;
    setGuild(id);setChannels([]);setSelection(empty);setStatus("");setError("");
    if(!id) return;
    setBusy(true);
    try {
      const result=await request(url(id));
      if(current!==generation.current)return;
      const list:Item[]=result.channels??[];
      setChannels(list);
      const unique=(pattern:RegExp)=>{const matches=list.filter(c=>pattern.test(normalize(c.name)));return matches.length===1?matches[0].id:"";};
      setSelection({composition:unique(/compo/),debrief:unique(/debrief/),availability:unique(/disponibilit|dispo/)});
    } catch(e){if(current===generation.current)setError(e instanceof Error?e.message:"Chargement impossible.");}
    finally{if(current===generation.current)setBusy(false);}
  }
  async function open() {
    setOpened(true);setBusy(true);setError("");setStatus("");
    try {
      const result=await request(url());
      const list:Item[]=result.guilds??[];setGuilds(list);
      if(result.hasMore)setStatus("Seuls les 200 premiers serveurs sont affichés.");
      const nova=list.filter(g=>normalize(g.name).replace(/[^a-z0-9]/g,"")==="aynova");
      if(nova.length===1)await loadChannels(nova[0].id);
      else if(list.length===1)await loadChannels(list[0].id);
      else setBusy(false);
    } catch(e){setError(e instanceof Error?e.message:"Connexion impossible.");setBusy(false);}
  }
  async function save(e:React.FormEvent) {
    e.preventDefault();setBusy(true);setError("");setStatus("");
    try {
      await request(url(),{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({rosterId,guildId:guild,...selection})});
      await onSaved();setStatus("Les trois salons sont enregistrés.");
    } catch(e){setError(e instanceof Error?e.message:"Enregistrement impossible.");}
    finally{setBusy(false);}
  }
  const valid=Boolean(guild && Object.values(selection).every(Boolean) && new Set(Object.values(selection)).size===3);
  return <section className="mt-4 space-y-3 rounded-xl border border-cyan-400/20 bg-black/15 p-4">
    <h3 className="font-black text-white">Connexion avec ATYOM Club Bot</h3>
    <p className="text-sm text-slate-400">Sélectionne les trois salons du serveur. Aucun webhook à copier.</p>
    {!opened?<button type="button" className={buttonClass} onClick={()=>void open()}>Afficher les serveurs Discord</button>:
      <form className="space-y-3" onSubmit={save}>
        <label className="block text-xs font-bold text-slate-300">Serveur
          <select className={selectClass} value={guild} disabled={busy} onChange={e=>void loadChannels(e.target.value)}>
            <option value="">Choisir un serveur</option>
            {guilds.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </label>
        {guild&&(["composition","availability","debrief"] as const).map(kind=><label key={kind} className="block text-xs font-bold text-slate-300">
          {kind==="composition"?"Compo":kind==="availability"?"Disponibilités":"Débrief"}
          <select className={selectClass} value={selection[kind]} disabled={busy} onChange={e=>setSelection(old=>({...old,[kind]:e.target.value}))}>
            <option value="">Choisir un salon</option>
            {channels.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>)}
        <button className={buttonClass} disabled={busy||!valid}>Enregistrer les trois salons</button>
        {!busy&&!guilds.length&&<p className="text-sm text-slate-400">Aucun serveur accessible au bot.</p>}
      </form>}
    {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
    {status&&<p role="status" className="text-sm text-cyan-200">{status}</p>}
  </section>;
}
