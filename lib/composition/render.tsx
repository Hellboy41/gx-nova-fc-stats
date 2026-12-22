import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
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
async function logoFor(roster:AtyomRoster) {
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
export async function renderCompositionImage(roster:AtyomRoster,date:string,kind:PublicationKind,data:Composition,confirmations:Confirmations={}) {
  const accent=roster.id==="gx-nova-legacy"?"#9b69ff":safeColor(roster.primary_color,"#22d3ee"), logo=await logoFor(roster);
  const slots=compositionFormation(data.formation)!.slots;
  const byId=new Map(data.players.map(p=>[p.id,p]));
  const dateLabel=new Intl.DateTimeFormat("fr-FR",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"})
    .format(new Date(date+"T12:00:00Z"));
  const label=roster.id==="gx-nova-legacy" ? "L’ŒIL DE NØVA" : "DÉBRIEF DE SESSION";
  const displayName=roster.id==="gx-nova-legacy"?"AY NOVA":roster.name;
  const poster=<div style={{display:"flex",position:"relative",width:1080,height:1460,backgroundColor:"#090c1b",color:white}}>
    <Box x={0} y={0} w={1080} h={8} style={{background:"linear-gradient(90deg, #00aaff, #7951ff, #d400eb)"}}/>
    <Box x={28} y={24} w={132} h={128} background="#17142c" border="2px solid #7356ef" radius={24}
      style={{alignItems:"center",justifyContent:"center"}}>
      {logo?<img src={logo} alt="" width={124} height={112} style={{objectFit:"contain"}}/>:displayName.slice(0,2)}
    </Box>
    <Label x={180} y={20} w={660} h={30} text={displayName.toUpperCase()+"  •  "+dateLabel.toUpperCase()} size={22} color="#b9a2ff"/>
    <Label x={177} y={49} w={700} h={65} text="COMPOSITION" size={58} italic color={white}/>
    <Label x={180} y={114} w={690} h={30} text={announcementOf(data).competition+"  ·  RDV "+announcementOf(data).meetingTime.replace(":","h")} size={23} color="#7edaff"/>
    <Box x={862} y={51} w={188} h={62} background="#221842" border="2px solid #9b69ff" radius={16}
      style={{alignItems:"center",justifyContent:"center",fontFamily:"Barlow Condensed",fontSize:34,fontWeight:700,color:"#d8caff"}}>
      {data.formation}</Box>
    <Box x={28} y={174} w={1024} h={1050} radius={24} background="#111b39">
      <svg width="1024" height="1050" viewBox="0 0 1024 1050">
        <defs>
          <linearGradient id="field" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="#112c49"/><stop offset="55%" stopColor="#192344"/><stop offset="100%" stopColor="#281b4b"/>
          </linearGradient>
          <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
            <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#90b6ff" strokeOpacity=".12" strokeWidth="1"/>
          </pattern>
        </defs>
        <rect x="1" y="1" width="1022" height="1048" rx="24" fill="url(#field)" stroke="#7457e8" strokeWidth="3"/>
        {Array.from({length:10},(_,i)=><rect key={i} x="26" y={26+i*99.8} width="972" height="100" fill={i%2?"#719cff":"#ad8bff"} opacity=".055"/>)}
        <rect x="26" y="26" width="972" height="998" fill="url(#grid)"/>
        <g fill="none" stroke="#9dbaff" strokeWidth="3" opacity=".65">
          <rect x="26" y="26" width="972" height="998" rx="3"/>
          <path d="M26 525 H998 M302 26 V145 H722 V26 M406 26 V74 H618 V26 M302 1024 V905 H722 V1024 M406 1024 V976 H618 V1024"/>
          <circle cx="512" cy="525" r="95"/><circle cx="512" cy="525" r="4" fill="#9dbaff"/>
          <path d="M427 145 Q512 204 597 145 M427 905 Q512 846 597 905"/>
        </g>
      </svg>
      {slots.map(s=>{
        const player=byId.get(data.assignments[s.slot]), cx=1024*s.x/100, cy=1050*s.y/100;
        const x=Math.max(8,Math.min(840,cx-92)), y=Math.max(12,cy-53);
        return <Box key={s.slot} x={x} y={y} w={184} h={112}>
          <Box x={45} y={0} w={94} h={62}>
            <svg width="94" height="62" viewBox="0 0 100 66">
              <defs><linearGradient id={"shirt-"+s.slot} x1="0" x2="1" y1="0" y2="1">
                <stop offset="0%" stopColor="#0d96e4"/><stop offset="52%" stopColor="#4c35b9"/><stop offset="100%" stopColor="#9b38da"/>
              </linearGradient></defs>
              <path d="M28 5 L39 2 Q50 16 61 2 L72 5 L97 22 L84 40 L74 33 L74 64 L26 64 L26 33 L16 40 L3 22 Z"
                fill={"url(#shirt-"+s.slot+")"} stroke="#bca6ff" strokeWidth="2"/>
              <path d="M28 8 L36 62 M72 8 L64 62" stroke="#62d7ff" strokeWidth="2" opacity=".65"/>
            </svg>
          </Box>
          <Box x={49} y={16} w={86} h={39}
            style={{alignItems:"center",justifyContent:"center",fontFamily:"Barlow Condensed",fontSize:28,fontWeight:700,color:"#ffffff"}}>
            {player?.number??"—"}</Box>
          <Box x={0} y={67} w={184} h={40} background="#0a1024" border="1px solid #7665be" radius={9}
            style={{alignItems:"center",justifyContent:"center",fontFamily:"Barlow Condensed",fontSize:25,fontWeight:700,color:white}}>
            {short(player?.name??"Libre",16)}</Box>
          <Box x={0} y={4} w={48} h={26} background="#56d6ff" radius={6}
            style={{alignItems:"center",justifyContent:"center",fontFamily:"Barlow Condensed",fontSize:16,fontWeight:700,color:"#071422"}}>{s.slot}</Box>
          {player&&confirmations[player.id]&&<ConfirmationBadge x={148} y={0} status={confirmations[player.id]}/>}
        </Box>;
      })}
    </Box>
    <Box x={28} y={1246} w={1024} h={182} background="#17152d" border="2px solid #644caa" radius={22}>
      <Label x={22} y={10} w={960} h={35} text="BANC DES REMPLAÇANTS" size={26} color="#b9a2ff"/>
      {data.bench.length===0&&<Label x={22} y={56} w={980} text="Aucun remplaçant" size={24}/>}
      {data.bench.map((id,i)=><Box key={id} x={22+(i%3)*330} y={55+Math.floor(i/3)*30} w={320} h={28}>
        {confirmations[id]&&<ConfirmationBadge x={0} y={1} size={24} status={confirmations[id]}/>}
        <Label x={confirmations[id]?31:0} y={0} w={285} h={28} text={short(byId.get(id)?.name??"Joueur",23)} size={22}/>
      </Box>)}
    </Box>
    <Label x={28} y={1433} w={1000} h={24} text="VERT · PRÉSENCE CONFIRMÉE     ROUGE · ABSENCE CONFIRMÉE" size={17} color="#b9a2ff"/>
  </div>;
  let debrief=debriefPoster({data,displayName,dateLabel,accent,logo,label});
  // Les sessions très détaillées gardent une orientation paysage sans supprimer de texte.
  if(kind==="debrief" && debrief.height>debrief.width*0.78) {
    debrief=debriefPoster({data,displayName,dateLabel,accent,logo,label,width:2880});
    if(debrief.height>debrief.width*0.78)
      debrief=debriefPoster({data,displayName,dateLabel,accent,logo,label,width:3600});
  }
  const width=kind==="composition"?1080:debrief.width;
  const height=kind==="composition"?1460:debrief.height;
  const img=kind==="composition"?poster:debrief.image;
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
