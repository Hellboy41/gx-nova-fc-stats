import { announcementOf, type Composition } from "@/lib/composition/model";
import { messageTemplateOf } from "@/lib/composition/announcement";

/** Les notes et le bilan du débrief ne modifient pas la publication Compo. */
function compositionContent(data:Composition) {
  const selected=new Set([...Object.values(data.assignments),...data.bench]);
  const players=data.players.filter(p=>selected.has(p.id))
    .map(p=>[p.id,p.name,p.number,p.discordId??null])
    .sort(([a],[b])=>String(a).localeCompare(String(b)));
  const assignments=Object.entries(data.assignments).sort(([a],[b])=>a.localeCompare(b));
  const announcement=announcementOf(data);
  return JSON.stringify([data.formation,assignments,data.bench,players,
    announcement.meetingTime,announcement.deadlineTime,announcement.competition,
    announcement.instructionsUrl,announcement.mentionEveryone,messageTemplateOf(announcement)]);
}
export function compositionPublicationChanged(before:Composition,after:Composition) {
  return compositionContent(before)!==compositionContent(after);
}
