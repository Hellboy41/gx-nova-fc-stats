"use client";
import { useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { todayParis, validSessionDate } from "@/lib/composition/model";
import type { SessionListItem } from "@/lib/composition/session-list";

const iso=(d:Date)=>d.toISOString().slice(0,10);
const monthOf=(day:string)=>day.slice(0,7)+"-01";
const formatDay=(day:string)=>day.split("-").reverse().join("/");
const control="inline-flex items-center justify-center rounded-lg border border-white/15 p-2 text-white hover:bg-white/10 disabled:opacity-40";
export function SessionCalendar({date,sessions,disabled,onChange}:{
  date:string;sessions:SessionListItem[];disabled:boolean;onChange:(day:string)=>void;
}) {
  const [open,setOpen]=useState(false);
  const [month,setMonth]=useState(()=>monthOf(date));
  const first=new Date(month+"T12:00:00Z");
  const start=new Date(first);
  start.setUTCDate(1-((first.getUTCDay()+6)%7));
  const days=Array.from({length:42},(_,i)=>{
    const d=new Date(start);d.setUTCDate(start.getUTCDate()+i);return iso(d);
  });
  const marked=new Map(sessions.map(s=>[s.date,s]));
  function move(amount:number) {
    const d=new Date(first);d.setUTCMonth(d.getUTCMonth()+amount);setMonth(iso(d).slice(0,7)+"-01");
  }
  function select(day:string){onChange(day);setOpen(false);}
  return <div className="relative">
    <span className="mb-1.5 block text-xs font-bold text-slate-300">Date de la session</span>
    <button type="button" className="flex w-full items-center gap-2 rounded-xl border border-white/15 bg-[#0a1420] px-3 py-2.5 text-left text-sm text-white hover:border-yellow-400 disabled:opacity-50"
      disabled={disabled} aria-expanded={open} aria-haspopup="dialog" aria-label="Choisir la date de la session"
      onClick={()=>{if(!open)setMonth(monthOf(date));setOpen(!open);}}>
      <CalendarDays size={17} className="text-yellow-400"/>{formatDay(date)}
    </button>
    {open&&<div role="dialog" aria-label="Calendrier des sessions" className="absolute left-0 top-full z-30 mt-2 w-72 rounded-2xl border border-white/20 bg-[#101d2c] p-3 shadow-2xl"
      onKeyDown={e=>{if(e.key==="Escape")setOpen(false);}}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <button type="button" className={control} aria-label="Mois précédent" onClick={()=>move(-1)}><ChevronLeft size={16}/></button>
        <span className="text-sm font-bold capitalize">{new Intl.DateTimeFormat("fr-FR",{month:"long",year:"numeric",timeZone:"UTC"}).format(first)}</span>
        <button type="button" className={control} aria-label="Mois suivant" onClick={()=>move(1)}><ChevronRight size={16}/></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {["L","M","M","J","V","S","D"].map((d,i)=><span key={i} className="text-xs text-slate-400">{d}</span>)}
        {days.map(day=>{
          const item=marked.get(day);
          return <button type="button" key={day} aria-label={formatDay(day)+(item?", session enregistrée":"")}
            aria-pressed={day===date} onClick={()=>select(day)}
            className={"relative rounded-lg py-2 text-xs "+(day===date?"bg-yellow-400 font-black text-[#101820]":
              day.slice(0,7)===month.slice(0,7)?"text-white hover:bg-white/10":"text-slate-500 hover:bg-white/10")}>
            {Number(day.slice(-2))}{item&&<span className={"absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full "+(item.compositionPublished?"bg-emerald-400":"bg-sky-400")}/>}
          </button>;
        })}
      </div>
      <label className="mt-3 block text-xs text-slate-400">Saisir une date
        <input type="date" className="mt-1 block w-full rounded-lg border border-white/15 bg-[#0a1420] p-2 text-sm text-white"
          value={date} onChange={e=>{if(validSessionDate(e.target.value))select(e.target.value);}}/>
      </label>
      <div className="mt-3 flex items-center justify-between text-xs">
        <button type="button" className="text-yellow-300" onClick={()=>select(todayParis())}>Aujourd’hui</button>
        <button type="button" className="text-slate-300" onClick={()=>setOpen(false)}>Fermer</button>
      </div>
    </div>}
  </div>;
}
