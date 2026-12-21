import { ImageResponse } from "next/og";
import { createElement as element } from "react";
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { validSessionDate } from "@/lib/composition/model";

export const runtime="nodejs";
export async function GET(request:Request) {
  const date=new URL(request.url).searchParams.get("date");
  if(!validSessionDate(date)) return new Response(null,{status:400});
  const day=new Intl.DateTimeFormat("fr-FR",{weekday:"long",timeZone:"UTC"})
    .format(new Date(date+"T12:00:00Z")).toUpperCase();
  const [font,logo]=await Promise.all([
    readFile(path.join(process.cwd(),"public/fonts/barlow/bold-italic.woff")),
    sharp(await readFile(path.join(process.cwd(),"public/branding/ay-nova.webp")))
      .resize(230,230,{fit:"inside"}).png().toBuffer(),
  ]);
  const block=(style:Record<string,string|number>,text:string)=>element("div",{style:{display:"flex",position:"absolute",...style}},text);
  const scene=element("div",{style:{display:"flex",position:"relative",width:960,height:300,overflow:"hidden",
      background:"linear-gradient(115deg, #07142e 0%, #17113a 52%, #500c67 100%)",color:"#fff",
      fontFamily:"Barlow Condensed"}},
    block({left:0,top:0,width:960,height:6,background:"linear-gradient(90deg, #00aaff, #7255ff, #d400eb)"},""),
    block({left:42,top:30,fontSize:24,color:"#7fdcff"},"CLUB PRO · DISPONIBILITÉS"),
    block({left:42,top:62,fontSize:92},day),
    block({left:43,top:192,fontSize:39,color:"#c5a6ff"},"AY NOVA"),
    element("img",{src:"data:image/png;base64,"+logo.toString("base64"),alt:"",width:245,height:245,
      style:{position:"absolute",right:65,top:28,objectFit:"contain"}}),
  );
  return new ImageResponse(scene,{width:960,height:300,
    fonts:[{name:"Barlow Condensed",data:new Uint8Array(font).buffer,weight:800,style:"italic"}],
    headers:{"Cache-Control":"public, max-age=86400, s-maxage=604800"}});
}
