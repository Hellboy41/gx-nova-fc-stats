import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { logoFor } from "@/lib/composition/render";
import { recruitmentPortrait } from "@/lib/discord/recruitment-photo";
import type { AtyomRoster } from "@/lib/platform/rosters";

export type RecruitmentVisual={playerName:string;position:string;number:number|null;avatarUrl:string;customPhoto?:string|null};
const W=2160,H=1215;
function Box({x,y,w,h,children,style}:{x:number;y:number;w:number;h:number;children?:React.ReactNode;style?:React.CSSProperties}) {
  return <div style={{display:"flex",position:"absolute",left:x,top:y,width:w,height:h,overflow:"hidden",...style}}>{children}</div>;
}
function Label({x,y,w,h,text,size,color="#f4f8fc",italic=false}:{x:number;y:number;w:number;h:number;text:string;size:number;color?:string;italic?:boolean}) {
  return <Box {...{x,y,w,h}} style={{alignItems:"center",fontFamily:"Barlow Condensed",fontSize:size,
    fontWeight:italic?800:700,fontStyle:italic?"italic":"normal",color,whiteSpace:"nowrap"}}>{text}</Box>;
}
function nameLines(value:string) {
  const name=value.toLocaleUpperCase("fr-FR");
  const width=(s:string)=>Array.from(s).reduce((sum,c)=>sum+(/[MWŒ@]/.test(c)?0.88:/[I1 .,'|]/.test(c)?0.34:0.61),0);
  let size=172;
  while(width(name)*size>925&&size>105) size-=2;
  if(width(name)*size<=925) return {size,lines:[name]};
  size=120;
  const chars=Array.from(name);
  let cut=1;
  for(let i=1;i<chars.length;i++) if(Math.abs(width(chars.slice(0,i).join(""))-width(chars.slice(i).join(""))) <
    Math.abs(width(chars.slice(0,cut).join(""))-width(chars.slice(cut).join("")))) cut=i;
  const spaceBefore=name.lastIndexOf(" ",cut),spaceAfter=name.indexOf(" ",cut);
  const space=spaceBefore>0&&cut-spaceBefore<5?spaceBefore:spaceAfter>=0&&spaceAfter-cut<5?spaceAfter:-1;
  if(space>0) cut=space;
  const lines=[chars.slice(0,cut).join("").trim(),chars.slice(cut).join("").trim()];
  while(Math.max(...lines.map(width))*size>925&&size>60) size-=2;
  return {size,lines};
}
export function recruitmentPoster(roster:AtyomRoster,draft:RecruitmentVisual,avatar:string,logo:string|null) {
  const nova=roster.id==="gx-nova-legacy";
  const name=nova?"AY NOVA":roster.name;
  const primary=nova?"#00aaff":/^#[0-9a-f]{6}$/i.test(roster.primary_color)?roster.primary_color:"#22d3ee";
  const secondary=nova?"#d740ff":/^#[0-9a-f]{6}$/i.test(roster.secondary_color)?roster.secondary_color:"#8b5cf6";
  const player=nameLines(draft.playerName),lineHeight=player.size+10;
  const nameY=player.lines.length===1?388:355;
  return <div style={{display:"flex",position:"relative",width:W,height:H,backgroundColor:"#080d1a",color:"#f4f8fc"}}>
    <Box x={0} y={0} w={W} h={H}>
      <svg width={W} height={H} viewBox="0 0 2160 1215">
        <defs>
          <linearGradient id="background" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#112d48"/><stop offset="46%" stopColor="#0b1325"/><stop offset="100%" stopColor="#201038"/>
          </linearGradient>
          <linearGradient id="accent" x1="0" y1="0" x2="1" y2=".6">
            <stop offset="0%" stopColor={primary}/><stop offset="54%" stopColor="#7958ff"/><stop offset="100%" stopColor={secondary}/>
          </linearGradient>
          <radialGradient id="light">
            <stop offset="0%" stopColor={primary} stopOpacity=".23"/><stop offset="100%" stopColor={primary} stopOpacity="0"/>
          </radialGradient>
          <pattern id="dots" width="17" height="17" patternUnits="userSpaceOnUse">
            <circle cx="3" cy="3" r="1.5" fill="#b9c9ff"/>
          </pattern>
        </defs>
        <rect width="2160" height="1215" fill="url(#background)"/>
        <ellipse cx="550" cy="320" rx="840" ry="500" fill="url(#light)"/>
        <path d="M1670 170 H2160 V625 L1880 625Z" fill="url(#dots)" opacity=".10"/>
        <path d="M1180 1215 L2160 330 L2160 570 L1450 1215Z" fill={secondary} opacity=".08"/>
        <path d="M1380 1215 L2160 550 L2160 590 L1440 1215Z" fill={secondary} opacity=".22"/>
        <path d="M0 955 L900 0 H1060 L0 1120Z" fill={primary} opacity=".07"/>
        {Array.from({length:18},(_,i)=><path key={i} d={`M${1180+i*65} 1215 l${650} -700`} stroke="#a9b5ff" strokeWidth="2" opacity=".065"/>)}
        {Array.from({length:6},(_,i)=><path key={i} d={`M1100 ${1000+i*25} H2160`} stroke="#b3a5ff" strokeWidth="2" opacity=".06"/>)}
        <path d="M0 0 H2160 V9 H0Z" fill="url(#accent)"/>
        <path d="M67 185 H1035 L1061 211 V1128 L1034 1155 H67Z" fill="#121a31" stroke="url(#accent)" strokeWidth="4"/>
        <path d="M78 196 H1027 L1048 217 V1121 L1027 1143 H78Z" fill="none" stroke="#b8baff" strokeWidth="2" opacity=".35"/>
        <path d="M67 310 V185 H270 M867 1155 H1034 L1061 1128 V1020" fill="none" stroke="url(#accent)" strokeWidth="9"/>
        <path d="M84 340 V224 M1043 1015 V1100" stroke={secondary} strokeWidth="3" opacity=".8"/>
        <path d="M1830 930 H2080 V1115 H1830Z" fill="url(#dots)" opacity=".08"/>
        <rect x="1110" y="695" width="960" height="5" fill="url(#accent)"/>
        <path d="M1110 710 H1420" stroke={primary} strokeWidth="2" opacity=".5"/>
        <path d="M1110 1045 H2070" stroke="#7483af" strokeWidth="2" opacity=".4"/>
        <path d="M67 1176 H2090" stroke="#9e9cc9" strokeWidth="2" opacity=".3"/>
      </svg>
    </Box>
    <Box x={68} y={40} w={112} h={112} style={{alignItems:"center",justifyContent:"center",borderRadius:18,
      backgroundColor:"#111a31",border:"2px solid "+primary}}>
      {logo?<img src={logo} alt="" width={96} height={96} style={{objectFit:"contain"}}/>:name.slice(0,2)}
    </Box>
    <Label x={207} y={43} w={1120} h={49} text={name.toUpperCase()+"  /  CLUB PRO"} size={39} color="#d3d5ff"/>
    <Label x={207} y={94} w={1100} h={44} text="COMMUNIQUÉ OFFICIEL" size={32} color="#93acc8"/>
    <Box x={1600} y={54} w={490} h={77} style={{borderRadius:12,border:"2px solid #536484",backgroundColor:"#101c30",
      alignItems:"center",justifyContent:"center",fontFamily:"Barlow Condensed",fontWeight:700,fontSize:32,color:"#c4d2ec"}}>MERCATO  /  SIGNATURE</Box>
    <Box x={111} y={225} w={906} h={906} style={{border:"3px solid "+primary,borderRadius:24,backgroundColor:"#0b1325",
      alignItems:"center",justifyContent:"center"}}>
      <Box x={11} y={11} w={878} h={878} style={{borderRadius:16}}>
        <img src={avatar} alt="" width={878} height={878} style={{objectFit:"cover"}}/>
      </Box>
    </Box>
    <Label x={1110} y={246} w={950} h={57} text="NOUVELLE RECRUE" size={42} color="#a9b9ff"/>
    <Label x={1106} y={301} w={950} h={65} text="BIENVENUE AU CLUB" size={54} color="#f4f8fc" italic/>
    {player.lines.map((line,i)=><Label key={i} x={1105} y={nameY+i*lineHeight} w={970} h={lineHeight}
      text={line} size={player.size} color="#ffffff" italic/>)}
    <Box x={1110} y={752} w={draft.number===null?500:440} h={116} style={{borderRadius:18,
      backgroundColor:"#17243d",border:"2px solid "+primary}}>
      <Label x={25} y={9} w={390} h={96} text={"POSTE  ·  "+draft.position} size={45} color="#d6e8ff"/>
    </Box>
    {draft.number!==null&&<Box x={1575} y={752} w={420} h={116} style={{borderRadius:18,
      backgroundColor:"#251c40",border:"2px solid "+secondary}}>
      <Label x={25} y={9} w={360} h={96} text={"N°  "+draft.number} size={48} color="#ecd6ff"/>
    </Box>}
    <Label x={1110} y={931} w={690} h={78} text={name.toUpperCase()} size={name.length>18?42:62} color="#d1c6ff" italic/>
    <Label x={1110} y={1060} w={690} h={51} text="SOUS LES COULEURS DU CLUB" size={32} color="#9cb1d5"/>
    {logo&&<Box x={1850} y={922} w={205} h={205} style={{borderRadius:30,border:"2px solid #58648d",
      backgroundColor:"#111b32",alignItems:"center",justifyContent:"center"}}>
      <img src={logo} alt="" width={164} height={164} style={{objectFit:"contain"}}/>
    </Box>}
    <Label x={70} y={1179} w={950} h={31} text="ATYOM  /  ESPORT" size={22} color="#97a7c3"/>
  </div>;
}
export async function renderRecruitmentImage(roster:AtyomRoster,draft:RecruitmentVisual) {
  const portrait=await recruitmentPortrait(draft.avatarUrl,draft.customPhoto);
  const avatar="data:image/png;base64,"+portrait.toString("base64"),logo=await logoFor(roster);
  const fontDir=path.join(process.cwd(),"public","fonts","barlow");
  const [bold,italic]=await Promise.all([readFile(path.join(fontDir,"bold.woff")),readFile(path.join(fontDir,"bold-italic.woff"))]);
  const image=new ImageResponse(recruitmentPoster(roster,draft,avatar,logo),{width:W,height:H,fonts:[
    {name:"Barlow Condensed",data:new Uint8Array(bold).buffer,weight:700,style:"normal"},
    {name:"Barlow Condensed",data:new Uint8Array(italic).buffer,weight:800,style:"italic"},
  ]});
  return new Uint8Array(await image.arrayBuffer());
}
