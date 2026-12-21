import { test } from "node:test";
import assert from "node:assert/strict";
import { COMPOSITION_FORMATIONS, emptyDebrief, validateComposition, validSessionDate, type Composition } from "@/lib/composition/model";
import { renderCompositionImage } from "@/lib/composition/render";
import type { AtyomRoster } from "@/lib/platform/rosters";
import sharp from "sharp";
import { writeFile } from "node:fs/promises";

const names=["COQUELICOT","MAGIC","BALERDI","HELLBOY","COCO","LUCA","TAHITI","WALLACE","LUMUMBA","ONE","SNYZHEN"];
const formation=COMPOSITION_FORMATIONS.find(f=>f.name==="3-1-4-2")!;
function fixture():Composition {
  const players=names.map((name,i)=>({id:"test:"+i,name,number:i+1}));
  return {formation:formation.name,players,assignments:Object.fromEntries(formation.slots.map((s,i)=>[s.slot,players[i].id])),
    bench:[],availability:{[players[0].id]:"available"},debrief:{
      ...emptyDebrief(),summary:"Une session solide en défense. Les transitions restent à améliorer.",
      staff:"Continuez à communiquer et à proposer des solutions.",strengths:"Solidité défensive\nBonne récupération",
      improvements:"Transitions plus rapides\nMieux utiliser le milieu",
      bestSlot:formation.slots[2].slot,
      ratings:Object.fromEntries(formation.slots.map((s,i)=>[s.slot,{rating:6+(i%5)*0.5,comment:"Une prestation sérieuse, avec de bonnes interventions et des passes utiles."}])),
    }};
}
const roster:AtyomRoster={id:"gx-nova-legacy",organisation_id:"atyom-pilot",name:"GX NØVA",ea_club_id:"1663",
  game_edition:"FC27",workspace_mode:"legacy",status:"active",primary_color:"#22d3ee",secondary_color:"#facc15",logo_path:null};

test("tous les dispositifs ont onze postes uniques",()=>{
  for(const f of COMPOSITION_FORMATIONS) {
    assert.equal(f.slots.length,11);
    assert.equal(new Set(f.slots.map(s=>s.slot)).size,11);
  }
});
test("validation des joueurs, postes, notes et dates",()=>{
  const data=fixture();
  assert.ok(validateComposition(data));
  assert.equal(validateComposition({...data,bench:[data.players[0].id]}),null);
  assert.equal(validateComposition({...data,assignments:{INCONNU:data.players[0].id}}),null);
  assert.equal(validateComposition({...data,players:[...data.players,data.players[0]]}),null);
  assert.equal(validateComposition({...data,debrief:{...data.debrief,ratings:{GK:{rating:11,comment:""}}}}),null);
  assert.equal(validSessionDate("2026-02-30"),false);
  assert.equal(validSessionDate("2026-12-21"),true);
});
test("génère des PNG pour la composition et le débrief",async()=>{
  for(const kind of ["composition","debrief"] as const) {
    const bytes=await renderCompositionImage(roster,"2026-12-21",kind,fixture());
    const metadata=await sharp(bytes).metadata();
    assert.equal(metadata.format,"png");
    assert.equal(metadata.width,kind==="composition"?1080:1600);
    if(process.env.COMPOSITION_TEST_IMAGES) await writeFile("/tmp/atyom-"+kind+".png",bytes);
  }
});
