export type Announcement = {
  meetingTime:string; deadlineTime:string; competition:string; instructionsUrl:string; mentionEveryone:boolean;
  messageTemplate?:string;
};
export const DEFAULT_MESSAGE_TEMPLATE = [
  "📆 **COMPO DU {date}**",
  "🕘 **RDV À {heure_rdv}**",
  "🏆 **{competition}**",
  "ℹ️ Dispositif de la composition · **{formation}**",
  "",
  "Merci de valider la composition avant {heure_limite} pour assurer votre présence. Sans confirmation, votre place pourra être attribuée à un remplaçant. ✅",
  "{consignes}",
  "",
  "⚠️ Merci de vous installer dans un environnement calme et serein pour favoriser la concentration de chacun.",
  "",
  "🚫 Si vous êtes malades, fatigués ou indisponibles pour toute la session (présence de monde à la maison, absence de vocale…), merci de laisser votre place afin de favoriser les résultats de l’équipe.",
].join("\n");
export const defaultAnnouncement = ():Announcement => ({
  meetingTime:"20:50", deadlineTime:"19:00", competition:"VPG",
  instructionsUrl:"https://discord.com/channels/1145278930685792286/1324673431920443463",
  mentionEveryone:true, messageTemplate:DEFAULT_MESSAGE_TEMPLATE,
});
export const messageTemplateOf = (a:Announcement) => a.messageTemplate ?? DEFAULT_MESSAGE_TEMPLATE;
const timePattern=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
const channelPattern=/^https:\/\/discord\.com\/channels\/\d{15,24}\/\d{15,24}(?:\/\d{15,24})?$/;
export function validateAnnouncement(raw:unknown):Announcement|null {
  if(!raw || typeof raw!=="object" || Array.isArray(raw)) return null;
  const a=raw as Record<string,unknown>;
  if(typeof a.meetingTime!=="string" || !timePattern.test(a.meetingTime) ||
     typeof a.deadlineTime!=="string" || !timePattern.test(a.deadlineTime) ||
     typeof a.competition!=="string" || !/^[\p{L}\p{N} ._()/-]{1,40}$/u.test(a.competition.trim()) ||
     typeof a.instructionsUrl!=="string" || (a.instructionsUrl!=="" && !channelPattern.test(a.instructionsUrl)) ||
     typeof a.mentionEveryone!=="boolean") return null;
  const template=a.messageTemplate===undefined?DEFAULT_MESSAGE_TEMPLATE:a.messageTemplate;
  if(typeof template!=="string" || !template.trim() || template.length>2000 ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(template)) return null;
  const result:Announcement={meetingTime:a.meetingTime,deadlineTime:a.deadlineTime,competition:a.competition.trim(),
    instructionsUrl:a.instructionsUrl,mentionEveryone:a.mentionEveryone,messageTemplate:template.replace(/\r\n?/g,"\n")};
  // Vérifie aussi le texte après remplacement des variables.
  const formatted=formatAnnouncement("2000-12-31","4-1-2-1-2",result);
  if(!formatted.trim() || formatted.length>2000) return null;
  return result;
}
const frenchTime=(t:string)=>t.slice(0,2)+"h"+t.slice(3);
export function formatAnnouncement(date:string,formation:string,a:Announcement):string {
  const consignes=a.instructionsUrl?"‼️ Veuillez prendre connaissance des consignes ici "+a.instructionsUrl+" avant de vous présenter en session.":"";
  const values:Record<string,string>={
    date:date.slice(8,10)+"/"+date.slice(5,7), heure_rdv:frenchTime(a.meetingTime).toUpperCase(),
    heure_limite:frenchTime(a.deadlineTime), competition:a.competition, formation,
    consignes, lien_consignes:a.instructionsUrl,
  };
  let content=messageTemplateOf(a).split("\n").flatMap(line=>{
    if(line.trim()==="{consignes}") return consignes?["",consignes]:[];
    return [line.replace(/\{(date|heure_rdv|heure_limite|competition|formation|consignes|lien_consignes)\}/g,
      (_,key:string)=>values[key])];
  }).join("\n").replace(/@here/gi,"@\u200bhere");
  if(!a.mentionEveryone) content=content.replace(/@everyone/gi,"").trimEnd();
  else if(!/@everyone/i.test(content)) content=content.trimEnd()+"\n\n@everyone";
  return content;
}
