import sharp from "sharp";
import { validAvatarUrl, validSnowflake } from "@/lib/discord/recruitment";

const MAX_BYTES=8_000_000;
const MAX_ENCODED=1_500_000;
export type RecruitmentAttachment={id?:string;url?:string;size?:number;content_type?:string};

export function validAttachmentUrl(value:unknown,id:string) {
  if(typeof value!=="string"||!validSnowflake(id)) return false;
  try {
    const url=new URL(value);
    // Les fichiers des commandes peuvent utiliser le chemin temporaire
    // /ephemeral-attachments/. Certains liens incluent aussi un identifiant de message.
    const match=url.pathname.match(/^\/(?:ephemeral-)?attachments\/(?:\d{1,24}\/){1,2}(\d{15,24})\/([^/]+)$/);
    if(url.protocol!=="https:"||url.hostname!=="cdn.discordapp.com"||url.port||url.username||url.password||url.hash||
       !match||match[1]!==id) return false;
    const filename=decodeURIComponent(match[2]);
    if(/[\/\\\u0000-\u001f]/.test(filename)||filename==="."||filename==="..") return false;
    return Array.from(url.searchParams.keys()).every(k=>["ex","is","hm"].includes(k));
  } catch { return false; }
}

async function readLimited(response:Response) {
  const size=Number(response.headers.get("content-length")??0);
  if(!response.ok||size>MAX_BYTES||!response.body) throw new Error("Photo indisponible ou trop volumineuse.");
  const reader=response.body.getReader(), chunks:Uint8Array[]=[];
  let total=0;
  try {
    for(;;) {
      const {done,value}=await reader.read();
      if(done) break;
      total+=value.byteLength;
      if(total>MAX_BYTES) throw new Error("Photo trop volumineuse (8 Mo maximum).");
      chunks.push(value);
    }
  } catch(err) {await reader.cancel().catch(()=>{});throw err;}
  if(!total) throw new Error("Photo vide.");
  return Buffer.concat(chunks,total);
}

export async function normalizeRecruitmentPhoto(bytes:Buffer) {
  try {
    const image=sharp(bytes,{limitInputPixels:20_000_000,failOn:"error"});
    const metadata=await image.metadata();
    if(!metadata.format||!["jpeg","png","webp"].includes(metadata.format)||(metadata.pages??1)>1)
      throw new Error("format");
    const result=await image.rotate().resize(768,768,{fit:"contain",background:"#10172b"}).flatten({background:"#10172b"})
      .webp({quality:90}).toBuffer();
    const encoded=result.toString("base64");
    if(encoded.length>MAX_ENCODED) throw new Error("taille");
    return encoded;
  } catch {
    throw new Error("Photo invalide. Utilise une image PNG, JPG ou WebP fixe de 8 Mo maximum.");
  }
}

export async function downloadRecruitmentPhoto(attachment:RecruitmentAttachment|undefined,id:string) {
  if(!attachment||(attachment.id!==undefined&&attachment.id!==id))
    throw new Error("Pièce jointe Discord introuvable. Ajoute de nouveau la photo à la commande.");
  if(!validAttachmentUrl(attachment.url,id))
    throw new Error("Adresse de la photo Discord non reconnue. Ajoute de nouveau la photo à la commande.");
  if(attachment.size!==undefined && (!Number.isSafeInteger(attachment.size)||attachment.size<1||attachment.size>MAX_BYTES))
    throw new Error("Photo trop volumineuse ou taille invalide. Maximum 8 Mo.");
  let response:Response;
  try {
    response=await fetch(attachment.url!,{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)});
  } catch {
    throw new Error("Téléchargement de la photo Discord impossible. Ajoute de nouveau la photo.");
  }
  if(!response.ok) throw new Error("Discord n’a pas fourni la photo (HTTP "+response.status+"). Ajoute-la de nouveau.");
  return normalizeRecruitmentPhoto(await readLimited(response));
}

export async function recruitmentPortrait(avatarUrl:string,customPhoto?:string|null) {
  let bytes:Buffer;
  if(customPhoto!=null) {
    if(customPhoto.length>MAX_ENCODED||customPhoto.length<4||!/^[A-Za-z0-9+/]+={0,2}$/.test(customPhoto))
      throw new Error("Photo enregistrée invalide.");
    bytes=Buffer.from(customPhoto,"base64");
    const metadata=await sharp(bytes,{limitInputPixels:20_000_000}).metadata();
    if(metadata.format!=="webp"||metadata.width!==768||metadata.height!==768)
      throw new Error("Photo enregistrée invalide.");
  } else {
    if(!validAvatarUrl(avatarUrl)) throw new Error("Photo Discord invalide.");
    const response=await fetch(avatarUrl,{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)});
    bytes=await readLimited(response);
  }
  return sharp(bytes,{limitInputPixels:20_000_000,failOn:"error"}).rotate()
    .resize(860,860,{fit:"cover"}).png().toBuffer();
}
