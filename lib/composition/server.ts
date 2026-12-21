import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { requireActiveStaff } from "@/lib/auth/require-staff";
import { activeRosterById, permittedRosters, type AtyomRoster } from "@/lib/platform/rosters";
import { createAdminClient } from "@/lib/supabase/admin";
import { CLUB_ID } from "@/lib/platform/server-club";
import { defaultAnnouncement } from "@/lib/composition/announcement";
import { getArchivedPlayerKeys, getPlayerKey } from "@/lib/players/status";
import {
  type Composition, type CompositionPlayer, type Availability, AVAILABILITY,
  compositionFormation, emptyDebrief, normalizeName,
} from "@/lib/composition/model";

export const HEADERS = { "Cache-Control":"private, no-store" };
// Les aperçus Vercel partagent parfois la base de production.
export const compositionPreview = () => process.env.VERCEL_ENV === "preview";
export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers:HEADERS });
export const sameOrigin = (request: Request) =>
  !request.headers.get("origin") || request.headers.get("origin") === new URL(request.url).origin;

export async function compositionAccess(rosterId?: string, write = false) {
  if (rosterId !== undefined && !/^(gx-nova-legacy|roster-[a-f0-9]{32})$/.test(rosterId))
    return { error:json({ error:"Équipe introuvable." },404), profile:null, roster:null };
  const auth = await requireActiveStaff({ allowComposition:true, profileOnly:rosterId===undefined, rosterId, write });
  if (auth.error) return { error:auth.error, profile:null, roster:null };
  if (!rosterId) return { error:null, profile:auth.profile, roster:null };
  const roster = await activeRosterById(rosterId);
  if (!roster) return { error:json({ error:"Équipe introuvable." },404), profile:null, roster:null };
  return { error:null, profile:auth.profile, roster };
}
export async function compositionRosters() {
  const auth = await compositionAccess();
  if (auth.error) return { error:auth.error, rosters:[], canWrite:false, canConfigure:false };
  const rosters = await permittedRosters(auth.profile!);
  return { error:null, homePath:auth.profile!.accessScope==="composition"?"/composition/accueil":"/", rosters:rosters.map(r => ({ id:r.id, name:r.id==="gx-nova-legacy"?"AY NOVA":r.name,
    primary:r.primary_color, secondary:r.secondary_color })), canWrite:auth.profile!.role !== "viewer",
    canConfigure:auth.profile!.role === "admin" && auth.profile!.accessScope === "structure" };
}
const legacySlot: Record<string,string> = {
  MDG:"MDCG", MDD:"MDCD", AG:"ATG", AD:"ATD",
};
const nameId = (name:string) => "player:" + createHash("sha256").update(normalizeName(name)).digest("hex").slice(0,24);
const asObject = (v:unknown): Record<string,unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string,unknown> : {};
const asText = (v:unknown) => typeof v === "string" ? v.trim().slice(0,40) : "";

export async function sourceComposition(roster:AtyomRoster, date:string, skipGuests=false): Promise<Composition> {
  const admin = createAdminClient();
  const players:CompositionPlayer[] = [];
  const byName = new Map<string,string>();
  function add(nameValue:unknown, id?:string, number?:unknown) {
    const name = asText(nameValue);
    if (name.length < 2) return "";
    const key = normalizeName(name);
    if (byName.has(key)) return byName.get(key)!;
    if (players.length >= 100) return "";
    const playerId = id || nameId(name);
    if (players.some(p => p.id === playerId)) return playerId;
    players.push({ id:playerId, name, number:typeof number === "number" && number >= 1 && number <= 99 ? number : null });
    byName.set(key,playerId);
    return playerId;
  }
  let formation = "3-1-4-2";
  const assignments:Record<string,string> = {}, bench:string[] = [];
  const availability:Record<string,Availability> = {};
  const announcement={...defaultAnnouncement(),...(roster.id==="gx-nova-legacy"?{}:{instructionsUrl:""})};
  if (roster.workspace_mode === "legacy") {
    const [lineup, matches, archived, plans] = await Promise.all([
      admin.from("lineups").select("formation,lineup,bench").eq("club_id",CLUB_ID).maybeSingle(),
      admin.from("match_players").select("player_ea_id,player_name,matches!inner(club_id)")
        .eq("matches.club_id",CLUB_ID).order("updated_at",{ascending:false}).limit(800),
      getArchivedPlayerKeys(CLUB_ID),
      admin.from("programme_event_plans").select("availability,updated_at").eq("club_id",CLUB_ID)
        .eq("event_date",date).order("updated_at",{ascending:false}).limit(1).maybeSingle(),
    ]);
    if (lineup.error || matches.error || plans.error) throw new Error("Impossible de charger l’effectif existant.");
    for (const row of matches.data ?? []) {
      const ea = typeof row.player_ea_id === "string" ? row.player_ea_id : "";
      const name = asText(row.player_name);
      if (archived.has(getPlayerKey(ea || null,name))) continue;
      const id = ea && /^[a-zA-Z0-9_-]{1,120}$/.test(ea) ? "ea:" + ea : undefined;
      add(name,id);
    }
    const saved = lineup.data;
    if (saved && typeof saved.formation === "string" && compositionFormation(saved.formation)) formation = saved.formation;
    const validSlots = new Set(compositionFormation(formation)!.slots.map(s=>s.slot));
    for (const raw of Array.isArray(saved?.lineup) ? saved.lineup : []) {
      const row = asObject(raw), slot = legacySlot[asText(row.slot)] ?? asText(row.slot);
      const id = add(row.name);
      if (id && validSlots.has(slot) && !Object.values(assignments).includes(id)) assignments[slot] = id;
    }
    for (const name of Array.isArray(saved?.bench) ? saved.bench : []) {
      const id = add(name);
      if (id && !Object.values(assignments).includes(id) && !bench.includes(id) && bench.length < 12) bench.push(id);
    }
    for (const raw of Object.values(asObject(plans.data?.availability))) {
      const row = asObject(raw), name = asText(row.name), id = add(name);
      if (id && AVAILABILITY.includes(row.status as Availability)) availability[id] = row.status as Availability;
    }
  } else {
    const [list, lineup] = await Promise.all([
      admin.from("atyom_roster_players").select("id,display_name,shirt_number")
        .eq("roster_id",roster.id).eq("is_active",true).order("display_name"),
      admin.from("atyom_roster_lineups").select("formation,assignments,bench").eq("roster_id",roster.id).maybeSingle(),
    ]);
    if (list.error || lineup.error) throw new Error("Impossible de charger l’effectif de l’équipe.");
    for (const p of list.data ?? []) add(p.display_name,"roster:" + p.id,p.shirt_number);
    if (lineup.data?.formation && compositionFormation(lineup.data.formation)) formation = lineup.data.formation;
    const slots = new Set(compositionFormation(formation)!.slots.map(s=>s.slot));
    const validIds = new Set(players.map(p=>p.id));
    for (const [slot,id] of Object.entries(asObject(lineup.data?.assignments))) {
      if (slots.has(slot) && typeof id === "string" && validIds.has("roster:"+id) &&
          !Object.values(assignments).includes("roster:"+id)) assignments[slot] = "roster:"+id;
    }
    for (const id of Array.isArray(lineup.data?.bench) ? lineup.data.bench : []) {
      if (typeof id === "string" && validIds.has("roster:"+id) &&
          !Object.values(assignments).includes("roster:"+id) && !bench.includes("roster:"+id) && bench.length<12) bench.push("roster:"+id);
    }
  }
  if(skipGuests) return { formation, players, assignments, bench, availability, announcement, debrief:emptyDebrief() };
  const guests=await admin.from("team_composition_guests")
    .select("player_key,display_name,shirt_number,discord_id").eq("roster_id",roster.id).eq("is_active",true).order("display_name");
  if(guests.error) throw guests.error;
  for(const g of guests.data??[]) {
    const id=add(g.display_name,g.player_key,g.shirt_number);
    if(id===g.player_key && g.discord_id) {
      const player=players.find(p=>p.id===id);
      if(player) player.discordId=g.discord_id;
    }
  }
  return { formation, players, assignments, bench, availability, announcement, debrief:emptyDebrief() };
}
export async function readSession(rosterId:string,date:string) {
  const { data,error } = await createAdminClient().from("team_composition_sessions")
    .select("payload,version,updated_at").eq("roster_id",rosterId).eq("session_date",date).maybeSingle();
  if (error) throw error;
  if(!data) return null;
  const session=data as { payload:Composition; version:number; updated_at:string };
  return {...session,payload:{...session.payload,announcement:session.payload.announcement ??
    {...defaultAnnouncement(),...(rosterId==="gx-nova-legacy"?{}:{instructionsUrl:""})}}};
}
export async function readPosts(rosterId:string,date:string) {
  const { data,error } = await createAdminClient().from("team_composition_posts")
    .select("kind,message_id,synced_version,last_error").eq("roster_id",rosterId).eq("session_date",date);
  if (error) throw error;
  return data ?? [];
}
