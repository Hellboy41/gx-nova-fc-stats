export type Announcement = {
  meetingTime:string; deadlineTime:string; competition:string; instructionsUrl:string; mentionEveryone:boolean;
};
export const defaultAnnouncement = ():Announcement => ({
  meetingTime:"20:50", deadlineTime:"19:00", competition:"VPG",
  instructionsUrl:"https://discord.com/channels/1145278930685792286/1324673431920443463",
  mentionEveryone:true,
});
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
  return {meetingTime:a.meetingTime,deadlineTime:a.deadlineTime,competition:a.competition.trim(),
    instructionsUrl:a.instructionsUrl,mentionEveryone:a.mentionEveryone};
}
const frenchTime=(t:string)=>t.slice(0,2)+"h"+t.slice(3);
export function formatAnnouncement(date:string,formation:string,a:Announcement):string {
  const day=date.slice(8,10)+"/"+date.slice(5,7);
  return [
    "📆 **COMPO DU "+day+"**",
    "🕘 **RDV À "+frenchTime(a.meetingTime).toUpperCase()+"**",
    "🏆 **"+a.competition+"**",
    "ℹ️ Dispositif de la composition · **"+formation+"**",
    "",
    "Merci de valider la composition avant "+frenchTime(a.deadlineTime)+" pour assurer votre présence. Sans confirmation, votre place pourra être attribuée à un remplaçant. ✅",
    ...(a.instructionsUrl?["","‼️ Veuillez prendre connaissance des consignes ici "+a.instructionsUrl+" avant de vous présenter en session."]:[]),
    "",
    "⚠️ Merci de vous installer dans un environnement calme et serein pour favoriser la concentration de chacun.",
    "",
    "🚫 Si vous êtes malades, fatigués ou indisponibles pour toute la session (présence de monde à la maison, absence de vocale…), merci de laisser votre place afin de favoriser les résultats de l’équipe.",
    ...(a.mentionEveryone?["","@everyone"]:[]),
  ].join("\n");
}
