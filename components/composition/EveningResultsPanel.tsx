"use client";

import { useEffect, useState } from "react";
import { Download, Eye, RefreshCw, Save, Send } from "lucide-react";
import { contributionText, DEFAULT_EVENING_MESSAGE, eveningPageCount, eveningTotals, formatEveningMessage,
  MAX_EVENING_PAGES, validEveningTemplate, type EveningResults } from "@/lib/composition/evening-results";

type Publication={configured:boolean;messageTemplate:string;published:boolean;lastError:string|null};
type ResponseData={results:EveningResults;publication:Publication;error?:string};
const card="rounded-2xl border border-white/10 bg-[#0d1926] p-4 sm:p-5";
const button="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2.5 text-sm font-bold text-white hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-45";
const primary="inline-flex items-center justify-center gap-2 rounded-xl bg-[#facc46] px-4 py-2.5 text-sm font-black text-[#111820] hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-45";
const field="w-full rounded-xl border border-white/15 bg-[#0a1420] px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400 disabled:opacity-50";
async function request(url:string,options?:RequestInit):Promise<ResponseData> {
  const res=await fetch(url,{cache:"no-store",...options});
  const body=await res.json().catch(()=>({error:"Réponse du serveur invalide."}));
  if(!res.ok) throw new Error(body.error??"Opération impossible.");
  return body;
}
const errorText=(e:unknown)=>e instanceof Error?e.message:"Opération impossible.";

export function EveningResultsPanel({rosterId,date,teamName,canWrite,previewMode}:{
  rosterId:string;date:string;teamName:string;canWrite:boolean;previewMode:boolean;
}) {
  const [results,setResults]=useState<EveningResults|null>(null);
  const [publication,setPublication]=useState<Publication|null>(null);
  const [template,setTemplate]=useState(DEFAULT_EVENING_MESSAGE);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const [showImage,setShowImage]=useState(false);
  const [page,setPage]=useState(0);
  const [revision,setRevision]=useState(0);
  const query=new URLSearchParams({rosterId,date}).toString();
  useEffect(()=>{
    const controller=new AbortController();
    void request("/api/composition/evening-results?"+new URLSearchParams({rosterId,date}),{signal:controller.signal})
      .then(data=>{
        setResults(data.results);setPublication(data.publication);setTemplate(data.publication.messageTemplate);
      }).catch(e=>{if(!controller.signal.aborted)setError(errorText(e));});
    return ()=>controller.abort();
  },[rosterId,date]);
  async function action(kind:"sync"|"save"|"publish") {
    setBusy(true);setError("");setNotice("");
    try {
      const data=await request("/api/composition/evening-results",{method:"POST",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({rosterId,date,action:kind,template})});
      setResults(data.results);setPublication(data.publication);
      if(kind!=="sync")setTemplate(data.publication.messageTemplate);
      if(kind==="sync"){setRevision(v=>v+1);setPage(0);}
      if(kind==="publish")setRevision(v=>v+1);
      setNotice(kind==="sync"?"Résultats EA synchronisés.":kind==="save"?"Texte enregistré.":
        "Bilan publié ou actualisé dans le salon Débrief.");
    } catch(e){setError(errorText(e));}
    finally{setBusy(false);}
  }
  const total=eveningTotals(results?.matches??[]);
  const pages=eveningPageCount(total.played);
  const imageUrl="/api/composition/evening-results/image?"+query+"&page="+page+"&v="+revision;
  const writable=canWrite&&!previewMode&&!busy;
  return <div className="space-y-4">
    <section className={card}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-xl font-black">Résultats de la soirée</h2>
          <p className="mt-1 text-sm text-slate-400">Matchs du {date.split("-").reverse().join("/")} à 10 h au lendemain à 10 h, heure de Paris.</p></div>
        {canWrite&&!previewMode&&<button type="button" className={button} disabled={busy} onClick={()=>void action("sync")}>
          <RefreshCw size={16}/>Synchroniser EA</button>}
      </div>
      {!results&&!error&&<p className="mt-4 text-sm text-slate-400">Chargement des résultats…</p>}
      {results&&<>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[[total.played,"Matchs"],[total.wins,"Victoires"],[total.draws,"Nuls"],[total.losses,"Défaites"],
            [total.goalsFor+"–"+total.goalsAgainst,"Buts"]].map(([value,label])=><div key={label} className="rounded-xl bg-[#0a1420] p-3">
            <p className="text-xl font-black text-yellow-400">{value}</p><p className="text-xs text-slate-400">{label}</p>
          </div>)}
        </div>
        {!total.played?<p className="mt-4 text-sm text-slate-400">Aucun match enregistré pour cette soirée. Une synchronisation EA peut récupérer les matchs récents.</p>:
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {results.matches.map(m=><article key={m.id} className="rounded-xl border border-white/10 bg-[#0a1420] p-3">
              <div className="flex items-start justify-between gap-3">
                <div><h3 className="font-bold">{m.opponent}</h3>
                  <p className="text-xs text-slate-400">{m.timeKnown===false?"Horaire non renseigné":new Intl.DateTimeFormat("fr-FR",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Paris"}).format(new Date(m.playedAt))}
                    {m.manual?" · Score administratif":" · EA"}</p></div>
                <span className={"rounded-lg px-3 py-1 font-black "+(m.result==="V"?"bg-emerald-500/20 text-emerald-300":m.result==="N"?"bg-yellow-500/20 text-yellow-300":"bg-rose-500/20 text-rose-300")}>
                  {m.goalsFor} – {m.goalsAgainst}</span>
              </div>
              <p className="mt-3 text-sm"><span className="font-bold text-yellow-400">Buteurs · </span>{contributionText(m,"goals")}</p>
              <p className="mt-1 text-sm"><span className="font-bold text-sky-300">Passes · </span>{contributionText(m,"assists")}</p>
            </article>)}
          </div>}
      </>}
      <p className="mt-3 text-xs text-slate-400">EA fournit les contributions lorsqu’elles sont disponibles. La synchronisation récupère jusqu’aux 50 derniers matchs.</p>
    </section>
    {results&&total.played>0&&<section className={card}>
      <h2 className="text-lg font-black">Export Discord</h2>
      <p className="mt-1 text-sm text-slate-400">Le visuel et le texte seront envoyés dans le salon Débrief configuré.</p>
      <label className="mt-4 block text-sm font-bold">Texte du message
        <textarea className={field+" mt-2"} rows={5} maxLength={1700} value={template} disabled={!writable}
          onChange={e=>setTemplate(e.target.value)}/>
      </label>
      <p className="mt-1 text-xs text-slate-400">Variables disponibles · {"{date}"}, {"{equipe}"}, {"{bilan}"}.</p>
      <details className="mt-3 text-sm"><summary className="cursor-pointer font-bold text-slate-300">Aperçu du texte</summary>
        <p className="mt-2 whitespace-pre-wrap break-words rounded-xl bg-[#0a1420] p-3">{formatEveningMessage(template,teamName,results)}</p>
      </details>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={button} onClick={()=>setShowImage(v=>!v)}><Eye size={16}/>{showImage?"Masquer le visuel":"Voir le visuel"}</button>
        {canWrite&&!previewMode&&<>
          <button type="button" className={button} disabled={!writable||!validEveningTemplate(template)} onClick={()=>void action("save")}><Save size={16}/>Enregistrer le texte</button>
          <button type="button" className={primary} disabled={!writable||!publication?.configured||!validEveningTemplate(template)||pages>MAX_EVENING_PAGES}
            onClick={()=>void action("publish")}><Send size={16}/>{publication?.published?"Actualiser sur Discord":"Publier sur Discord"}</button>
        </>}
      </div>
      {!publication?.configured&&<p className="mt-2 text-sm text-yellow-300">Configure le salon Débrief dans les réglages Discord.</p>}
      {pages>MAX_EVENING_PAGES&&<p className="mt-2 text-sm text-rose-300">Discord accepte jusqu’à 10 visuels par message.</p>}
      {showImage&&<div className="mt-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          {pages>1&&<label className="text-sm">Page <select value={page} className="rounded-lg bg-[#0a1420] p-2" onChange={e=>setPage(Number(e.target.value))}>
            {Array.from({length:pages},(_,i)=><option key={i} value={i}>{i+1} / {pages}</option>)}</select></label>}
          <a className={button} href={imageUrl} download={"resultats-"+date+(pages>1?"-"+(page+1):"")+".png"}><Download size={16}/>Télécharger le PNG</a>
        </div>
        {/* Le visuel protégé est généré par une route authentifiée. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={imageUrl} src={imageUrl} alt="Visuel des résultats de la soirée" className="w-full rounded-xl border border-white/10"/>
      </div>}
    </section>}
    {error&&<p role="alert" className="rounded-xl border border-rose-400/40 bg-rose-400/10 p-3 text-sm text-rose-200">{error}</p>}
    {notice&&<p role="status" className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3 text-sm text-emerald-200">{notice}</p>}
  </div>;
}
