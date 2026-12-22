import {
  compositionFormation, emptyDebrief, normalizeName, validateComposition,
  type Composition, type CompositionPlayer,
} from "@/lib/composition/model";

export type LineupDefault = Pick<Composition,"formation"|"players"|"assignments"|"bench">;

/** Conserve uniquement le dispositif, les titulaires et les remplaçants. */
export function validateLineupDefault(raw:unknown):LineupDefault|null {
  if(!raw || typeof raw!=="object" || Array.isArray(raw)) return null;
  const input=raw as Record<string,unknown>;
  const parsed=validateComposition({
    formation:input.formation,players:input.players,assignments:input.assignments,bench:input.bench,
    availability:{},debrief:emptyDebrief(),
  });
  if(!parsed) return null;
  const slots=compositionFormation(parsed.formation)?.slots??[];
  if(slots.length!==11 || slots.some(s=>!parsed.assignments[s.slot])) return null;
  const selected=new Set([...Object.values(parsed.assignments),...parsed.bench]);
  return {formation:parsed.formation,assignments:parsed.assignments,bench:parsed.bench,
    players:parsed.players.filter(p=>selected.has(p.id))};
}

/** Applique le modèle au brouillon sans reprendre les réponses ou le débrief d’une autre date. */
export function applyLineupDefault(current:Composition,template:LineupDefault):
  {data:Composition;error?:string} {
  const players:CompositionPlayer[]=[...current.players];
  const mapping=new Map<string,string>(), claimed=new Set<string>();
  for(const player of template.players) {
    const byId=players.find(p=>p.id===player.id);
    const byDiscord=player.discordId?players.find(p=>p.discordId===player.discordId):undefined;
    const byName=players.find(p=>normalizeName(p.name)===normalizeName(player.name));
    const match=byId??byDiscord??byName;
    if((match && claimed.has(match.id)) ||
       (!byId && !byDiscord && byName?.discordId && player.discordId && byName.discordId!==player.discordId)) {
      return {data:current,error:"Un joueur du modèle correspond à plusieurs comptes. Vérifie les associations Discord."};
    }
    if(match) {
      if(!match.discordId && player.discordId && !byDiscord) {
        players[players.findIndex(p=>p.id===match.id)]={...match,discordId:player.discordId};
      }
      mapping.set(player.id,match.id);claimed.add(match.id);
    } else {
      if(players.length>=100) return {data:current,error:"L’effectif est limité à 100 joueurs. Retire un invité avant d’appliquer le modèle."};
      players.push({...player});mapping.set(player.id,player.id);claimed.add(player.id);
    }
  }
  const assignments:Record<string,string>={};
  for(const [slot,id] of Object.entries(template.assignments)) {
    const mapped=mapping.get(id);
    if(!mapped) return {data:current,error:"Un joueur du modèle est introuvable."};
    assignments[slot]=mapped;
  }
  const bench=template.bench.map(id=>mapping.get(id)).filter((id):id is string=>Boolean(id));
  const ratings=Object.fromEntries(Object.entries(current.debrief.ratings)
    .filter(([slot])=>Boolean(assignments[slot])&&assignments[slot]===current.assignments[slot]));
  const benchRatings=Object.fromEntries(Object.entries(current.debrief.benchRatings??{})
    .filter(([id])=>bench.includes(id)&&current.bench.includes(id)));
  const bestSlot=current.debrief.bestSlot;
  const retainedBest=bestSlot&&assignments[bestSlot]&&assignments[bestSlot]===current.assignments[bestSlot]?bestSlot:"";
  return {data:{...current,players,formation:template.formation,assignments,bench,
    debrief:{...current.debrief,ratings,benchRatings,bestSlot:retainedBest,
      bestJustification:retainedBest?current.debrief.bestJustification:""}}};
}
