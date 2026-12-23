import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { logoFor } from "@/lib/composition/render";
import { validAvatarUrl } from "@/lib/discord/recruitment";
import type { AtyomRoster } from "@/lib/platform/rosters";

export type RecruitmentVisual={playerName:string;position:string;number:number|null;avatarUrl:string};
const W=2160,H=1215;
function Box({x,y,w,h,children,style}:{
  x:number;y:number;w:number;h:number;children?:React.ReactNode;style?:React.CSSProperties;
}) {
  return <div style={{display:"flex",position:"absolute",left:x,top:y,width:w,height:h,overflow:"hidden",...style}}>{children}</div>;
}
function Label({x,y,w,h,text,size,color="#f4f8fc",italic=false}:{
  x:number;y:number;w:number;h:number;text:string;size:number;color?:string;italic?:boolean;
}) {
  return <Box {...{x,y,w,h}} style={{alignItems:"center",fontFamily:"Barlow Condensed",fontSize:size,
    fontWeight:italic?800:700,fontStyle:italic?"italic":"normal",color}}>{text}</Box>;
}
export function recruitmentPoster(roster:AtyomRoster,draft:RecruitmentVisual,avatar:string,logo:string|null) {
  const name=roster.id==="gx-nova-legacy"?"AY NOVA":roster.name;
  const accent=/^#[0-9a-f]{6}$/i.test(roster.primary_color)?roster.primary_color:"#22d3ee";
  const teamAccent=roster.id==="gx-nova-legacy"?"#a579ff":accent;
  const shirtStart=roster.id==="gx-nova-legacy"?"#078ad9":accent;
  const shirtEnd=roster.id==="gx-nova-legacy"?"#a029d5":
    /^#[0-9a-f]{6}$/i.test(roster.secondary_color)?roster.secondary_color:teamAccent;
  const playerSize=draft.playerName.length>24?72:draft.playerName.length>15?88:112;
  return <div style={{display:"flex",position:"relative",width:W,height:H,backgroundColor:"#090c1b",color:"#f4f8fc"}}>
    <Box x={0} y={0} w={W} h={10} style={{background:"linear-gradient(90deg, #00aaff, #7951ff, #d400eb)"}}/>
    <Box x={0} y={0} w={W} h={H}>
      <svg width={W} height={H} viewBox="0 0 2160 1215">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0d2943"/><stop offset="55%" stopColor="#101226"/><stop offset="100%" stopColor="#29114a"/>
          </linearGradient>
          <linearGradient id="edge" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#00aaff"/><stop offset="55%" stopColor="#7951ff"/><stop offset="100%" stopColor="#e400ef"/>
          </linearGradient>
        </defs>
        <rect x="0" y="12" width="2160" height="1203" fill="url(#bg)"/>
        {Array.from({length:12},(_,i)=><path key={i} d={`M${-500+i*90} 1215 L${380+i*90} 0`} stroke="#77aaff" strokeWidth="2" opacity=".12"/>)}
        <path d="M70 1115 L920 100 L1120 100 L270 1115 Z" fill="#5842bc" opacity=".17"/>
        <path d="M1390 1215 L2160 320 L2160 580 L1620 1215 Z" fill="url(#edge)" opacity=".18"/>
        <path d="M1080 1060 H2050" stroke="url(#edge)" strokeWidth="4"/>
      </svg>
    </Box>
    <Box x={50} y={45} w={110} h={110} style={{borderRadius:20,backgroundColor:"#17142c",border:"2px solid "+teamAccent,
      alignItems:"center",justifyContent:"center"}}>
      {logo?<img src={logo} alt="" width={94} height={94} style={{objectFit:"contain"}}/>:name.slice(0,2)}
    </Box>
    <Label x={185} y={48} w={1600} h={42} text={name.toUpperCase()+"  •  CLUB PRO"} size={32} color="#b9a2ff"/>
    <Label x={185} y={93} w={1600} h={58} text="COMMUNIQUÉ DU CLUB" size={45} italic/>
    <Box x={55} y={195} w={915} h={948} style={{border:"2px solid "+teamAccent,borderRadius:34,backgroundColor:"#13132d"}}/>
    <Box x={125} y={507} w={775} h={612}>
      <svg width="775" height="612" viewBox="0 0 775 612">
        <defs>
          <linearGradient id="shirt" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={shirtStart}/><stop offset="42%" stopColor="#4731a6"/><stop offset="100%" stopColor={shirtEnd}/>
          </linearGradient>
          <linearGradient id="shade" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#071422" stopOpacity=".5"/><stop offset="45%" stopColor="#ffffff" stopOpacity=".12"/>
            <stop offset="100%" stopColor="#071422" stopOpacity=".5"/>
          </linearGradient>
        </defs>
        <path d="M202 60 L300 24 Q387 106 475 24 L573 60 L755 205 L653 341 L558 282 L558 590 L217 590 L217 282 L122 341 L20 205 Z"
          fill="url(#shirt)" stroke="#bca7ff" strokeWidth="7" strokeLinejoin="round"/>
        <path d="M202 60 L300 24 Q387 106 475 24 L573 60 L755 205 L653 341 L558 282 L558 590 L217 590 L217 282 L122 341 L20 205 Z" fill="url(#shade)"/>
        <path d="M300 24 Q387 106 475 24 L463 59 Q387 134 312 59 Z" fill="#11152d" stroke="#88ddff" strokeWidth="5"/>
        <path d="M202 69 L217 282 M573 69 L558 282 M37 208 L132 322 M738 208 L643 322 M218 560 H557" fill="none" stroke="#80dfff" strokeWidth="5" opacity=".7"/>
        {Array.from({length:5},(_,i)=><path key={i} d={`M${226+i*64} 555 l90 -220`} stroke="#e5c7ff" strokeWidth="12" opacity=".12"/>)}
      </svg>
    </Box>
    {logo&&<Box x={605} y={837} w={82} h={82} style={{alignItems:"center",justifyContent:"center"}}>
      <img src={logo} alt="" width={76} height={76} style={{objectFit:"contain"}}/>
    </Box>}
    <Box x={298} y={245} w={430} h={430} style={{borderRadius:215,backgroundColor:teamAccent,
      alignItems:"center",justifyContent:"center"}}>
      <Box x={9} y={9} w={412} h={412} style={{borderRadius:206}}>
        <img src={avatar} alt="" width={412} height={412} style={{objectFit:"cover"}}/>
      </Box>
    </Box>
    <Label x={1030} y={260} w={1040} h={50} text="NOUVELLE RECRUE" size={38} color="#b9a2ff"/>
    <Label x={1020} y={315} w={1100} h={105} text="BIENVENUE" size={94} italic/>
    <Box x={1030} y={445} w={1040} h={8} style={{background:"linear-gradient(90deg, #00aaff, #7951ff, #d400eb)"}}/>
    <Label x={1025} y={495} w={1070} h={145} text={draft.playerName.toUpperCase()} size={playerSize} italic/>
    <Box x={1030} y={715} w={465} h={116} style={{backgroundColor:"#221842",borderRadius:18,border:"2px solid "+teamAccent,alignItems:"center"}}>
      <Label x={24} y={10} w={410} h={92} text={"POSTE  ·  "+draft.position} size={43} color="#d8caff"/>
    </Box>
    {draft.number!==null&&<Box x={1520} y={715} w={400} h={116} style={{backgroundColor:"#17334a",borderRadius:18,border:"2px solid #63d8ff"}}>
      <Label x={24} y={10} w={350} h={92} text={"N°  "+draft.number} size={43} color="#7edaff"/>
    </Box>}
    <Label x={1030} y={930} w={1030} h={68} text={name.toUpperCase()} size={52} color="#b9a2ff"/>
    <Label x={1030} y={1005} w={1030} h={48} text="SOUS LES COULEURS DU CLUB" size={30} color="#7edaff"/>
  </div>;
}
export async function renderRecruitmentImage(roster:AtyomRoster,draft:RecruitmentVisual) {
  if(!validAvatarUrl(draft.avatarUrl)) throw new Error("Photo Discord invalide.");
  const response=await fetch(draft.avatarUrl,{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)});
  if(!response.ok || Number(response.headers.get("content-length")??0)>8_000_000) throw new Error("Photo Discord indisponible.");
  const bytes=Buffer.from(await response.arrayBuffer());
  if(bytes.length>8_000_000) throw new Error("Photo Discord trop volumineuse.");
  const portrait=await sharp(bytes,{limitInputPixels:20_000_000}).rotate().resize(412,412,{fit:"cover"}).png().toBuffer();
  const avatar="data:image/png;base64,"+portrait.toString("base64"),logo=await logoFor(roster);
  const fontDir=path.join(process.cwd(),"public","fonts","barlow");
  const [bold,italic]=await Promise.all([readFile(path.join(fontDir,"bold.woff")),readFile(path.join(fontDir,"bold-italic.woff"))]);
  const image=new ImageResponse(recruitmentPoster(roster,draft,avatar,logo),{width:W,height:H,fonts:[
    {name:"Barlow Condensed",data:new Uint8Array(bold).buffer,weight:700,style:"normal"},
    {name:"Barlow Condensed",data:new Uint8Array(italic).buffer,weight:800,style:"italic"},
  ]});
  return new Uint8Array(await image.arrayBuffer());
}
