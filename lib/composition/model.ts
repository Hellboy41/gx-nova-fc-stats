import { ROSTER_FORMATIONS, type Formation } from "@/lib/platform/roster-formations";
import { defaultAnnouncement, validateAnnouncement, type Announcement } from "@/lib/composition/announcement";
import { DEFAULT_DEBRIEF_MESSAGE, validateDebriefMessageTemplate } from "@/lib/composition/debrief-announcement";

const position = (slot: string, x: number, y: number) => ({ slot, label: slot, x, y });
const extra: Formation[] = [
  { name: "3-4-1-2", slots: [
    position("ATG",35,16),position("ATD",65,16),position("MOC",50,33),
    position("MG",13,47),position("MCG",37,50),position("MCD",63,50),position("MD",87,47),
    position("DCG",25,73),position("DC",50,75),position("DCD",75,73),position("GK",50,89),
  ]},
  { name: "4-1-2-1-2", slots: [
    position("ATG",35,16),position("ATD",65,16),position("MOC",50,32),
    position("MCG",28,46),position("MCD",72,46),position("MDC",50,59),
    position("DG",12,72),position("DCG",37,74),position("DCD",63,74),position("DD",88,72),position("GK",50,89),
  ]},
  { name: "5-3-2", slots: [
    position("ATG",35,17),position("ATD",65,17),position("MCG",25,45),position("MC",50,49),position("MCD",75,45),
    position("DG",9,68),position("DCG",30,74),position("DC",50,76),position("DCD",70,74),position("DD",91,68),position("GK",50,89),
  ]},
];
export const COMPOSITION_FORMATIONS = [...ROSTER_FORMATIONS, ...extra];
export const compositionFormation = (name: string) => COMPOSITION_FORMATIONS.find(f => f.name === name);
export const AVAILABILITY = ["unknown", "available", "maybe", "absent"] as const;
export type Availability = typeof AVAILABILITY[number];
export type CompositionPlayer = { id: string; name: string; number: number | null; discordId?: string };
export type Rating = { rating: number | null; comment: string };
export type Debrief = {
  summary: string; staff: string; strengths: string; improvements: string;
  ratings: Record<string, Rating>; benchRatings?: Record<string, Rating>; bestSlot: string; bestJustification?: string;
  discordMessageTemplate?: string;
};
export type Composition = {
  formation: string; players: CompositionPlayer[]; assignments: Record<string, string>;
  bench: string[]; availability: Record<string, Availability>; debrief: Debrief;
  announcement?: Announcement;
};
export const announcementOf = (data:Composition) => data.announcement ?? defaultAnnouncement();
export type PublicationKind = "composition" | "debrief";
export const emptyDebrief = (): Debrief => ({
  summary: "", staff: "", strengths: "", improvements: "", ratings: {}, benchRatings: {}, bestSlot: "", bestJustification: "",
  discordMessageTemplate:DEFAULT_DEBRIEF_MESSAGE,
});
export const normalizeName = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase().replace(/\s+/g," ");
export function validSessionDate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T12:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0,10) === s;
}
export function todayParis() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone:"Europe/Paris", year:"numeric", month:"2-digit", day:"2-digit" }).formatToParts(new Date());
  const part = (key: string) => parts.find(p => p.type === key)?.value ?? "";
  return part("year") + "-" + part("month") + "-" + part("day");
}
export function validateComposition(raw: unknown): Composition | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const b = raw as Record<string, unknown>;
  if (typeof b.formation !== "string" || !compositionFormation(b.formation) ||
      !Array.isArray(b.players) || b.players.length > 100 ||
      !b.assignments || typeof b.assignments !== "object" || Array.isArray(b.assignments) ||
      !Array.isArray(b.bench) || b.bench.length > 12 ||
      !b.availability || typeof b.availability !== "object" || Array.isArray(b.availability) ||
      !b.debrief || typeof b.debrief !== "object" || Array.isArray(b.debrief)) return null;
  const players: CompositionPlayer[] = [];
  const ids = new Set<string>(), names = new Set<string>(), discordIds = new Set<string>();
  for (const rawPlayer of b.players) {
    if (!rawPlayer || typeof rawPlayer !== "object") return null;
    const p = rawPlayer as Record<string, unknown>;
    if (typeof p.id !== "string" || !/^[a-zA-Z0-9:_-]{1,140}$/.test(p.id) ||
        typeof p.name !== "string" || p.name.trim().length < 2 || p.name.trim().length > 40 ||
        /[\u0000-\u001f\u007f]/.test(p.name) || ids.has(p.id) || names.has(normalizeName(p.name)) ||
        !(p.number === null || (typeof p.number === "number" && Number.isInteger(p.number) && p.number >= 1 && p.number <= 99)) ||
        (p.discordId !== undefined && (typeof p.discordId !== "string" || !/^\d{15,24}$/.test(p.discordId) || discordIds.has(p.discordId)))) return null;
    ids.add(p.id); names.add(normalizeName(p.name));
    if(typeof p.discordId==="string") discordIds.add(p.discordId);
    players.push({ id:p.id, name:p.name.trim(), number:p.number as number | null,
      ...(p.discordId ? { discordId:p.discordId as string } : {}) });
  }
  const slots = new Set(compositionFormation(b.formation)!.slots.map(s => s.slot));
  const assignments: Record<string,string> = {}, used = new Set<string>();
  for (const [slot,id] of Object.entries(b.assignments)) {
    if (!slots.has(slot) || typeof id !== "string" || !ids.has(id) || used.has(id)) return null;
    assignments[slot] = id; used.add(id);
  }
  const bench: string[] = [];
  for (const id of b.bench) {
    if (typeof id !== "string" || !ids.has(id) || used.has(id)) return null;
    used.add(id); bench.push(id);
  }
  const availability: Record<string,Availability> = {};
  for (const [id,status] of Object.entries(b.availability)) {
    if (!ids.has(id) || !AVAILABILITY.includes(status as Availability)) return null;
    availability[id] = status as Availability;
  }
  const announcement = b.announcement === undefined ? defaultAnnouncement() : validateAnnouncement(b.announcement);
  if(!announcement) return null;
  const d = b.debrief as Record<string,unknown>;
  const discordMessageTemplate=validateDebriefMessageTemplate(
    d.discordMessageTemplate===undefined?DEFAULT_DEBRIEF_MESSAGE:d.discordMessageTemplate);
  if(!discordMessageTemplate) return null;
  const fields = ["summary","staff","strengths","improvements"] as const;
  const clean = (v: unknown, max: number) => typeof v === "string" && v.length <= max ? v.trim() : null;
  const texts = fields.map(f => clean(d[f], 600));
  if (texts.some(t => t === null) || typeof d.bestSlot !== "string" ||
      (d.bestSlot !== "" && !Object.hasOwn(assignments,d.bestSlot)) ||
      !d.ratings || typeof d.ratings !== "object" || Array.isArray(d.ratings)) return null;
  const bestJustification=d.bestJustification===undefined?"":clean(d.bestJustification,600);
  if(bestJustification===null || (!d.bestSlot && bestJustification)) return null;
  const ratings: Record<string,Rating> = {};
  for (const [slot,rawRating] of Object.entries(d.ratings)) {
    if (!slots.has(slot) || !rawRating || typeof rawRating !== "object") return null;
    const r = rawRating as Record<string,unknown>;
    const comment = clean(r.comment, 240);
    if (comment === null || !(r.rating === null || (typeof r.rating === "number" &&
        Number.isFinite(r.rating) && r.rating >= 0 && r.rating <= 10 && Number.isInteger(r.rating * 2)))) return null;
    ratings[slot] = { rating:r.rating as number | null, comment };
  }
  const benchRatings: Record<string,Rating> = {};
  if (d.benchRatings !== undefined) {
    if (!d.benchRatings || typeof d.benchRatings !== "object" || Array.isArray(d.benchRatings)) return null;
    for (const [id,rawRating] of Object.entries(d.benchRatings)) {
      if (!bench.includes(id) || !rawRating || typeof rawRating !== "object") return null;
      const r=rawRating as Record<string,unknown>, comment=clean(r.comment,240);
      if (comment === null || !(r.rating === null || (typeof r.rating === "number" &&
          Number.isFinite(r.rating) && r.rating >= 0 && r.rating <= 10 && Number.isInteger(r.rating*2)))) return null;
      benchRatings[id]={rating:r.rating as number|null,comment};
    }
  }
  return { formation:b.formation, players, assignments, bench, availability, announcement,
    debrief:{ summary:texts[0]!, staff:texts[1]!, strengths:texts[2]!, improvements:texts[3]!,
      ratings, benchRatings, bestSlot:d.bestSlot, bestJustification, discordMessageTemplate } };
}
