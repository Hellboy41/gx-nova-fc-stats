import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { compositionFormation, type Composition, type PublicationKind } from "@/lib/composition/model";
import type { AtyomRoster } from "@/lib/platform/rosters";
import { createAdminClient } from "@/lib/supabase/admin";

const ink = "#071422", panel = "#102536", gold = "#facc46", white = "#f4f8fc", muted = "#a9c2d2";
const safeColor = (v:string,fallback:string) => /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
const short = (s:string,n:number) => s.length > n ? s.slice(0,n-1) + "…" : s;
function wrap(value:string, width:number) {
  const lines:string[] = [];
  for (const paragraph of value.split(/\n/)) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      if (line && (line + " " + word).length > width) { lines.push(line); line = ""; }
      let rest = word;
      while (rest.length > width) { if (line) { lines.push(line); line = ""; } lines.push(rest.slice(0,width)); rest = rest.slice(width); }
      if (rest) line = line ? line + " " + rest : rest;
    }
    if (line) lines.push(line);
  }
  return lines;
}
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
async function logoFor(roster:AtyomRoster) {
  try {
    let bytes:Buffer;
    if(roster.id==="gx-nova-legacy") {
      bytes=await readFile(path.join(process.cwd(),"public","logo-gx-nova.png"));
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
export async function renderCompositionImage(roster:AtyomRoster,date:string,kind:PublicationKind,data:Composition) {
  const accent=safeColor(roster.primary_color,"#22d3ee"), logo=await logoFor(roster);
  const slots=compositionFormation(data.formation)!.slots;
  const byId=new Map(data.players.map(p=>[p.id,p]));
  const dateLabel=new Intl.DateTimeFormat("fr-FR",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"})
    .format(new Date(date+"T12:00:00Z"));
  const label=roster.id==="gx-nova-legacy" ? "L’ŒIL DE NØVA" : "DÉBRIEF DE SESSION";
  const width=kind==="composition"?1080:1600;
  let height=kind==="composition"?1420:1200;
  const rows=slots.map(s=>{
    const p=byId.get(data.assignments[s.slot]), r=data.debrief.ratings[s.slot];
    const lines=wrap(r?.comment || "Appréciation non renseignée.",67);
    return {slot:s.slot,player:p,rating:r?.rating ?? null,lines,height:Math.max(65,lines.length*23+22)};
  });
  const rowTotal=rows.reduce((n,r)=>n+r.height+4,0);
  const sections=[["BILAN COLLECTIF",data.debrief.summary],["MESSAGE DU STAFF",data.debrief.staff]] as const;
  const sectionLines=sections.map(([,v])=>wrap(v || "À compléter.",92));
  const topRows=130+sectionLines.reduce((n,l)=>n+Math.max(78, l.length*26+46)+12,0)+44;
  const leftSections=[data.debrief.strengths,data.debrief.improvements].map(v=>wrap(v || "À compléter.",43));
  const leftHeights=leftSections.map(lines=>Math.max(100,lines.length*26+48));
  if(kind==="debrief") height=Math.max(1200,topRows+rowTotal+35,897+leftHeights[0]+12+leftHeights[1]+35);
  const pitchH=650;
  let rowY=topRows;
  let sectionY=130;
  const sectionsUI=sections.map(([title],i)=>{
    const y=sectionY, h=Math.max(78,sectionLines[i].length*26+46);sectionY+=h+12;
    return <Box key={title} x={550} y={y} w={1010} h={h} background={panel} border={"1px solid "+accent+"77"} radius={12}>
      <Label x={18} y={4} w={960} h={30} text={title} size={19} color={gold}/>
      <Lines x={18} y={35} w={974} lines={sectionLines[i]} size={20} lineHeight={26}/>
    </Box>;
  });
  const rowUI=rows.map((r)=>{
    const y=rowY;rowY+=r.height+4;
    return <Box key={r.slot} x={550} y={y} w={1010} h={r.height} background={panel} radius={8}>
      <Label x={9} y={8} w={65} h={34} text={r.slot} size={17} color={accent}/>
      <Label x={76} y={8} w={156} h={34} text={short(r.player?.name ?? "Libre",14)} size={18}/>
      <Box x={234} y={10} w={55} h={34} background={tone(r.rating)} radius={7}
        style={{alignItems:"center",justifyContent:"center",fontSize:18,fontWeight:900,color:ink}}>{score(r.rating)}</Box>
      <Lines x={301} y={8} w={698} lines={r.lines} size={17} lineHeight={23}/>
    </Box>;
  });
  const best=byId.get(data.assignments[data.debrief.bestSlot]);
  const img=<div style={{display:"flex",position:"relative",width,height,backgroundColor:ink,color:white,fontFamily:"sans-serif"}}>
    <Box x={0} y={0} w={width} h={8} background={accent}/>
    <Box x={32} y={24} w={80} h={80} background={panel} border={"2px solid "+accent} radius={15}
      style={{alignItems:"center",justifyContent:"center",fontSize:28,fontWeight:900,color:gold}}>
      {logo?<img src={logo} alt="" width={72} height={72} style={{objectFit:"contain"}}/>:roster.name.slice(0,2).toUpperCase()}
    </Box>
    <Label x={130} y={20} w={width-160} h={38} text={short(roster.name.toUpperCase()+"  •  "+dateLabel,75)} size={24} color={gold}/>
    <Label x={130} y={56} w={width-160} h={52} text={kind==="composition"?"COMPOSITION  ·  "+data.formation:label+"  ·  "+data.formation} size={43} italic/>
    {kind==="composition"?<>
      <Pitch data={{...data,debrief:{...data.debrief,ratings:{}}}} x={48} y={135} w={984} h={1030} accent={accent}/>
      <Label x={48} y={1190} w={980} text="REMPLAÇANTS" color={gold} size={24}/>
      <Lines x={48} y={1228} w={980} lines={wrap(data.bench.map(id=>byId.get(id)?.name ?? "").join(" · ") || "Aucun",65).slice(0,4)} size={22}/>
    </>:<>
      <Pitch data={data} x={28} y={130} w={500} h={pitchH} accent={accent}/>
      <Box x={28} y={800} w={500} h={83} background={panel} border={"1px solid "+gold} radius={12}>
        <Label x={14} y={4} w={470} text="HOMME DE LA SESSION" size={18} color={gold}/>
        <Label x={14} y={36} w={470} text={best?best.name+"  ·  "+score(data.debrief.ratings[data.debrief.bestSlot]?.rating)+"/10":"À désigner"} size={22}/>
      </Box>
      {[["POINTS FORTS",data.debrief.strengths,"#40d891"],["AXES DE PROGRÈS",data.debrief.improvements,"#ff7180"]].map(([title,,color],i)=>
        <Box key={title} x={28} y={897+(i?leftHeights[0]+12:0)} w={500} h={leftHeights[i]} background={panel} border={"1px solid "+color} radius={12}>
          <Label x={13} y={4} w={474} text={title} size={19} color={color}/>
          <Lines x={13} y={39} w={474} lines={leftSections[i]} size={17} lineHeight={26}/>
        </Box>)}
      {sectionsUI}
      <Label x={550} y={topRows-40} w={1000} h={36} text="APPRÉCIATIONS INDIVIDUELLES" size={23} color={gold}/>
      {rowUI}
    </>}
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
