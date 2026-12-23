import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { Fragment } from "react";
import { compositionFormation, type Composition, type PublicationKind } from "@/lib/composition/model";
import { announcementOf } from "@/lib/composition/model";
import type { AtyomRoster } from "@/lib/platform/rosters";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Confirmations, ConfirmationStatus } from "@/lib/composition/confirmation";

const ink = "#071422", panel = "#102536", gold = "#facc46", white = "#f4f8fc", muted = "#a9c2d2";
const safeColor = (v:string,fallback:string) => /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
const short = (s:string,n:number) => s.length > n ? s.slice(0,n-1) + "…" : s;
const tone = (n:number|null|undefined) => n == null ? muted : n >= 7.5 ? "#40d891" : n >= 6 ? gold : "#ff7180";
const score = (n:number|null|undefined) => n == null ? "—" : n.toFixed(1).replace(".",",");
function Box({x,y,w,h,children,background,border,radius=0,style}:{
  x:number;y:number;w:number;h:number;children?:React.ReactNode;background?:string;border?:string;radius?:number;
  style?:React.CSSProperties;
}) {
  return <div style={{display:"flex",position:"absolute",left:x,top:y,width:w,height:h,
    ...(background?{backgroundColor:background}:{}),...(border?{border}:{}),borderRadius:radius,overflow:"hidden",...style}}>{children}</div>;
}
function Label({x,y,w,h=32,text,size=22,color=white,bold=true,italic=false}:{
  x:number;y:number;w:number;h?:number;text:string;size?:number;color?:string;bold?:boolean;italic?:boolean;
}) {
  return <Box x={x} y={y} w={w} h={h} style={{alignItems:"center",fontSize:size,color,fontFamily:bold?"Barlow Condensed":"Geist Text",
    fontWeight:bold?(italic?800:700):400,fontStyle:italic?"italic":"normal"}}>
    {text}</Box>;
}
function Lines({x,y,w,lines,size=21,lineHeight=29,color=white}:{
  x:number;y:number;w:number;lines:string[];size?:number;lineHeight?:number;color?:string;
}) {
  return <>{lines.map((line,i)=><Label key={i} x={x} y={y+i*lineHeight} w={w} h={lineHeight}
    text={line} size={size} color={color} bold={false}/>)}</>;
}
function ConfirmationBadge({x,y,status,size=32}:{x:number;y:number;status:ConfirmationStatus;size?:number}) {
  const positive=status==="confirmed";
  return <Box x={x} y={y} w={size} h={size}>
    <svg width={size} height={size} viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="15" fill={positive?"#16a66b":"#e34d59"} stroke="#ffffff" strokeWidth="2"/>
      <path d={positive?"M8 16 L13 21 L24 10":"M10 10 L22 22 M22 10 L10 22"}
        fill="none" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  </Box>;
}
function Pitch({data,x,y,w,h,accent}:{data:Composition;x:number;y:number;w:number;h:number;accent:string}) {
  const slots = compositionFormation(data.formation)?.slots ?? [];
  const byId = new Map(data.players.map(p=>[p.id,p]));
  return <Box x={x} y={y} w={w} h={h} background="#164534" border={"3px solid "+accent} radius={20}>
    {Array.from({length:8},(_,i)=><Box key={i} x={0} y={i*h/8} w={w} h={h/8+1}
      background={i%2?"#194b39":"#205640"}/>)}
    <Box x={18} y={18} w={w-36} h={h-36} border="2px solid #ffffff80"/>
    <Box x={18} y={h/2} w={w-36} h={2} background="#ffffff80"/>
    <Box x={w/2-w*.13} y={h/2-w*.13} w={w*.26} h={w*.26} border="2px solid #ffffff80" radius={w}/>
    <Box x={w*.28} y={18} w={w*.44} h={h*.12} border="2px solid #ffffff80"/>
    <Box x={w*.28} y={h*.88-18} w={w*.44} h={h*.12} border="2px solid #ffffff80"/>
    {slots.map(s=>{
      const player = byId.get(data.assignments[s.slot]);
      const cx = w*s.x/100, cy=h*s.y/100, rating=data.debrief.ratings[s.slot]?.rating;
      return <Box key={s.slot} x={Math.max(3,Math.min(w-108,cx-54))} y={cy-32} w={108} h={77}>
        <Box x={24} y={0} w={60} h={39} background={ink} border={"2px solid "+accent} radius={10}
          style={{alignItems:"center",justifyContent:"center",fontSize:21,fontWeight:800,color:gold}}>
          {player?.number ?? s.slot}</Box>
        {player?.number && <Box x={2} y={0} w={33} h={20} background={accent} radius={4}
          style={{alignItems:"center",justifyContent:"center",fontFamily:"Barlow Condensed",fontSize:13,fontWeight:700,color:ink}}>{s.slot}</Box>}
        <Box x={0} y={42} w={108} h={27} background={ink} radius={6}
          style={{alignItems:"center",justifyContent:"center",fontFamily:"Barlow Condensed",fontSize:17,fontWeight:700,color:white}}>
          {short(player?.name ?? "Libre",13)}</Box>
        {rating != null && <Box x={72} y={1} w={35} h={22} background={tone(rating)} radius={5}
          style={{alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:900,color:ink}}>{score(rating)}</Box>}
      </Box>;
    })}
  </Box>;
}

// Approxime la largeur du texte pour conserver les appréciations entières dans les cartes.
function fittedLines(value:string,width:number,size:number):string[] {
  const measure=(s:string)=>Array.from(s.normalize("NFD").replace(/[\u0300-\u036f]/g,"")).reduce((n,c)=>
    n+(/[ilI1.,:;!'| ]/.test(c)?0.32:/[MW@%Œ]/.test(c)?0.94:/[A-Z0-9]/.test(c)?0.67:0.56),0)*size;
  const limit=width*0.93, result:string[]=[];
  for(const paragraph of value.split(/\r?\n/)) {
    let line="";
    for(const word of paragraph.split(/\s+/).filter(Boolean)) {
      if(line && measure(line+" "+word)>limit) {result.push(line);line="";}
      let rest=Array.from(word);
      while(rest.length && measure(rest.join(""))>limit) {
        let count=1;
        while(count<rest.length && measure(rest.slice(0,count+1).join(""))<=limit) count++;
        result.push(rest.slice(0,count).join(""));rest=rest.slice(count);
      }
      if(rest.length) line=line?line+" "+rest.join(""):rest.join("");
    }
    if(line) result.push(line);
  }
  return result.length?result:[""];
}

function displayLines(value:string,width:number,initial:number) {
  let size=initial,lines=fittedLines(value,width,size);
  while(lines.length>2 && size>16) {size-=2;lines=fittedLines(value,width,size);}
  if(lines.length>2) lines=[lines[0],short(lines.slice(1).join(" "),Math.max(4,lines[1].length-1))];
  return {size,lines};
}

const LINEUP_FIELD={width:1640,height:1030,cardWidth:224,cardHeight:140} as const;
export function lineupCardPosition(slot:{slot:string;x:number;y:number}) {
  const {width,height,cardWidth,cardHeight}=LINEUP_FIELD;
  return {
    x:Math.max(12,Math.min(width-cardWidth,width*(1-slot.y/100)-cardWidth/2-(slot.slot==="GK"?35:0))),
    y:Math.max(12,Math.min(height-cardHeight,height*slot.x/100-cardHeight/2)),
    width:cardWidth,height:cardHeight,
  };
}
const lineupBenchRows=(count:number)=>Math.ceil(count/6);
const lineupFooterY=(count:number)=>count?1266+lineupBenchRows(count)*68:1214;
const lineupImageHeight=(count:number)=>Math.max(1280,lineupFooterY(count)+54);

function LineupPoster({data,displayName,dateLabel,accent,logo,confirmations,names}:{
  data:Composition;displayName:string;dateLabel:string;accent:string;logo:string|null;
  confirmations:Confirmations;names:Record<string,string>;
}) {
  const width=2160,height=lineupImageHeight(data.bench.length),fieldW=LINEUP_FIELD.width,fieldH=LINEUP_FIELD.height,fieldX=32,fieldY=168,sideX=1692,sideW=436;
  const slots=compositionFormation(data.formation)?.slots??[];
  const byId=new Map(data.players.map(p=>[p.id,p]));
  const starters=slots.flatMap(s=>data.assignments[s.slot]?[data.assignments[s.slot]]:[]);
  const confirmed=starters.filter(id=>confirmations[id]==="confirmed").length;
  const declined=starters.filter(id=>confirmations[id]==="declined").length;
  const pending=starters.length-confirmed-declined;
  const bench=data.bench.map(id=>{
    const player=byId.get(id), name=names[id]||player?.name||"Joueur";
    return {id,player,text:displayLines(name,246,23)};
  });
  const statusMark=(id:string,x:number,y:number,size:number)=>confirmations[id]?
    <ConfirmationBadge x={x} y={y} size={size} status={confirmations[id]}/>:
    <Box x={x} y={y} w={size} h={size}>
      <svg width={size} height={size} viewBox="0 0 32 32">
        <circle cx="16" cy="16" r="14" fill="#8b6519" stroke="#ffe49a" strokeWidth="2"/>
        <circle cx="16" cy="16" r="4" fill="#ffe49a"/>
      </svg>
    </Box>;
  const footerY=lineupFooterY(data.bench.length);
  const image=<div style={{display:"flex",position:"relative",width,height,backgroundColor:"#090c1b",color:white}}>
    <Box x={0} y={0} w={width} h={8} style={{background:"linear-gradient(90deg, #00aaff, #7951ff, #d400eb)"}}/>
    <Box x={32} y={22} w={122} h={122} background="#17142c" border={"2px solid "+accent} radius={22}
      style={{alignItems:"center",justifyContent:"center",fontSize:35,color:gold}}>
      {logo?<img src={logo} alt="" width={108} height={108} style={{objectFit:"contain"}}/>:displayName.slice(0,2)}
    </Box>
    <Label x={176} y={18} w={1350} h={36} text={displayName.toUpperCase()+"  •  "+dateLabel.toUpperCase()} size={27} color="#b9a2ff"/>
    <Label x={173} y={52} w={1350} h={64} text="COMPOSITION" size={60} italic/>
    <Label x={176} y={113} w={1350} h={32} text={announcementOf(data).competition+"  ·  RDV "+announcementOf(data).meetingTime.replace(":","h")} size={25} color="#7edaff"/>
    <Box x={1780} y={37} w={348} h={92} background="#221842" border={"2px solid "+accent} radius={18}
      style={{alignItems:"center",justifyContent:"center",fontFamily:"Barlow Condensed",fontSize:42,fontWeight:700,color:"#d8caff"}}>{data.formation}</Box>
    <Box x={fieldX} y={fieldY} w={fieldW} h={fieldH} radius={22} background="#174a36">
      <svg width={fieldW} height={fieldH} viewBox="0 0 1640 1030">
        <defs>
          <linearGradient id="grass" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="#206b4c"/><stop offset="100%" stopColor="#123c2d"/>
          </linearGradient>
          <pattern id="grass-lines" width="10" height="10" patternUnits="userSpaceOnUse">
            <path d="M0 10 L10 0" stroke="#b0e8bb" strokeWidth="1" opacity=".1"/>
          </pattern>
        </defs>
        <rect width="1640" height="1030" fill="url(#grass)"/>
        {Array.from({length:10},(_,i)=><rect key={i} x={i*164} y="0" width="164" height="1030" fill={i%2?"#a2db93":"#073b2c"} opacity=".12"/>)}
        <rect width="1640" height="1030" fill="url(#grass-lines)"/>
        <g fill="none" stroke="#e1f8df" strokeWidth="4" opacity=".68">
          <rect x="28" y="28" width="1584" height="974" rx="3"/>
          <path d="M820 28 V1002 M28 220 H260 V810 H28 M1612 220 H1380 V810 H1612 M28 375 H110 V655 H28 M1612 375 H1530 V655 H1612"/>
          <circle cx="820" cy="515" r="143"/>
          <path d="M260 397 Q375 515 260 633 M1380 397 Q1265 515 1380 633"/>
          <path d="M28 52 Q52 52 52 28 M1588 28 Q1588 52 1612 52 M28 978 Q52 978 52 1002 M1588 1002 Q1588 978 1612 978"/>
          <circle cx="196" cy="515" r="5" fill="#e1f8df"/><circle cx="1444" cy="515" r="5" fill="#e1f8df"/>
          <circle cx="820" cy="515" r="5" fill="#e1f8df"/>
        </g>
      </svg>
      {slots.map(s=>{
        const player=byId.get(data.assignments[s.slot]),id=player?.id;
        const name=id?(names[id]||player?.name||"Joueur"):"Libre";
        const text=displayLines(name,208,27);
        const {x,y,width:w,height:h}=lineupCardPosition(s);
        return <Box key={s.slot} x={x} y={y} w={w} h={h}>
          <Box x={55} y={0} w={114} h={74}>
            <svg width="114" height="74" viewBox="0 0 100 66">
              <defs><linearGradient id={"lineup-shirt-"+s.slot} x1="0" x2="1" y1="0" y2="1">
                <stop offset="0%" stopColor="#0d96e4"/><stop offset="52%" stopColor="#4c35b9"/><stop offset="100%" stopColor="#9b38da"/>
              </linearGradient></defs>
              <path d="M28 5 L39 2 Q50 16 61 2 L72 5 L97 22 L84 40 L74 33 L74 64 L26 64 L26 33 L16 40 L3 22 Z"
                fill={"url(#lineup-shirt-"+s.slot+")"} stroke="#d5c9ff" strokeWidth="2"/>
              <path d="M28 8 L36 62 M72 8 L64 62" stroke="#62d7ff" strokeWidth="2" opacity=".65"/>
            </svg>
          </Box>
          <Box x={69} y={18} w={86} h={40} style={{alignItems:"center",justifyContent:"center",fontFamily:"Barlow Condensed",fontSize:32,fontWeight:700,color:white}}>{player?.number??"—"}</Box>
          <Box x={0} y={5} w={54} h={30} background="#70e1ff" radius={6}
            style={{alignItems:"center",justifyContent:"center",fontFamily:"Barlow Condensed",fontSize:20,fontWeight:700,color:ink}}>{s.slot}</Box>
          {id&&statusMark(id,184,3,36)}
          <Box x={0} y={79} w={224} h={61} background="#091426" border="2px solid #8e80c7" radius={9}/>
          {text.lines.map((line,i)=><Box key={i} x={6} y={80+(61-text.lines.length*27)/2+i*27} w={212} h={27}
            style={{alignItems:"center",justifyContent:"center",fontFamily:"Barlow Condensed",fontSize:text.size,fontWeight:700,color:white}}>{line}</Box>)}
        </Box>;
      })}
    </Box>
    <Box x={sideX} y={fieldY} w={sideW} h={fieldH} background="#17152d" border={"2px solid "+accent} radius={20}>
      <Label x={16} y={12} w={sideW-32} h={45} text="PRÉSENCES · TITULAIRES" size={29} color="#b9a2ff"/>
      {slots.map((s,i)=>{
        const id=data.assignments[s.slot],player=byId.get(id),text=displayLines(names[id]||player?.name||"Libre",296,25);
        return <Box key={s.slot} x={12} y={70+i*85} w={sideW-24} h={79} background="#25213f" radius={9}>
          {id&&statusMark(id,8,23,32)}
          <Label x={48} y={22} w={54} h={34} text={s.slot} size={19} color="#7edaff"/>
          {text.lines.map((line,j)=><Label key={j} x={103} y={(79-text.lines.length*28)/2+j*28} w={304} h={28} text={line} size={text.size}/>)}
        </Box>;
      })}
    </Box>
    {bench.length>0&&<>
      <Label x={32} y={1214} w={2096} h={34} text={"BANC DES REMPLAÇANTS · "+bench.length} size={25} color="#b9a2ff"/>
      {bench.map(({id,player,text},i)=>{
        const w=(2096-5*12)/6;
        return <Box key={id} x={32+(i%6)*(w+12)} y={1254+Math.floor(i/6)*68} w={w} h={60} background="#25213f" radius={9}>
          {statusMark(id,8,15,30)}
          {text.lines.map((line,j)=><Label key={j} x={45} y={(60-text.lines.length*25)/2+j*25} w={w-83} h={25} text={line} size={text.size}/>)}
          {player?.number!=null&&<Label x={w-37} y={17} w={33} h={26} text={"#"+player.number} size={16} color="#b9a2ff"/>}
        </Box>;
      })}
    </>}
    <Box x={32} y={footerY} w={2096} h={44} background="#17152d" radius={9}/>
    {[["PRÉSENTS",confirmed,"#40d891"],["ABSENTS",declined,"#ff7180"],["EN ATTENTE",pending,"#facc46"]].map(([title,count,color],i)=><Fragment key={title}>
      <Box key={"dot"+i} x={48+i*255} y={footerY+13} w={17} h={17} background={String(color)} radius={9}/>
      <Label key={"label"+i} x={76+i*255} y={footerY+4} w={220} h={36} text={count+" "+title} size={22} color="#d8caff"/>
    </Fragment>)}
    <Label x={1750} y={footerY+4} w={355} h={36} text="SENS DU JEU  →" size={23} color="#7edaff"/>
  </div>;
  return image;
}

function debriefPoster({data,displayName,dateLabel,accent,logo,label,width=2160}:{
  data:Composition;displayName:string;dateLabel:string;accent:string;logo:string|null;label:string;width?:number;
}) {
  const margin=32,gap=20,left=608,rightX=margin+left+gap,right=width-margin-rightX;
  const half=(right-gap)/2, top=132;
  const byId=new Map(data.players.map(p=>[p.id,p]));
  const best=byId.get(data.assignments[data.debrief.bestSlot]);
  const bestRating=data.debrief.ratings[data.debrief.bestSlot]?.rating;
  const reason=best?(data.debrief.bestJustification?.trim()||"Justificatif non renseigné."):"Aucun joueur désigné.";
  const reasonLines=fittedLines(reason,right-390,25);
  const bestNameLines=fittedLines(best?.name??"À désigner",320,32);
  const bestH=Math.max(126,54+reasonLines.length*33+12,44+bestNameLines.length*38+38);
  const sections=[
    {title:"BILAN COLLECTIF",text:data.debrief.summary,color:gold},
    {title:"MESSAGE DU STAFF",text:data.debrief.staff,color:accent},
    {title:"POINTS FORTS",text:data.debrief.strengths,color:"#40d891"},
    {title:"AXES DE PROGRÈS",text:data.debrief.improvements,color:"#ff7180"},
  ].map(s=>({...s,lines:fittedLines(s.text.trim()||"À compléter.",half-32,24)}));
  const sectionHeight=(lines:string[])=>Math.max(108,48+lines.length*31+12);
  const firstH=Math.max(...sections.slice(0,2).map(s=>sectionHeight(s.lines)));
  const secondH=Math.max(...sections.slice(2).map(s=>sectionHeight(s.lines)));
  const sectionUI=sections.map((s,i)=><Box key={s.title} x={rightX+(i%2)*(half+gap)}
    y={top+bestH+gap+(i<2?0:firstH+gap)} w={half} h={i<2?firstH:secondH}
    background={panel} border={"1px solid "+s.color+"88"} radius={14}>
    <Label x={16} y={7} w={half-32} h={32} text={s.title} size={23} color={s.color}/>
    <Lines x={16} y={44} w={half-32} lines={s.lines} size={24} lineHeight={31}/>
  </Box>);
  const overviewH=Math.max(604,bestH+gap+firstH+gap+secondH);
  const ratings=[
    ...(compositionFormation(data.formation)?.slots??[]).map(s=>({slot:s.slot,player:byId.get(data.assignments[s.slot]),rating:data.debrief.ratings[s.slot]})),
    ...data.bench.filter(id=>data.debrief.benchRatings?.[id] &&
      (data.debrief.benchRatings[id].rating!=null || data.debrief.benchRatings[id].comment))
      .map(id=>({slot:"REM",player:byId.get(id),rating:data.debrief.benchRatings?.[id]})),
  ];
  const cardW=(width-2*margin-2*gap)/3;
  const cards=ratings.map(r=>{
    const nameLines=fittedLines(r.player?.name??"Libre",cardW-185,28);
    const lines=fittedLines(r.rating?.comment||"Appréciation non renseignée.",cardW-32,24);
    const headerH=Math.max(44,nameLines.length*32+8);
    return {...r,nameLines,lines,headerH,h:headerH+lines.length*31+20};
  });
  const ratingsY=top+overviewH+24;
  let y=ratingsY+44;
  const cardUI:React.ReactNode[]=[];
  for(let i=0;i<cards.length;i+=3) {
    const row=cards.slice(i,i+3),h=Math.max(...row.map(c=>c.h));
    row.forEach((c,j)=>cardUI.push(<Box key={i+j} x={margin+j*(cardW+gap)} y={y} w={cardW} h={h} background={panel} radius={12}>
      <Label x={14} y={7} w={66} h={32} text={c.slot} size={20} color={accent}/>
      {c.nameLines.map((name,k)=><Label key={k} x={82} y={7+k*32} w={cardW-180} h={32} text={name} size={28}/>)}
      <Box x={cardW-89} y={8} w={74} h={34} background={tone(c.rating?.rating)} radius={7}
        style={{alignItems:"center",justifyContent:"center",fontSize:23,fontWeight:900,color:ink}}>{score(c.rating?.rating)}</Box>
      <Lines x={16} y={c.headerH} w={cardW-32} lines={c.lines} size={24} lineHeight={31}/>
    </Box>));
    y+=h+gap;
  }
  const height=Math.ceil(Math.max(width*9/16,y+12));
  const image=<div style={{display:"flex",position:"relative",width,height,backgroundColor:ink,color:white,fontFamily:"sans-serif"}}>
    <Box x={0} y={0} w={width} h={8} background={accent}/>
    <Box x={32} y={22} w={86} h={86} background={panel} border={"2px solid "+accent} radius={15}
      style={{alignItems:"center",justifyContent:"center",fontSize:28,fontWeight:900,color:gold}}>
      {logo?<img src={logo} alt="" width={76} height={76} style={{objectFit:"contain"}}/>:displayName.slice(0,2).toUpperCase()}
    </Box>
    <Label x={138} y={17} w={width-170} h={38} text={short(displayName.toUpperCase()+"  •  "+dateLabel,95)} size={27} color={gold}/>
    <Label x={138} y={52} w={width-170} h={57} text={label+"  ·  "+data.formation} size={49} italic/>
    <Label x={margin} y={top} w={left} h={33} text="DISPOSITIF DE LA SESSION" size={23} color={gold}/>
    <Pitch data={data} x={margin} y={top+38} w={left} h={566} accent={accent}/>
    <Box x={rightX} y={top} w={right} h={bestH} background="#19293a" border={"2px solid "+gold} radius={16}>
      <Box x={0} y={0} w={8} h={bestH} background={gold}/>
      <Label x={20} y={8} w={330} h={32} text="HOMME DE LA SESSION" size={22} color={gold}/>
      {bestNameLines.map((name,i)=><Label key={i} x={20} y={40+i*38} w={325} h={38} text={name} size={32} italic/>)}
      {bestRating!=null&&<Label x={20} y={42+bestNameLines.length*38} w={320} h={32} text={score(bestRating)+" / 10"} size={25} color={gold}/>}
      <Label x={362} y={8} w={right-382} h={32} text="JUSTIFICATIF" size={22} color={gold}/>
      <Lines x={362} y={44} w={right-382} lines={reasonLines} size={25} lineHeight={33}/>
    </Box>
    {sectionUI}
    <Label x={margin} y={ratingsY} w={width-2*margin} h={36} text="APPRÉCIATIONS INDIVIDUELLES" size={27} color={gold}/>
    {cardUI}
  </div>;
  return {image,width,height};
}
export async function logoFor(roster:AtyomRoster) {
  try {
    let bytes:Buffer;
    if(roster.id==="gx-nova-legacy") {
      bytes=await readFile(path.join(process.cwd(),"public","branding","ay-nova.webp"));
    } else {
      const storagePath=roster.logo_path;
      if(!storagePath || !storagePath.startsWith("atyom-rosters/"+roster.id+"/assets/") ||
         !/^atyom-rosters\/roster-[a-f0-9]{32}\/assets\/[a-f0-9-]+\.(png|jpg|webp)$/.test(storagePath)) return null;
      const {data,error}=await createAdminClient().storage.from("esport-branding-private").download(storagePath);
      if(error || !data) return null;
      bytes=Buffer.from(await data.arrayBuffer());
    }
    const small=await sharp(bytes).resize(144,144,{fit:"inside"}).png().toBuffer();
    return "data:image/png;base64,"+small.toString("base64");
  } catch { return null; }
}
export async function renderCompositionImage(roster:AtyomRoster,date:string,kind:PublicationKind,data:Composition,
  confirmations:Confirmations={},names:Record<string,string>={}) {
  const accent=roster.id==="gx-nova-legacy"?"#9b69ff":safeColor(roster.primary_color,"#22d3ee"), logo=await logoFor(roster);
  const dateLabel=new Intl.DateTimeFormat("fr-FR",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"})
    .format(new Date(date+"T12:00:00Z"));
  const label=roster.id==="gx-nova-legacy" ? "L’ŒIL DE NØVA" : "DÉBRIEF DE SESSION";
  const displayName=roster.id==="gx-nova-legacy"?"AY NOVA":roster.name;
  let debrief=kind==="debrief"?debriefPoster({data,displayName,dateLabel,accent,logo,label}):null;
  // Les sessions très détaillées gardent une orientation paysage sans supprimer de texte.
  if(debrief && debrief.height>debrief.width*0.78) {
    debrief=debriefPoster({data,displayName,dateLabel,accent,logo,label,width:2880});
    if(debrief.height>debrief.width*0.78)
      debrief=debriefPoster({data,displayName,dateLabel,accent,logo,label,width:3600});
  }
  const width=debrief?.width??2160;
  const height=debrief?.height??lineupImageHeight(data.bench.length);
  const img=debrief?.image??<LineupPoster {...{data,displayName,dateLabel,accent,logo,confirmations,names}}/>;
  const fontDir=path.join(process.cwd(),"public","fonts","barlow");
  const [bold,italic,regular]=await Promise.all([
    readFile(path.join(fontDir,"bold.woff")),readFile(path.join(fontDir,"bold-italic.woff")),
    readFile(path.join(process.cwd(),"node_modules/next/dist/compiled/@vercel/og/Geist-Regular.ttf")),
  ]);
  const response=new ImageResponse(img,{width,height,fonts:[
    {name:"Barlow Condensed",data:new Uint8Array(bold).buffer,weight:700,style:"normal"},
    {name:"Barlow Condensed",data:new Uint8Array(italic).buffer,weight:800,style:"italic"},
    {name:"Geist Text",data:new Uint8Array(regular).buffer,weight:400,style:"normal"},
  ]});
  return new Uint8Array(await response.arrayBuffer());
}

import { contributionText, eveningPage, eveningPageCount, eveningTotals, type EveningResults } from "@/lib/composition/evening-results";

export async function renderEveningResultsImage(roster:AtyomRoster,data:EveningResults,page:number) {
  if(!Number.isInteger(page) || page<0 || page>=eveningPageCount(data.matches.length))
    throw new Error("Page de résultats invalide.");
  const width=2160,margin=32,gap=20,cardW=(width-2*margin-gap)/2;
  const displayName=roster.id==="gx-nova-legacy"?"AY NOVA":roster.name;
  const accent=roster.id==="gx-nova-legacy"?"#9b69ff":safeColor(roster.primary_color,"#22d3ee");
  const logo=await logoFor(roster),totals=eveningTotals(data.matches);
  const dateLabel=new Intl.DateTimeFormat("fr-FR",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"})
    .format(new Date(data.date+"T12:00:00Z"));
  const timeFormat=new Intl.DateTimeFormat("fr-FR",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Paris"});
  const cards=eveningPage(data.matches,page).map(m=>{
    const opponent=fittedLines(m.opponent||"Adversaire inconnu",cardW-210,34);
    const goals=fittedLines(contributionText(m,"goals"),cardW-44,32);
    const assists=fittedLines(contributionText(m,"assists"),cardW-44,32);
    const headerH=Math.max(68,opponent.length*38+14);
    return {m,opponent,goals,assists,headerH,h:headerH+44+goals.length*40+44+assists.length*40+20};
  });
  const rows=Math.max(1,Math.ceil(cards.length/2));
  const targetHeight=rows===3?1215:rows===2?1020:820;
  const minRowHeight=Math.floor((targetHeight-200-32-(rows-1)*gap)/rows);
  let y=200;
  const cardUI:React.ReactNode[]=[];
  for(let i=0;i<cards.length;i+=2) {
    const row=cards.slice(i,i+2),h=Math.max(minRowHeight,...row.map(c=>c.h));
    row.forEach((c,j)=>{
      const {m,opponent,goals,assists,headerH}=c;
      const resultColor=m.result==="V"?"#40d891":m.result==="N"?gold:"#ff7180";
      const extra=(h-c.h)/4;
      const goalLabelY=headerH+8+extra,goalY=goalLabelY+30;
      const assistLabelY=goalY+goals.length*40+12+extra,assistY=assistLabelY+30;
      cardUI.push(<Box key={m.id} x={margin+j*(cardW+gap)} y={y} w={cardW} h={h}
        background={panel} border={"2px solid "+accent+"88"} radius={18}>
        <Box x={0} y={0} w={7} h={h} background={resultColor}/>
        {opponent.map((line,k)=><Label key={k} x={22} y={8+k*38} w={cardW-210} h={38}
          text={line} size={34} italic/>)}
        <Label x={22} y={headerH-24} w={cardW-220} h={24}
          text={(m.timeKnown===false?"Horaire non renseigné":timeFormat.format(new Date(m.playedAt)))+(m.manual?"  ·  Score administratif":"  ·  Match EA")}
          size={20} color={muted}/>
        <Box x={cardW-170} y={12} w={150} h={52} background={resultColor} radius={10}
          style={{alignItems:"center",justifyContent:"center",fontFamily:"Barlow Condensed",fontSize:35,fontWeight:700,color:ink}}>
          {m.goalsFor+" – "+m.goalsAgainst}
        </Box>
        <Label x={22} y={goalLabelY} w={cardW-44} h={26} text="BUTEURS" size={24} color={gold}/>
        <Lines x={22} y={goalY} w={cardW-44} lines={goals} size={32} lineHeight={40}/>
        <Label x={22} y={assistLabelY} w={cardW-44} h={26} text="PASSES DÉCISIVES" size={24} color="#7edaff"/>
        <Lines x={22} y={assistY} w={cardW-44} lines={assists} size={32} lineHeight={40}/>
      </Box>);
    });
    y+=h+gap;
  }
  const height=Math.ceil(Math.max(targetHeight,y+12));
  const img=<div style={{display:"flex",position:"relative",width,height,backgroundColor:"#090c1b",color:white}}>
    <Box x={0} y={0} w={width} h={8} style={{background:"linear-gradient(90deg, #00aaff, #7951ff, #d400eb)"}}/>
    <Box x={32} y={22} w={122} h={122} background="#17142c" border={"2px solid "+accent} radius={22}
      style={{alignItems:"center",justifyContent:"center",fontSize:35,color:gold}}>
      {logo?<img src={logo} alt="" width={108} height={108} style={{objectFit:"contain"}}/>:displayName.slice(0,2)}
    </Box>
    <Label x={176} y={18} w={1500} h={36} text={displayName.toUpperCase()+"  •  "+dateLabel.toUpperCase()} size={27} color="#b9a2ff"/>
    <Label x={173} y={52} w={1500} h={64} text="RÉSULTATS DE LA SOIRÉE" size={60} italic/>
    <Label x={176} y={119} w={1500} h={35}
      text={totals.played+" MATCHS  ·  "+totals.wins+" V  ·  "+totals.draws+" N  ·  "+totals.losses+" D  ·  "+totals.goalsFor+"–"+totals.goalsAgainst+" BUTS"}
      size={28} color="#7edaff"/>
    <Box x={1840} y={40} w={288} h={75} background="#221842" border={"2px solid "+accent} radius={16}
      style={{alignItems:"center",justifyContent:"center",fontFamily:"Barlow Condensed",fontSize:32,fontWeight:700,color:"#d8caff"}}>
      {"PAGE "+(page+1)+" / "+eveningPageCount(data.matches.length)}
    </Box>
    {cardUI}
  </div>;
  const fontDir=path.join(process.cwd(),"public","fonts","barlow");
  const [bold,italic,regular]=await Promise.all([
    readFile(path.join(fontDir,"bold.woff")),readFile(path.join(fontDir,"bold-italic.woff")),
    readFile(path.join(process.cwd(),"node_modules/next/dist/compiled/@vercel/og/Geist-Regular.ttf")),
  ]);
  const response=new ImageResponse(img,{width,height,fonts:[
    {name:"Barlow Condensed",data:new Uint8Array(bold).buffer,weight:700,style:"normal"},
    {name:"Barlow Condensed",data:new Uint8Array(italic).buffer,weight:800,style:"italic"},
    {name:"Geist Text",data:new Uint8Array(regular).buffer,weight:400,style:"normal"},
  ]});
  return new Uint8Array(await response.arrayBuffer());
}
