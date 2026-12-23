"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClipboardList, Download, Eye, Home, ListOrdered, LogOut, RefreshCw, Save, Send, Settings2, Shirt, Star, Trash2, Trophy, Users } from "lucide-react";
import { TacticalPitch } from "@/components/lineups/TacticalPitch";
import Link from "next/link";
import { PresenceLinks } from "@/components/composition/PresenceLinks";
import { AutomationSettings } from "@/components/composition/AutomationSettings";
import { ReplacementSuggestions } from "@/components/composition/ReplacementSuggestions";
import { replaceStarter } from "@/lib/composition/automations";
import type { Confirmations } from "@/lib/composition/confirmation";
import { MvpPanel } from "@/components/composition/MvpPanel";
import { SessionCalendar } from "@/components/composition/SessionCalendar";
import type { SessionListItem } from "@/lib/composition/session-list";
import { DiscordBotChannels } from "@/components/composition/DiscordBotChannels";
import { DiscordRecruitmentSettings } from "@/components/composition/DiscordRecruitmentSettings";
import { EveningResultsPanel } from "@/components/composition/EveningResultsPanel";
import {
  AVAILABILITY, COMPOSITION_FORMATIONS, announcementOf, compositionFormation, normalizeName, todayParis, validateComposition,
  type Availability, type Composition, type CompositionPlayer, type PublicationKind, type Rating,
} from "@/lib/composition/model";
import { formatAnnouncement, messageTemplateOf, validateAnnouncement, type Announcement } from "@/lib/composition/announcement";
import { DEFAULT_DEBRIEF_MESSAGE, debriefMessageTemplateOf, formatDebriefMessage, validateDebriefMessageTemplate } from "@/lib/composition/debrief-announcement";
import { applyLineupDefault as applyStoredLineup, validateLineupDefault, type LineupDefault } from "@/lib/composition/lineup-default";

type Roster={id:string;name:string;primary:string;secondary:string};
type Post={kind:PublicationKind;message_id:string|null;synced_version:number;last_error:string|null};
type Channel={kind:PublicationKind;channel_id:string;guild_id:string};
type DiscordAvailability={configured:boolean;botReady:boolean;requestId:string|null;messageId:string|null;
  closesAt:string|null;revision:string;responses:{discordId:string;name:string;status:Exclude<Availability,"unknown">;updatedAt:string}[]};
type SessionResponse={data:Composition;version:number;posts:Post[];channels:Channel[];botConfigured:boolean;
  canWrite:boolean;canConfigure:boolean;previewMode?:boolean;previewOwner?:string;needsSave?:boolean;discordAvailability?:DiscordAvailability;confirmations?:Confirmations;publicationDefault?:Announcement;
  lineupDefault?:LineupDefault|null;lineupDefaultApplied?:boolean;lineupDefaultWarning?:string|null};
type Member={id:string;name:string};
type Tab="lineup"|"availability"|"debrief"|"results"|"mvp"|"settings";
const availabilityLabels:Record<Availability,string>={
  unknown:"À confirmer",available:"Disponible",maybe:"Incertain",absent:"Absent",
};
const field="w-full rounded-xl border border-white/15 bg-[#0a1420] px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400 disabled:opacity-50";
const button="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2.5 text-sm font-bold text-white hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-45";
const primary="inline-flex items-center justify-center gap-2 rounded-xl bg-[#facc46] px-4 py-2.5 text-sm font-black text-[#111820] hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-45";
const card="rounded-2xl border border-white/10 bg-[#0d1926] p-4 sm:p-5";
const label="mb-1.5 block text-xs font-bold text-slate-300";
async function requestJson(url:string,options?:RequestInit) {
  const response=await fetch(url,{cache:"no-store",...options});
  const body=await response.json().catch(()=>({error:"Réponse du serveur invalide."}));
  if(!response.ok) throw new Error(body.error??"Une erreur est survenue.");
  return body;
}
const sendJson=(method:string,body:unknown):RequestInit=>({
  method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body),
});
function errorText(e:unknown){return e instanceof Error?e.message:"Une erreur est survenue.";}
const previewKey=(owner:string,roster:string,day:string)=>`atyom-composition-preview:${owner}:${roster}:${day}`;
function mergeSource(current:Composition,source:Composition,replace:boolean):Composition {
  const players=[...current.players], map=new Map<string,string>();
  for(const p of source.players) {
    const existing=players.find(x=>normalizeName(x.name)===normalizeName(p.name));
    if(existing) map.set(p.id,existing.id);
    else if(players.length<100) {players.push(p);map.set(p.id,p.id);}
  }
  const availability={...current.availability};
  for(const [id,status] of Object.entries(source.availability)) {
    const target=map.get(id);if(target) availability[target]=status;
  }
  if(!replace) return {...current,players,availability};
  const assignments:Record<string,string>={};
  for(const [slot,id] of Object.entries(source.assignments)) {
    const target=map.get(id);if(target) assignments[slot]=target;
  }
  const used=new Set(Object.values(assignments));
  const bench=source.bench.flatMap(id=>{const target=map.get(id);return target&&!used.has(target)?[target]:[];}).slice(0,12);
  return {...current,players,availability,formation:source.formation,assignments,bench,
    debrief:{...current.debrief,ratings:{},benchRatings:{},bestSlot:"",bestJustification:""}};
}
function PlayerRating({name,position,value,disabled,onChange}:{
  name:string;position:string;value?:Rating;disabled:boolean;onChange:(patch:Partial<Rating>)=>void;
}) {
  return <div className="grid gap-2 rounded-xl border border-white/10 bg-black/15 p-3 sm:grid-cols-[minmax(120px,1fr)_110px_minmax(0,3fr)] sm:items-start">
    <p className="pt-2 text-sm font-bold"><span className="mr-2 text-xs text-yellow-400">{position}</span>{name}</p>
    <label><span className={label}>Note /10</span><select className={field} disabled={disabled}
      value={value?.rating??""} onChange={e=>onChange({rating:e.target.value===""?null:Number(e.target.value)})}>
      <option value="">À noter</option>{Array.from({length:21},(_,i)=><option key={i} value={i/2}>{(i/2).toFixed(1).replace(".",",")}</option>)}
    </select></label>
    <label><span className={label}>Appréciation</span><textarea className={field} rows={2} maxLength={240}
      disabled={disabled} value={value?.comment??""} onChange={e=>onChange({comment:e.target.value})}/></label>
  </div>;
}
export function CompositionWorkspace() {
  const [rosters,setRosters]=useState<Roster[]>([]);
  const [homePath,setHomePath]=useState("/");
  const [sessions,setSessions]=useState<SessionListItem[]>([]);
  const [confirmations,setConfirmations]=useState<Confirmations>({});
  const [publicationDefault,setPublicationDefault]=useState<Announcement|null>(null);
  const [publicationFeedback,setPublicationFeedback]=useState<{text:string;error:boolean}|null>(null);
  const [lineupDefault,setLineupDefault]=useState<LineupDefault|null>(null);
  const [lineupFeedback,setLineupFeedback]=useState<{text:string;error:boolean}|null>(null);
  const [sessionsError,setSessionsError]=useState("");
  const [sessionActionNotice,setSessionActionNotice]=useState("");
  const [sessionActionError,setSessionActionError]=useState("");
  const [listRevision,setListRevision]=useState(0);
  const [automationRevision,setAutomationRevision]=useState(0);
  const [rosterId,setRosterId]=useState("");
  const [date,setDate]=useState(()=>todayParis());
  const [tab,setTab]=useState<Tab>("lineup");
  const [draft,setDraft]=useState<Composition|null>(null);
  const [saved,setSaved]=useState("");
  const [version,setVersion]=useState(0);
  const [posts,setPosts]=useState<Post[]>([]);
  const [channels,setChannels]=useState<Channel[]>([]);
  const [canWrite,setCanWrite]=useState(false);
  const [canConfigure,setCanConfigure]=useState(false);
  const [botConfigured,setBotConfigured]=useState(false);
  const [discordAvailability,setDiscordAvailability]=useState<DiscordAvailability|null>(null);
  const [discordUpdated,setDiscordUpdated]=useState(false);
  const [availabilityChannel,setAvailabilityChannel]=useState("");
  const [responseLinks,setResponseLinks]=useState<Record<string,string>>({});
  const [previewOwner,setPreviewOwner]=useState("");
  const [previewMode,setPreviewMode]=useState(false);
  const [selectedSlot,setSelectedSlot]=useState("GK");
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [remoteChanged,setRemoteChanged]=useState(false);
  const [manualName,setManualName]=useState("");
  const [manualNumber,setManualNumber]=useState("");
  const [editingGuest,setEditingGuest]=useState<string|null>(null);
  const [guestName,setGuestName]=useState("");
  const [guestNumber,setGuestNumber]=useState("");
  const [search,setSearch]=useState("");
  const [members,setMembers]=useState<Member[]>([]);
  const [benchChoice,setBenchChoice]=useState("");
  const [webhooks,setWebhooks]=useState<Record<PublicationKind,string>>({composition:"",debrief:""});
  const [preview,setPreview]=useState<string|null>(null);
  const [previewKind,setPreviewKind]=useState<PublicationKind>("composition");
  const generation=useRef(0);
  const previewRef=useRef<string|null>(null);
  const roster=rosters.find(r=>r.id===rosterId);
  const dirty=Boolean(draft && JSON.stringify(draft)!==saved);
  const slots=useMemo(()=>compositionFormation(draft?.formation??"")?.slots??[],[draft?.formation]);
  const byId=useMemo(()=>new Map((draft?.players??[]).map(p=>[p.id,p])),[draft?.players]);
  const selectedPlayer=draft?.assignments[selectedSlot]??"";
  const used=new Set([...Object.values(draft?.assignments??{}),...(draft?.bench??[])]);
  const params=useCallback((id=rosterId,day=date)=>"?"+new URLSearchParams({rosterId:id,date:day}),[rosterId,date]);

  useEffect(()=>{
    let active=true;
    void requestJson("/api/composition").then(data=>{
      if(!active)return;
      setHomePath(data.homePath??"/");
      setRosters(data.rosters??[]);setCanWrite(Boolean(data.canWrite));setCanConfigure(Boolean(data.canConfigure));
      setRosterId(data.rosters?.[0]?.id??"");setLoading(false);
    }).catch(e=>{if(active){setError(errorText(e));setLoading(false);}});
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    if(!rosterId) return;
    let active=true;
    queueMicrotask(()=>{if(active)setSessions([]);});
    const refresh=()=>{
      void requestJson("/api/composition/sessions?"+new URLSearchParams({rosterId})).then(r=>{
        if(active){setSessions(r.sessions??[]);setSessionsError("");}
      }).catch(e=>{if(active)setSessionsError(errorText(e));});
    };
    refresh();
    const timer=window.setInterval(refresh,60000);
    return ()=>{active=false;window.clearInterval(timer);};
  },[rosterId,listRevision]);
  function selectDate(day:string) {
    if(day===date) return;
    if(!dirty||window.confirm("Quitter le brouillon non enregistré ?")) setDate(day);
  }
  async function deleteSession(item:SessionListItem) {
    const day=item.date.split("-").reverse().join("/");
    const draftWarning=item.date===date&&dirty?" Les modifications non enregistrées seront perdues.":"";
    if(!window.confirm("Supprimer définitivement la session du "+day+" ?"+
      " La composition, le débrief, les réponses et le sondage MVP seront supprimés du site."+
      " Les messages Discord resteront en place et leurs boutons ne fonctionneront plus."+draftWarning)) return;
    setBusy(true);setSessionActionError("");setSessionActionNotice("");
    try {
      await requestJson("/api/composition/sessions",sendJson("DELETE",{rosterId,date:item.date,version:item.version}));
      const remaining=sessions.filter(s=>s.date!==item.date);
      setSessions(remaining);setListRevision(n=>n+1);
      if(item.date===date) {
        if(remaining.length) setDate(remaining[0].date);
        else await load();
      }
      setSessionActionNotice("Session du "+day+" supprimée.");
    } catch(e) {
      setSessionActionError(errorText(e));setListRevision(n=>n+1);
    } finally {setBusy(false);}
  }
  const load=useCallback(async()=>{
    if(!rosterId||!date)return;
    const token=++generation.current;
    setLoading(true);setError("");setMessage("");setRemoteChanged(false);setDraft(null);
    setMembers([]);setSearch("");setManualName("");setManualNumber("");setBenchChoice("");setEditingGuest(null);
    setDiscordAvailability(null);setDiscordUpdated(false);setResponseLinks({});setConfirmations({});setPublicationDefault(null);setPublicationFeedback(null);
    setLineupDefault(null);setLineupFeedback(null);
    try {
      const result=await requestJson("/api/composition"+params()) as SessionResponse;
      if(token!==generation.current)return;
      let data=result.data, loadedVersion=result.version, restoredPreview=false;
      setPreviewMode(Boolean(result.previewMode));setPreviewOwner(result.previewOwner??"");
      if(result.previewMode&&result.previewOwner) {
        try {
          const stored=sessionStorage.getItem(previewKey(result.previewOwner,rosterId,date));
          const parsed=stored?JSON.parse(stored):null, restored=validateComposition(parsed?.data);
          if(restored&&Number.isSafeInteger(parsed.version)&&parsed.version>0) {data=restored;loadedVersion=parsed.version;restoredPreview=true;}
        } catch { /* Le navigateur peut bloquer le stockage de session. */ }
      }
      setDraft(data);setSaved(result.needsSave?"":JSON.stringify(data));setVersion(loadedVersion);
      setPosts(result.posts??[]);setChannels(result.channels??[]);
      setDiscordAvailability(result.discordAvailability??null);setConfirmations(result.confirmations??{});
      setPublicationDefault(result.publicationDefault??null);
      setLineupDefault(result.lineupDefault??null);
      if(result.lineupDefaultWarning) setLineupFeedback({text:result.lineupDefaultWarning,error:true});
      else if(result.lineupDefaultApplied&&!restoredPreview) setLineupFeedback({text:"Composition par défaut appliquée à cette nouvelle session.",error:false});
      setCanWrite(result.canWrite);setCanConfigure(result.canConfigure);setBotConfigured(result.botConfigured);
      setSelectedSlot("GK");
    } catch(e){if(token===generation.current)setError(errorText(e));}
    finally{if(token===generation.current)setLoading(false);}
  },[rosterId,date,params]);
  useEffect(()=>{
    let active=true;
    const counter=generation;
    queueMicrotask(()=>{if(active)void load();});
    return ()=>{active=false;counter.current++;};
  },[load]);
  useEffect(()=>{
    if(previewMode||!rosterId||!draft||loading||busy)return;
    let active=true;
    const timer=window.setInterval(()=>{
      void requestJson("/api/composition"+params()).then((r:SessionResponse)=>{
        if(!active)return;
        const responsesChanged=r.discordAvailability?.revision!==discordAvailability?.revision;
        if(r.discordAvailability) setDiscordAvailability(r.discordAvailability);
        setConfirmations(r.confirmations??{});
        if(r.publicationDefault) setPublicationDefault(r.publicationDefault);
        setLineupDefault(r.lineupDefault??null);
        if(r.version===version&&!responsesChanged)return;
        if(dirty){
          if(r.version!==version) setRemoteChanged(true);
          if(responsesChanged) setDiscordUpdated(true);
          return;
        }
        setDraft(r.data);setSaved(r.needsSave?"":JSON.stringify(r.data));setVersion(r.version);setPosts(r.posts??[]);
        setChannels(r.channels??[]);setRemoteChanged(false);
        setMessage(responsesChanged?"Les disponibilités Discord ont été actualisées. Enregistre la session pour les conserver.":"La session a été actualisée.");
      }).catch(()=>{});
    },20000);
    return ()=>{active=false;window.clearInterval(timer);};
  },[rosterId,draft,loading,busy,params,version,dirty,previewMode,discordAvailability]);
  useEffect(()=>()=>{if(previewRef.current)URL.revokeObjectURL(previewRef.current);},[]);
  function change(fn:(old:Composition)=>Composition) {
    if(!canWrite)return;
    setDraft(old=>old?fn(old):old);setMessage("");setError("");
  }
  function choose(slot:string,id:string) {
    change(old=>{
      const previous=old.assignments[slot]??"", assignments={...old.assignments}, bench=[...old.bench];
      if(id && Object.entries(assignments).some(([s,p])=>s!==slot&&p===id))return old;
      if(id)assignments[slot]=id;else delete assignments[slot];
      const at=bench.indexOf(id);
      if(at>=0){if(previous)bench[at]=previous;else bench.splice(at,1);}
      const ratings={...old.debrief.ratings};delete ratings[slot];
      const benchRatings={...old.debrief.benchRatings};delete benchRatings[id];delete benchRatings[previous];
      return {...old,assignments,bench,debrief:{...old.debrief,ratings,benchRatings,
        bestSlot:old.debrief.bestSlot===slot?"":old.debrief.bestSlot,
        bestJustification:old.debrief.bestSlot===slot?"":old.debrief.bestJustification}};
    });
    setSelectedSlot(slot);
  }
  function changeFormation(name:string) {
    change(old=>{
      const next=compositionFormation(name);if(!next)return old;
      const valid=new Set(next.slots.map(s=>s.slot));
      const assignments:Record<string,string>={}, removed:string[]=[];
      for(const [slot,id] of Object.entries(old.assignments)) {
        if(valid.has(slot))assignments[slot]=id;else removed.push(id);
      }
      return {...old,formation:name,assignments,bench:[...old.bench,...removed].slice(0,12),
        debrief:{...old.debrief,ratings:{},benchRatings:{},bestSlot:"",bestJustification:""}};
    });
    setSelectedSlot("GK");
  }
  function addPlayer(name:string,number:number|null,discordId?:string) {
    const clean=name.trim();
    if(clean.length<2||clean.length>40){setError("Le nom doit contenir 2 à 40 caractères.");return;}
    if(number!==null&&(!Number.isInteger(number)||number<1||number>99)){setError("Le numéro doit être compris entre 1 et 99.");return;}
    if(!draft)return;
    const existing=draft.players.find(p=>(discordId&&p.discordId===discordId)||normalizeName(p.name)===normalizeName(clean));
    if(existing){
      if(discordId&&!existing.discordId)change(old=>({...old,players:old.players.map(p=>p.id===existing.id?{...p,discordId}:p)}));
      else setMessage("Ce joueur est déjà dans l’effectif.");
      return;
    }
    if(draft.players.length>=100){setError("L’effectif est limité à 100 joueurs.");return;}
    const player:CompositionPlayer={id:"manual:"+crypto.randomUUID(),name:clean,number,...(discordId?{discordId}:{})};
    change(old=>({...old,players:[...old.players,player]}));
    setMessage(clean+" ajouté à l’effectif.");
  }
  function saveGuestEdit() {
    if(!editingGuest||!draft)return;
    const name=guestName.trim(), number=guestNumber?Number(guestNumber):null;
    if(name.length<2||name.length>40||draft.players.some(p=>p.id!==editingGuest&&normalizeName(p.name)===normalizeName(name))) {
      setError("Choisissez un nom de 2 à 40 caractères, différent des autres joueurs.");return;
    }
    if(number!==null&&(!Number.isInteger(number)||number<1||number>99)) {
      setError("Le numéro doit être compris entre 1 et 99.");return;
    }
    change(old=>({...old,players:old.players.map(p=>p.id===editingGuest?{...p,name,number}:p)}));
    setEditingGuest(null);setMessage("Invité modifié dans le brouillon.");
  }
  async function removeGuest(id:string) {
    if(used.has(id)) {setError("Retirez d’abord ce joueur de la composition et du banc.");return;}
    if(!window.confirm("Retirer cet invité de la liste réutilisable ? Les anciennes sessions restent conservées."))return;
    setBusy(true);setError("");setMessage("");
    try {
      if(!previewMode) await requestJson("/api/composition/players",sendJson("DELETE",{rosterId,playerId:id}));
      change(old=>{
        const availability={...old.availability};delete availability[id];
        return {...old,players:old.players.filter(p=>p.id!==id),availability};
      });
      if(editingGuest===id)setEditingGuest(null);
      setMessage("Invité retiré de la liste. Enregistrez le brouillon pour actualiser cette session.");
    } catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  async function importSource(replace:boolean) {
    if(replace && !window.confirm("Remplacer la composition du brouillon par la composition existante ?"))return;
    setBusy(true);setError("");setMessage("");
    try {
      const r=await requestJson("/api/composition"+params()+"&source=1") as SessionResponse;
      change(old=>mergeSource(old,r.data,replace));setMessage("Effectif et disponibilités importés dans le brouillon.");
    } catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  async function save(override?:Composition) {
    const next=override??draft;
    if(!next||!canWrite)return;
    if(!validateAnnouncement(announcementOf(next))) {
      setError("Vérifie le texte de publication, les heures et la limite de 2 000 caractères sur Discord.");return;
    }
    if(!validateDebriefMessageTemplate(debriefMessageTemplateOf(next.debrief))) {
      setError("Renseigne un message de débrief valide de 2 000 caractères maximum sur Discord.");return;
    }
    setBusy(true);setError("");setMessage("");
    try{
      if(previewMode) {
        if(!previewOwner) throw new Error("Session de test indisponible.");
        const valid=validateComposition(next);
        if(!valid) throw new Error("Composition invalide. Vérifie les joueurs, postes et notes.");
        sessionStorage.setItem(previewKey(previewOwner,rosterId,date),JSON.stringify({data:valid,version:version+1}));
        setVersion(version+1);setSaved(JSON.stringify(next));
        setMessage("Brouillon enregistré dans cet onglet pour le test.");return;
      }
      const r=await requestJson("/api/composition",sendJson("PUT",{rosterId,date,version,data:next}));
      if(override)setDraft(next);
      setVersion(r.version);setSaved(JSON.stringify(next));setPosts(r.posts??[]);setRemoteChanged(false);setListRevision(n=>n+1);
      if(r.warnings?.length)setError("Session enregistrée. "+r.warnings.join(" · "));
      else setMessage("Session enregistrée. La composition publiée est actualisée si nécessaire.");
    } catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  async function replaceSuggested(slot:string,id:string) {
    if(!draft||!canWrite||dirty||busy||remoteChanged||discordUpdated||previewMode)return;
    const player=byId.get(id);
    if(!player||!window.confirm("Remplacer le titulaire du poste "+slot+" par "+player.name+" et actualiser la composition publiée ?"))return;
    setBusy(true);setError("");setMessage("");
    try {
      const current=await requestJson("/api/composition/replacements"+params());
      if(!current.enabled||!current.suggestions?.[slot]?.some((p:{id:string})=>p.id===id))
        throw new Error("Cette suggestion a changé. Recharge les disponibilités.");
      const next=replaceStarter(draft,slot,id);
      if(!next)throw new Error("Remplacement invalide.");
      setSelectedSlot(slot);
      await save(next);
    } catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  async function publish(kind:PublicationKind) {
    if(!draft||dirty||!version||!canWrite)return;
    setBusy(true);setError("");setMessage("");
    try{
      const published=await requestJson("/api/composition/publish",sendJson("POST",{rosterId,date,kind,version}));
      const r=await requestJson("/api/composition"+params()) as SessionResponse;
      setPosts(r.posts??[]);setListRevision(n=>n+1);setMessage((kind==="composition"?"Composition":"Débrief")+" publié sur Discord."+
        (published.previousMessageRetained?" L’ancienne publication est conservée dans son salon.":""));
    } catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  async function openPreview(kind:PublicationKind) {
    if(!draft)return;
    setBusy(true);setError("");
    try {
      const response=canWrite||previewMode
        ?await fetch("/api/composition/preview",{...sendJson("POST",{rosterId,date,kind,data:draft}),cache:"no-store"})
        :await fetch("/api/composition/image"+params()+"&kind="+kind,{cache:"no-store"});
      if(!response.ok){const b=await response.json().catch(()=>({}));throw new Error(b.error??"Aperçu indisponible.");}
      const url=URL.createObjectURL(await response.blob());
      if(previewRef.current)URL.revokeObjectURL(previewRef.current);
      previewRef.current=url;setPreviewKind(kind);setPreview(url);
    } catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  function closePreview(){
    if(previewRef.current)URL.revokeObjectURL(previewRef.current);
    previewRef.current=null;setPreview(null);
  }
  async function findMembers(e:React.FormEvent) {
    e.preventDefault();setBusy(true);setError("");setMembers([]);
    try{const r=await requestJson("/api/composition/members?"+new URLSearchParams({rosterId,q:search.trim()}));setMembers(r.members??[]);}
    catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  async function configure(kind:PublicationKind) {
    setBusy(true);setError("");setMessage("");
    try{
      await requestJson("/api/composition/settings",sendJson("POST",{rosterId,kind,webhook:webhooks[kind]}));
      setWebhooks(old=>({...old,[kind]:""}));
      const r=await requestJson("/api/composition"+params()) as SessionResponse;
      setChannels(r.channels??[]);setBotConfigured(r.botConfigured);setMessage("Salon Discord configuré.");
    }catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  async function configureAvailability() {
    setBusy(true);setError("");setMessage("");
    try {
      await requestJson("/api/composition/availability/config",sendJson("POST",{rosterId,channelId:availabilityChannel.trim()}));
      const r=await requestJson("/api/composition"+params()) as SessionResponse;
      setDiscordAvailability(r.discordAvailability??null);setAvailabilityChannel("");
      setMessage("Salon Disponibilités configuré.");
    } catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  async function publishAvailability() {
    setBusy(true);setError("");setMessage("");
    try {
      await requestJson("/api/composition/availability/publish",sendJson("POST",{rosterId,date,version}));
      const r=await requestJson("/api/composition"+params()) as SessionResponse;
      setDiscordAvailability(r.discordAvailability??null);setListRevision(n=>n+1);setMessage("Collecte des disponibilités publiée dans Discord.");
    } catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  function associateResponse(id:string) {
    const response=discordAvailability?.responses.find(r=>r.discordId===id);
    if(!response||!draft)return;
    const matching=draft.players.find(p=>normalizeName(p.name)===normalizeName(response.name));
    const choice=responseLinks[id]??matching?.id??"__new";
    if(choice==="__new"&&matching){setError("Associe ce compte au joueur existant portant ce nom.");return;}
    const target=choice==="__new"?"manual:"+crypto.randomUUID():choice;
    const selected=draft.players.find(p=>p.id===target);
    if((choice!=="__new"&&(!selected||selected.discordId))||draft.players.length>=100&&choice==="__new"){
      setError("Ce joueur ne peut pas être associé.");return;
    }
    change(old=>({...old,players:choice==="__new"
      ?[...old.players,{id:target,name:response.name,number:null,discordId:id}]
      :old.players.map(p=>p.id===target?{...p,discordId:id}:p),
      availability:{...old.availability,[target]:response.status}}));
    setMessage("Compte Discord associé. Enregistre la session pour conserver le lien.");
  }
  function mergeDiscordResponses() {
    if(!discordAvailability)return;
    change(old=>{
      const availability={...old.availability};
      for(const response of discordAvailability.responses) {
        const player=old.players.find(p=>p.discordId===response.discordId);
        if(player) availability[player.id]=response.status;
      }
      return {...old,availability};
    });
    setDiscordUpdated(false);setMessage("Réponses des joueurs associés intégrées au brouillon.");
  }
  function editDebrief(fieldName:"summary"|"staff"|"strengths"|"improvements"|"bestJustification"|"discordMessageTemplate",value:string) {
    change(old=>({...old,debrief:{...old.debrief,[fieldName]:value}}));
  }
  function editAnnouncement<K extends keyof Announcement>(key:K,value:Announcement[K]) {
    setPublicationFeedback(null);
    change(old=>({...old,announcement:{...announcementOf(old),[key]:value}}));
  }
  async function saveLineupDefault() {
    if(!draft||!canWrite||previewMode)return;
    const lineup=validateLineupDefault(draft);
    if(!lineup){setLineupFeedback({text:"Complète les 11 postes avant d’enregistrer le modèle.",error:true});return;}
    if(lineupDefault&&!window.confirm("Remplacer la composition par défaut de cette équipe ?"))return;
    setBusy(true);setLineupFeedback(null);
    try {
      const r=await requestJson("/api/composition/lineup-default",sendJson("POST",{rosterId,lineup}));
      setLineupDefault(r.lineup);setLineupFeedback({text:"Composition enregistrée par défaut pour cette équipe.",error:false});
    } catch(e){setLineupFeedback({text:errorText(e),error:true});}finally{setBusy(false);}
  }
  function applyLineupModel() {
    if(!draft||!lineupDefault||!canWrite)return;
    const result=applyStoredLineup(draft,lineupDefault);
    if(result.error){setLineupFeedback({text:result.error,error:true});return;}
    if(!window.confirm("Remplacer le onze et le banc du brouillon par la composition par défaut ? Les notes des postes modifiés seront retirées du brouillon."))return;
    change(()=>result.data);
    setLineupFeedback({text:"Composition par défaut appliquée. Enregistre la session pour la conserver.",error:false});
  }
  async function removeLineupDefault() {
    if(!lineupDefault||!canWrite||previewMode)return;
    if(!window.confirm("Retirer la composition par défaut de cette équipe ? Les sessions existantes resteront inchangées."))return;
    setBusy(true);setLineupFeedback(null);
    try {
      await requestJson("/api/composition/lineup-default",sendJson("DELETE",{rosterId}));
      setLineupDefault(null);setLineupFeedback({text:"Composition par défaut retirée.",error:false});
    } catch(e){setLineupFeedback({text:errorText(e),error:true});}finally{setBusy(false);}
  }
  async function savePublicationDefault() {
    if(!draft||!canWrite||previewMode)return;
    const announcement=validateAnnouncement(announcementOf(draft));
    if(!announcement){setPublicationFeedback({text:"Vérifie le texte et les paramètres avant d’enregistrer le modèle.",error:true});return;}
    setBusy(true);setError("");setMessage("");setPublicationFeedback(null);
    try {
      const r=await requestJson("/api/composition/publication-default",sendJson("POST",{rosterId,announcement}));
      setPublicationDefault(r.announcement);setPublicationFeedback({text:"Modèle enregistré pour les prochaines compositions de cette équipe.",error:false});
    } catch(e){setPublicationFeedback({text:errorText(e),error:true});}finally{setBusy(false);}
  }
  function applyPublicationDefault() {
    if(!publicationDefault||!canWrite)return;
    if(!window.confirm("Remplacer le texte et les paramètres de publication de cette session par le modèle de l’équipe ?"))return;
    change(old=>({...old,announcement:publicationDefault}));
    setPublicationFeedback({text:"Modèle appliqué au brouillon. Enregistre la session pour le conserver.",error:false});
  }
  function editRating(slot:string,patch:{rating?:number|null;comment?:string}) {
    change(old=>({...old,debrief:{...old.debrief,ratings:{...old.debrief.ratings,
      [slot]:{rating:old.debrief.ratings[slot]?.rating??null,comment:old.debrief.ratings[slot]?.comment??"",...patch}}}}));
  }
  function editBenchRating(id:string,patch:Partial<Rating>) {
    change(old=>({...old,debrief:{...old.debrief,benchRatings:{...old.debrief.benchRatings,
      [id]:{rating:old.debrief.benchRatings?.[id]?.rating??null,comment:old.debrief.benchRatings?.[id]?.comment??"",...patch}}}}));
  }
  const validCount=slots.filter(s=>draft?.assignments[s.slot]).length;
  function publicationActions(kind:PublicationKind) {
    const post=posts.find(p=>p.kind===kind);
    const configured=channels.some(c=>c.kind===kind);
    return <div className="flex flex-wrap items-center gap-2">
      <button className={button} disabled={busy||!draft||(!canWrite&&version===0)} onClick={()=>void openPreview(kind)}><Eye size={16}/> Aperçu PNG</button>
      {canWrite&&!previewMode&&<button className={primary} disabled={busy||dirty||version===0||!configured||validCount!==11||(kind==="debrief"&&!draft?.debrief.summary.trim())}
        onClick={()=>void publish(kind)}><Send size={16}/>{post?.message_id?"Actualiser Discord":"Publier sur Discord"}</button>}
      <span className="text-xs text-slate-400">{previewMode?"Publication Discord désactivée en test":!configured?"Salon à configurer":post?.message_id?
        (post.last_error||post.synced_version!==version?"Synchronisation à vérifier":"Publié sur Discord"):"Pas encore publié"}</span>
    </div>;
  }
  return <main className="min-h-screen bg-[#07111b] px-3 py-5 text-white sm:px-7 lg:px-10">
    <div className="mx-auto max-w-7xl space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div><p className="text-xs font-black uppercase tracking-[.22em] text-[#facc46]">ATYOM · Espace équipe</p>
          <h1 className="mt-1 text-2xl font-black sm:text-4xl">Composition & débrief</h1>
          <p className="mt-1 text-sm text-slate-400">Préparez le onze, les disponibilités et le bilan de la session.</p></div>
        <div className="flex flex-wrap gap-2">
          <Link href={homePath} className={button} onClick={e=>{if(dirty&&!window.confirm("Quitter le brouillon non enregistré ?"))e.preventDefault();}}><Home size={16}/> Accueil</Link>
          <form action="/api/logout" method="post" onSubmit={e=>{if(dirty&&!window.confirm("Quitter le brouillon non enregistré ?"))e.preventDefault();}}>
            <button className={button}><LogOut size={16}/> Déconnexion</button></form>
        </div>
      </header>
      <section className={card}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto] lg:items-end">
          <label><span className={label}>Équipe</span><select className={field} value={rosterId} disabled={busy||!rosters.length}
            onChange={e=>{if(!dirty||window.confirm("Quitter le brouillon non enregistré ?"))setRosterId(e.target.value);}}>
            {!rosters.length&&<option value="">Aucune équipe autorisée</option>}
            {rosters.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
          <SessionCalendar date={date} sessions={sessions} disabled={busy} onChange={selectDate}/>
          <div className="flex gap-2">
            <button type="button" className={button} disabled={busy||loading||!rosterId}
              onClick={()=>{if(!dirty||window.confirm("Abandonner les modifications non enregistrées ?"))void load();}}><RefreshCw size={16}/> Recharger</button>
            {canWrite&&<button type="button" className={primary} disabled={busy||loading||!draft||(!dirty&&version>0)||remoteChanged||discordUpdated} onClick={()=>void save()}>
              <Save size={16}/> Enregistrer</button>}
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500">{dirty?"Brouillon non enregistré":version?"Session enregistrée":rosterId?"Session à enregistrer":"Sélectionnez une équipe"}</p>
      </section>
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-black">Sessions enregistrées</h2>
          <button type="button" className={button} disabled={!rosterId} onClick={()=>setListRevision(n=>n+1)}><RefreshCw size={15}/> Actualiser</button>
        </div>
        <p className="mt-1 text-xs text-slate-400">Sélectionnez une session pour l’ouvrir. Les compteurs regroupent les disponibilités enregistrées et les réponses Discord.</p>
        {sessionsError&&<p role="alert" className="mt-2 text-sm text-rose-300">{sessionsError}</p>}
        {sessionActionError&&<p role="alert" className="mt-2 text-sm text-rose-300">{sessionActionError}</p>}
        {sessionActionNotice&&<p role="status" className="mt-2 text-sm text-emerald-300">{sessionActionNotice}</p>}
        {!sessions.length&&!sessionsError&&<p className="mt-3 text-sm text-slate-400">Aucune session enregistrée pour cette équipe.</p>}
        <div className="mt-3 grid max-h-80 gap-2 overflow-auto sm:grid-cols-2 xl:grid-cols-3">
          {sessions.map(item=><div key={item.date}
            className={"rounded-xl border "+(item.date===date?"border-yellow-400 bg-yellow-400/10":"border-white/10 bg-black/15")}>
            <button type="button" disabled={busy} onClick={()=>selectDate(item.date)}
            aria-pressed={item.date===date}
            className="w-full rounded-xl p-3 text-left hover:bg-white/10">
            <span className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm">{item.date.split("-").reverse().join("/")}</strong>
              <span className={"rounded-full px-2 py-1 text-[10px] font-bold "+(item.compositionPublished?"bg-emerald-500/20 text-emerald-300":"bg-sky-500/15 text-sky-300")}>
                {item.compositionPublished?"Compo publiée":"Enregistrée"}</span>
            </span>
            <span className="mt-2 flex flex-wrap gap-2 text-xs font-bold">
              <span className="text-emerald-300">✓ {item.counts.available} dispo</span>
              <span className="text-rose-300">✕ {item.counts.absent} absent</span>
              <span className="text-amber-300">? {item.counts.maybe} incertain</span>
            </span>
            <span className="mt-1 block text-xs text-slate-400">{item.formation}{item.debriefPublished?" · Débrief publié":""}{item.availabilityPublished?" · Collecte Discord":""}{item.mvpPublished?" · MVP publié":""}</span>
            </button>
            {canWrite&&!previewMode&&<div className="px-3 pb-3">
              <button type="button" disabled={busy||loading} onClick={()=>void deleteSession(item)}
                aria-label={"Supprimer la session du "+item.date.split("-").reverse().join("/")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 px-2.5 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/15 disabled:opacity-45">
                <Trash2 size={14}/> Supprimer
              </button>
            </div>}
          </div>)}
        </div>
      </section>
      {remoteChanged&&<p role="alert" className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-3 text-sm text-amber-200">
        Cette session a été modifiée ailleurs. Rechargez-la pour éviter d’écraser les changements.</p>}
      {discordUpdated&&<div role="alert" className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-3 text-sm text-amber-200">
        De nouvelles disponibilités Discord sont arrivées. <button className="ml-2 underline" onClick={()=>setTab("availability")}>Les intégrer</button></div>}
      {error&&<p role="alert" className="rounded-xl border border-rose-400/40 bg-rose-400/10 p-3 text-sm text-rose-200">{error}</p>}
      {previewMode&&<p role="status" className="rounded-xl border border-sky-400/30 bg-sky-400/10 p-3 text-sm text-sky-200">
        Mode test. Les brouillons sont conservés dans cet onglet. Aucun envoi Discord ni modification de la base de production.</p>}
      {message&&<p role="status" className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3 text-sm text-emerald-200">{message}</p>}
      {loading&&<p className={card}>Chargement de la session…</p>}
      {!loading&&draft&&roster&&<>
        <nav className="flex flex-wrap gap-2" aria-label="Sections de la session">
          {([["lineup","Composition",Shirt],["availability","Disponibilités",Users],["debrief","Débrief",ClipboardList],["results","Résultats",ListOrdered],["mvp","MVP",Trophy],
            ...(canConfigure?[["settings","Salons Discord",Settings2] as const]:[])] as const).map(([id,title,Icon])=>
            <button key={id} type="button" aria-current={tab===id?"page":undefined} onClick={()=>setTab(id)}
              className={tab===id?primary:button}><Icon size={16}/>{title}</button>)}
        </nav>
        {tab==="lineup"&&<>
          <div className={card}>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <label className="min-w-40"><span className={label}>Dispositif</span>
                <select className={field} disabled={!canWrite||busy} value={draft.formation} onChange={e=>changeFormation(e.target.value)}>
                  {COMPOSITION_FORMATIONS.map(f=><option key={f.name} value={f.name}>{f.name}</option>)}</select></label>
              <span className="text-sm font-bold text-[#facc46]">{validCount} / 11 titulaires</span>
            </div>
          </div>
          <section className={card}>
            <h2 className="text-lg font-black">Composition par défaut</h2>
            <p className="mt-1 text-sm text-slate-400">
              {lineupDefault?"Modèle de l’équipe · "+lineupDefault.formation+" · "+lineupDefault.bench.length+" remplaçant(s).":
                "Enregistre le dispositif, les 11 titulaires et le banc pour les prochaines sessions de cette équipe."}
            </p>
            <p className="mt-1 text-xs text-slate-400">Le modèle est appliqué aux nouvelles sessions. Les disponibilités, confirmations et débriefs restent propres à chaque date.</p>
            {canWrite&&<div className="mt-3 flex flex-wrap gap-2">
              {!previewMode&&<button type="button" className={primary} disabled={busy||validCount!==11}
                onClick={()=>void saveLineupDefault()}><Save size={16}/> Enregistrer comme composition par défaut</button>}
              <button type="button" className={button} disabled={busy||!lineupDefault}
                onClick={applyLineupModel}><RefreshCw size={16}/> Appliquer la composition par défaut</button>
              {lineupDefault&&!previewMode&&<button type="button" className={button+" text-rose-300"} disabled={busy}
                onClick={()=>void removeLineupDefault()}><Trash2 size={16}/> Retirer le modèle</button>}
            </div>}
            {canWrite&&!previewMode&&validCount!==11&&<p className="mt-2 text-xs text-slate-400">Complète les 11 postes pour enregistrer un modèle.</p>}
            {lineupFeedback&&<p role="status" className={"mt-3 text-sm "+(lineupFeedback.error?"text-rose-300":"text-emerald-300")}>{lineupFeedback.text}</p>}
          </section>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(300px,.8fr)]">
            <TacticalPitch rosterName={roster.id==="gx-nova-legacy"?"AY NOVA":roster.name} formation={draft.formation}
              nova={roster.id==="gx-nova-legacy"} logoUrl={roster.id==="gx-nova-legacy"?"/branding/ay-nova.webp":null}
              theme={roster.id==="gx-nova-legacy"?{primary:"#9b69ff",secondary:"#56d6ff"}:{primary:roster.primary,secondary:roster.secondary}}
              spots={slots.map(s=>({...s,name:byId.get(draft.assignments[s.slot])?.name,number:byId.get(draft.assignments[s.slot])?.number,
                confirmation:confirmations[draft.assignments[s.slot]]}))}
              selectedSlot={selectedSlot} onSelect={setSelectedSlot}/>
            <div className="space-y-4">
              <section className={card}>
                <h2 className="text-lg font-black">Choisir un joueur</h2>
                <p className="mt-1 text-xs text-slate-400">Sélectionnez un poste sur le terrain ou dans la liste.</p>
                <label className="mt-4 block"><span className={label}>Poste</span><select className={field} value={selectedSlot}
                  onChange={e=>setSelectedSlot(e.target.value)}>{slots.map(s=><option key={s.slot} value={s.slot}>
                    {s.slot} · {byId.get(draft.assignments[s.slot])?.name??"Libre"}</option>)}</select></label>
                <label className="mt-3 block"><span className={label}>Joueur du poste {selectedSlot}</span>
                  <select className={field} disabled={!canWrite||busy} value={selectedPlayer} onChange={e=>choose(selectedSlot,e.target.value)}>
                    <option value="">Poste libre</option>
                    {draft.players.map(p=><option key={p.id} value={p.id}
                      disabled={Object.entries(draft.assignments).some(([s,id])=>s!==selectedSlot&&id===p.id)}>
                      {p.name}{p.number?" · #"+p.number:""} · {availabilityLabels[draft.availability[p.id]??"unknown"]}</option>)}
                  </select></label>
              </section>
              <section className={card}>
                <h2 className="text-lg font-black">Remplaçants</h2>
                {canWrite&&<div className="mt-3 flex gap-2"><select className={field} value={benchChoice} onChange={e=>setBenchChoice(e.target.value)}>
                  <option value="">Choisir un joueur</option>{draft.players.filter(p=>!used.has(p.id)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
                  <button className={button} disabled={!benchChoice||draft.bench.length>=12||busy} onClick={()=>{
                    if(!used.has(benchChoice))change(old=>({...old,bench:[...old.bench,benchChoice]}));setBenchChoice("");
                  }}>Ajouter</button></div>}
                <ul className="mt-3 space-y-2">{draft.bench.map(id=><li key={id} className="flex items-center justify-between rounded-lg bg-black/20 px-3 py-2 text-sm">
                  {byId.get(id)?.name??"Joueur"}{canWrite&&<button className="text-xs text-rose-300" onClick={()=>change(old=>{
                    const benchRatings={...old.debrief.benchRatings};delete benchRatings[id];
                    return {...old,bench:old.bench.filter(x=>x!==id),debrief:{...old.debrief,benchRatings}};
                  })}>Retirer</button>}</li>)}</ul>
              </section>
              <section className={card}><h2 className="text-lg font-black">Publication Compo</h2>
                <div className="mt-3">{publicationActions("composition")}</div></section>
            </div>
          </div>
          <PresenceLinks key={rosterId+":"+date} rosterId={rosterId} date={date} data={draft} confirmations={confirmations}
            canWrite={canWrite} botReady={botConfigured&&!previewMode} onLink={(id,member)=>{
              if(draft.players.some(p=>p.discordId===member.id&&p.id!==id)) {setError("Ce compte est déjà associé.");return;}
              change(old=>({...old,players:old.players.map(p=>p.id===id?{...p,discordId:member.id}:p)}));
              setMessage("Compte associé. Enregistre la session pour activer la confirmation.");
            }}/>
          {canWrite&&!previewMode&&<ReplacementSuggestions key={rosterId+":"+date+":"+automationRevision} rosterId={rosterId} date={date}
            version={version} data={draft} confirmations={confirmations} disabled={busy||dirty||remoteChanged||discordUpdated}
            onReplace={(slot,id)=>void replaceSuggested(slot,id)}/>}
          <AutomationSettings key={rosterId} rosterId={rosterId} canWrite={canWrite} previewMode={previewMode}
            onSaved={()=>setAutomationRevision(n=>n+1)}/>
          <section className={card}>
            <h2 className="text-xl font-black text-[#b9a2ff]">Message de publication</h2>
            <p className="mt-1 text-sm text-slate-400">Ces informations accompagnent l’affiche dans le salon Compo.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <label><span className={label}>Heure du rendez-vous</span><input type="time" className={field} disabled={!canWrite||busy}
                value={announcementOf(draft).meetingTime} onChange={e=>editAnnouncement("meetingTime",e.target.value)}/></label>
              <label><span className={label}>Limite de confirmation</span><input type="time" className={field} disabled={!canWrite||busy}
                value={announcementOf(draft).deadlineTime} onChange={e=>editAnnouncement("deadlineTime",e.target.value)}/></label>
              <label><span className={label}>Compétition</span><input className={field} maxLength={40} disabled={!canWrite||busy}
                value={announcementOf(draft).competition} onChange={e=>editAnnouncement("competition",e.target.value)}/></label>
            </div>
            <label className="mt-3 block"><span className={label}>Lien des consignes Discord</span>
              <input className={field} disabled={!canWrite||busy} value={announcementOf(draft).instructionsUrl}
                onChange={e=>editAnnouncement("instructionsUrl",e.target.value.trim())}/></label>
            <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={announcementOf(draft).mentionEveryone}
              disabled={!canWrite||busy} onChange={e=>editAnnouncement("mentionEveryone",e.target.checked)}/> Mentionner @everyone à la première publication</label>
            <label className="mt-4 block"><span className={label}>Texte du message Discord</span>
              <textarea className={field+" min-h-64 resize-y font-mono"} rows={12} maxLength={2000}
                disabled={!canWrite||busy} value={messageTemplateOf(announcementOf(draft))}
                onChange={e=>editAnnouncement("messageTemplate",e.target.value)}/></label>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Tu peux modifier librement le texte. Les variables <code>{"{date}"}</code>, <code>{"{heure_rdv}"}</code>,{" "}
              <code>{"{heure_limite}"}</code>, <code>{"{competition}"}</code>, <code>{"{formation}"}</code> et{" "}
              <code>{"{consignes}"}</code> seront remplacées à chaque publication.{" "}
              <code>{"{lien_consignes}"}</code> insère uniquement le lien. @everyone est ajouté selon la case ci-dessus.
            </p>
            <p className="mt-1 text-xs text-slate-400">{formatAnnouncement(date,draft.formation,announcementOf(draft)).length} / 2 000 caractères après remplacement</p>
            {!validateAnnouncement(announcementOf(draft))&&<p role="alert" className="mt-2 text-sm text-rose-300">
              Vérifie les paramètres et le texte. Le message Discord doit contenir au maximum 2 000 caractères après remplacement des variables.</p>}
            {canWrite&&<div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className={button} disabled={busy||!publicationDefault}
                onClick={applyPublicationDefault}><RefreshCw size={16}/> Appliquer le modèle de l’équipe</button>
              {!previewMode&&<button type="button" className={primary}
                disabled={busy||!validateAnnouncement(announcementOf(draft))}
                onClick={()=>void savePublicationDefault()}><Save size={16}/> Enregistrer comme modèle de l’équipe</button>}
            </div>}
            <p className="mt-2 text-xs text-slate-400">Le modèle conserve le texte, les heures, la compétition, le lien et la mention pour les nouvelles sessions de cette équipe.</p>
            {publicationFeedback&&<p role={publicationFeedback.error?"alert":"status"}
              className={"mt-2 text-sm "+(publicationFeedback.error?"text-rose-300":"text-emerald-300")}>{publicationFeedback.text}</p>}
            <details className="mt-4 rounded-xl border border-white/10 bg-black/20 p-3">
              <summary className="cursor-pointer text-sm font-bold">Aperçu du texte Discord</summary>
              <pre className="mt-3 whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-slate-200">{formatAnnouncement(date,draft.formation,announcementOf(draft))}</pre>
            </details>
          </section>
        </>}
        {tab==="availability"&&<div className="space-y-4">
          <section className={card}>
            <h2 className="text-xl font-black text-[#b9a2ff]">Disponibilités Discord</h2>
            <p className="mt-1 text-sm text-slate-400">Publiez une collecte avec les boutons Disponible, Incertain et Absent. Les joueurs répondent avec leur compte Discord.</p>
            {previewMode?<p className="mt-3 text-sm text-sky-200">En test, vous pouvez gérer les statuts manuellement. La collecte réelle sera disponible après configuration du bot et du salon.</p>:<>
              {!discordAvailability?.botReady&&<p className="mt-3 text-sm text-amber-300">Le token du bot et la clé publique Discord doivent être configurés sur le serveur.</p>}
              <button className={primary+" mt-3"} disabled={!canWrite||busy||dirty||!version||!discordAvailability?.configured||!discordAvailability?.botReady}
                onClick={()=>void publishAvailability()}><Send size={16}/>{discordAvailability?.messageId?"Actualiser la collecte":"Publier la collecte"}</button>
              {discordAvailability?.closesAt&&<p className="mt-2 text-xs text-slate-400">Clôture · {new Date(discordAvailability.closesAt).toLocaleString("fr-FR",{timeZone:"Europe/Paris"})}</p>}
              {discordUpdated&&<button className={button+" mt-3"} onClick={mergeDiscordResponses}>Intégrer les réponses</button>}
              {(discordAvailability?.responses.length??0)>0&&<div className="mt-4 space-y-3">
                {discordAvailability!.responses.map(r=>{
                  const linked=draft.players.find(p=>p.discordId===r.discordId);
                  const matching=draft.players.find(p=>normalizeName(p.name)===normalizeName(r.name));
                  return <div key={r.discordId} className="rounded-xl border border-white/10 bg-black/20 p-3">
                    <p className="text-sm font-bold">{r.name} · {availabilityLabels[r.status]}</p>
                    {linked?<p className="mt-1 text-xs text-emerald-300">Associé à {linked.name}</p>:canWrite&&
                      <div className="mt-2 flex gap-2"><select className={field} value={responseLinks[r.discordId]??matching?.id??"__new"}
                        onChange={e=>setResponseLinks(old=>({...old,[r.discordId]:e.target.value}))}>
                        <option value="__new">Créer un joueur</option>{draft.players.filter(p=>!p.discordId).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
                      </select><button className={button} disabled={busy} onClick={()=>associateResponse(r.discordId)}>Associer</button></div>}
                  </div>;
                })}
              </div>}
            </>}
          </section>
          <section className={card}>
            <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-black">Disponibilités de la session</h2>
              <p className="text-xs text-slate-400">Les statuts servent à choisir les titulaires et remplaçants.</p></div>
              {canWrite&&<button className={button} disabled={busy} onClick={()=>void importSource(false)}><RefreshCw size={16}/> Importer effectif et dispos</button>}</div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {draft.players.map(p=><div key={p.id} className="rounded-xl border border-white/10 bg-black/15 p-3">
                <label><span className={label}>{p.name}{p.number?" · #"+p.number:""}</span>
                  <select className={field} disabled={!canWrite||busy} value={draft.availability[p.id]??"unknown"}
                    onChange={e=>change(old=>({...old,availability:{...old.availability,[p.id]:e.target.value as Availability}}))}>
                    {AVAILABILITY.map(a=><option key={a} value={a}>{availabilityLabels[a]}</option>)}</select>
                </label>
                {canWrite&&p.id.startsWith("manual:")&&<div className="mt-2 flex gap-3 text-xs">
                  <button className="text-sky-300" disabled={busy} onClick={()=>{setEditingGuest(p.id);setGuestName(p.name);setGuestNumber(p.number?String(p.number):"");}}>Modifier</button>
                  <button className="text-rose-300 disabled:opacity-40" disabled={busy||used.has(p.id)} onClick={()=>void removeGuest(p.id)}>Retirer</button>
                </div>}
              </div>)}
            </div>
          </section>
          {canWrite&&editingGuest&&<section className={card}>
            <h2 className="text-lg font-black">Modifier l’invité</h2>
            <form className="mt-3 grid gap-3 sm:grid-cols-[1fr_110px_auto]" onSubmit={e=>{e.preventDefault();saveGuestEdit();}}>
              <input className={field} aria-label="Nom de l’invité" required minLength={2} maxLength={40} value={guestName} onChange={e=>setGuestName(e.target.value)}/>
              <input className={field} aria-label="Numéro de l’invité" type="number" min={1} max={99} placeholder="N°" value={guestNumber} onChange={e=>setGuestNumber(e.target.value)}/>
              <div className="flex gap-2"><button className={primary} disabled={busy}>Valider</button>
                <button type="button" className={button} onClick={()=>setEditingGuest(null)}>Annuler</button></div>
            </form>
          </section>}
          {canWrite&&<section className={card}>
            <h2 className="text-lg font-black">Ajouter un joueur</h2>
            <p className="mt-1 text-xs text-slate-400">Ajoutez aussi les invités qui n’ont pas encore joué pour le club.</p>
            <form className="mt-3 grid gap-3 sm:grid-cols-[1fr_110px_auto]" onSubmit={e=>{e.preventDefault();
              addPlayer(manualName,manualNumber?Number(manualNumber):null);setManualName("");setManualNumber("");}}>
              <input className={field} aria-label="Nom du joueur" placeholder="Pseudo du joueur" minLength={2} maxLength={40} required value={manualName} onChange={e=>setManualName(e.target.value)}/>
              <input className={field} aria-label="Numéro du joueur" type="number" min={1} max={99} placeholder="N°" value={manualNumber} onChange={e=>setManualNumber(e.target.value)}/>
              <button className={primary} disabled={busy}>Ajouter</button>
            </form>
            {botConfigured&&<form className="mt-4 flex gap-2" onSubmit={findMembers}>
              <input className={field} aria-label="Recherche Discord" placeholder="Rechercher un pseudo Discord" minLength={2} maxLength={40} value={search} onChange={e=>setSearch(e.target.value)}/>
              <button className={button} disabled={busy||search.trim().length<2}>Rechercher</button>
            </form>}
            {botConfigured&&members.length>0&&<div className="mt-3 space-y-2">{members.map(m=><div key={m.id} className="flex items-center justify-between gap-2 text-sm">
              {m.name}<button className={button} onClick={()=>{addPlayer(m.name,null,m.id);setMembers([]);}}>Ajouter</button></div>)}</div>}
            {!botConfigured&&<p className="mt-4 text-xs text-slate-500">La recherche Discord nécessite un bot configuré. La saisie manuelle reste disponible.</p>}
          </section>}
        </div>}
        {tab==="debrief"&&<div className="space-y-4">
          <section className={card}>
            <h2 className="text-xl font-black text-[#facc46]">{roster.id==="gx-nova-legacy"?"L’Œil de NØVA":"Débrief de session"}</h2>
            <p className="mt-1 text-sm text-slate-400">Rédigez le bilan et les appréciations avant de générer le visuel.</p>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {([["summary","Bilan collectif"],["staff","Message du staff"],["strengths","Points forts"],["improvements","Axes de progrès"]] as const).map(([key,title])=>
                <label key={key}><span className={label}>{title}</span><textarea className={field} rows={4} maxLength={600}
                  disabled={!canWrite||busy} value={draft.debrief[key]} onChange={e=>editDebrief(key,e.target.value)}/></label>)}
            </div>
            <label className="mt-4 block"><span className={label}><Star size={14} className="mr-1 inline text-yellow-400"/> Homme de la session</span>
              <select className={field} value={draft.debrief.bestSlot} disabled={!canWrite||busy} onChange={e=>{
                const slot=e.target.value;
                if(slot===draft.debrief.bestSlot)return;
                if(draft.debrief.bestJustification?.trim()&&!window.confirm("Changer le joueur effacera son justificatif. Continuer ?"))return;
                change(old=>({...old,debrief:{...old.debrief,bestSlot:slot,bestJustification:""}}));
              }}>
                <option value="">À désigner</option>{slots.filter(s=>draft.assignments[s.slot]).map(s=><option key={s.slot} value={s.slot}>
                  {byId.get(draft.assignments[s.slot])?.name} · {s.slot}</option>)}</select></label>
            <label className="mt-4 block"><span className={label}>Justificatif de l’homme de la session</span>
              <textarea className={field} rows={4} maxLength={600} disabled={!canWrite||busy||!draft.debrief.bestSlot}
                placeholder="Expliquez ce qui a distingué ce joueur pendant la session."
                value={draft.debrief.bestJustification??""} onChange={e=>editDebrief("bestJustification",e.target.value)}/>
            </label>
            <p className="mt-1 text-xs text-slate-400">{(draft.debrief.bestJustification??"").length} / 600 caractères · Affiché en évidence sur le PNG du débrief.</p>
          </section>
          <section className={card}>
            <h2 className="text-lg font-black">Notes et appréciations des joueurs</h2>
            <p className="mt-1 text-sm text-slate-400">Les notes sur 10 apparaissent sur le terrain et dans le tableau du débrief publié sur Discord.</p>
            <p className="mt-2 text-xs font-bold text-yellow-400">{slots.filter(s=>draft.assignments[s.slot] && draft.debrief.ratings[s.slot]?.rating!=null).length} / {validCount} titulaires notés</p>
            <div className="mt-3 space-y-3">{slots.filter(s=>draft.assignments[s.slot]).map(s=><PlayerRating
              key={s.slot} name={byId.get(draft.assignments[s.slot])?.name??"Joueur"} position={s.slot}
              value={draft.debrief.ratings[s.slot]} disabled={!canWrite||busy}
              onChange={patch=>editRating(s.slot,patch)}/>)}</div>
            {!validCount&&<p className="mt-3 text-sm text-slate-400">Ajoutez d’abord les titulaires dans la composition.</p>}
            {draft.bench.length>0&&<><h3 className="mt-5 text-sm font-bold text-slate-300">Remplaçants</h3>
              <div className="mt-3 space-y-3">{draft.bench.map(id=><PlayerRating key={id}
                name={byId.get(id)?.name??"Joueur"} position="REM"
                value={draft.debrief.benchRatings?.[id]} disabled={!canWrite||busy}
                onChange={patch=>editBenchRating(id,patch)}/>)}</div></>}
          </section>
          <section className={card}>
            <h2 className="text-lg font-black">Message Discord du débrief</h2>
            <p className="mt-1 text-sm text-slate-400">Ce texte accompagne le visuel dans le salon Débrief. Vous pouvez l’adapter pour cette session.</p>
            <label className="mt-3 block"><span className={label}>Texte de publication</span>
              <textarea className={field} rows={8} maxLength={2000} disabled={!canWrite||busy}
                value={debriefMessageTemplateOf(draft.debrief)} onChange={e=>editDebrief("discordMessageTemplate",e.target.value)}/>
            </label>
            <p className="mt-1 text-xs text-slate-400">Variables disponibles · {"{date}"} et {"{equipe}"}. La validation par ✅ reste visible dans Discord.</p>
            {!validateDebriefMessageTemplate(debriefMessageTemplateOf(draft.debrief))&&
              <p role="alert" className="mt-2 text-sm text-rose-300">Ajoutez un texte valide de 2 000 caractères maximum après remplacement des variables.</p>}
            <div className="mt-3 flex flex-wrap items-start gap-3">
              <button type="button" className={button} disabled={!canWrite||busy} onClick={()=>editDebrief("discordMessageTemplate",DEFAULT_DEBRIEF_MESSAGE)}>Rétablir le texte proposé</button>
              <details className="min-w-0 flex-1 text-sm text-slate-300"><summary className="cursor-pointer py-2 font-bold">Aperçu du message</summary>
                <p className="mt-2 whitespace-pre-wrap break-words rounded-xl bg-[#0a1420] p-3">{formatDebriefMessage(date,roster.id==="gx-nova-legacy"?"AY NOVA":roster.name,debriefMessageTemplateOf(draft.debrief))}</p>
              </details>
            </div>
          </section>
          <section className={card}><h2 className="mb-3 text-lg font-black">Publication Débrief</h2>{publicationActions("debrief")}</section>
        </div>}
        {tab==="results"&&<EveningResultsPanel key={rosterId+":"+date} rosterId={rosterId} date={date}
          teamName={rosterId==="gx-nova-legacy"?"AY NOVA":roster.name} canWrite={canWrite} previewMode={previewMode}/>}
        {tab==="mvp"&&<MvpPanel key={rosterId+":"+date+":"+version} rosterId={rosterId} date={date}
          version={version} draft={draft} dirty={dirty} canWrite={canWrite} previewMode={previewMode}
          configured={channels.some(c=>c.kind==="composition")&&botConfigured}/>}
        {tab==="settings"&&canConfigure&&<section className={card}>
          <h2 className="text-lg font-black">Salons Discord de {roster.name}</h2>
          {botConfigured&&!previewMode&&<DiscordBotChannels key={rosterId} rosterId={rosterId} onSaved={async()=>{
            const r=await requestJson("/api/composition"+params()) as SessionResponse;
            setChannels(r.channels??[]);setDiscordAvailability(r.discordAvailability??null);
          }}/>}
          {botConfigured&&!previewMode&&<DiscordRecruitmentSettings key={rosterId} rosterId={rosterId}/>}
          <p className="mt-4 text-sm text-slate-400">Vous pouvez aussi utiliser les webhooks des salons. Les adresses sont chiffrées côté serveur.</p>
          {(["composition","debrief"] as const).map(kind=><form key={kind} className="mt-4 space-y-2" onSubmit={e=>{e.preventDefault();void configure(kind);}}>
            <label><span className={label}>{kind==="composition"?"Salon Compo":"Salon Débrief"} · {channels.some(c=>c.kind===kind)?"Configuré":"À configurer"}</span>
              <input type="password" autoComplete="off" className={field} required placeholder="https://discord.com/api/webhooks/…"
                value={webhooks[kind]} onChange={e=>setWebhooks(old=>({...old,[kind]:e.target.value}))}/></label>
            <button className={button} disabled={busy||!webhooks[kind]}>Enregistrer le webhook</button>
          </form>)}
          <form className="mt-4 space-y-2" onSubmit={e=>{e.preventDefault();void configureAvailability();}}>
            <label><span className={label}>Identifiant du salon texte Disponibilités · {discordAvailability?.configured?"Configuré":"À configurer"}</span>
              <input className={field} required placeholder="ID du salon Discord" value={availabilityChannel}
                onChange={e=>setAvailabilityChannel(e.target.value)}/></label>
            <button className={button} disabled={busy||!/^\d{15,24}$/.test(availabilityChannel.trim())}>Enregistrer le salon</button>
          </form>
          <p className="mt-4 text-xs text-slate-500">La recherche de membres utilise le serveur du salon Compo. Pour publier avec le bot, autorisez Voir le salon, Envoyer des messages, Joindre des fichiers et Intégrer des liens dans les salons concernés.</p>
        </section>}
      </>}
    </div>
    {preview&&<div role="dialog" aria-modal="true" aria-label="Aperçu du visuel" className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3">
      <div className="max-h-[95vh] w-full max-w-5xl overflow-auto rounded-2xl border border-white/15 bg-[#0b1622] p-3">
        <div className="mb-3 flex justify-end gap-2"><a className={button} href={preview} download={previewKind+"-"+date+".png"}><Download size={16}/> Télécharger</a>
          <button className={primary} onClick={closePreview}>Fermer</button></div>
        <img src={preview} alt={"Aperçu "+(previewKind==="composition"?"de la composition":"du débrief")} className="mx-auto h-auto max-h-[78vh] max-w-full object-contain"/>
      </div>
    </div>}
  </main>;
}
