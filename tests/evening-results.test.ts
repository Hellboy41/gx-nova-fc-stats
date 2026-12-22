import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import sharp from "sharp";
import { contributionText, contributors, eveningPage, eveningPageCount, eveningTotals, formatEveningMessage,
  playerContributions, storedContributions, validEveningTemplate, type EveningMatch, type EveningResults } from "@/lib/composition/evening-results";
import { eveningWindow } from "@/lib/composition/evening-results-server";
import { renderEveningResultsImage } from "@/lib/composition/render";
import type { AtyomRoster } from "@/lib/platform/rosters";

const roster:AtyomRoster={id:"gx-nova-legacy",organisation_id:"atyom-pilot",name:"GX NØVA",ea_club_id:"1663",
  game_edition:"FC27",workspace_mode:"legacy",status:"active",primary_color:"#22d3ee",secondary_color:"#facc15",logo_path:null};
const match:EveningMatch={id:"1",playedAt:"2026-12-21T20:30:00Z",opponent:"FC Horizon",goalsFor:3,goalsAgainst:1,
  result:"V",manual:false,players:playerContributions({
    a:{playername:"Openda",goals:"2",assists:"1"},b:{playername:"One",goals:1,assists:1},
    c:{playername:"CPU",goals:1,assists:0},d:{playername:"Luca",goals:0,assists:1},
  })};
const data:EveningResults={date:"2026-12-21",matches:[match]};

test("contributions EA, données absentes et doublons",()=>{
  assert.equal(contributionText(match,"goals"),"Openda ×2, One");
  assert.equal(contributors(match,"assists").length,3);
  assert.equal(contributionText({...match,players:null},"goals"),"Non renseigné");
  assert.equal(contributionText({...match,players:[{name:"Luca",goals:0,assists:0}]},"assists"),"Aucun");
  assert.equal(playerContributions([{id:1,name:"A",goals:1},{id:1,name:"A",goals:1}])?.length,1);
  assert.equal(storedContributions([{name:"A",goals:-1,assists:null}]),null);
});
test("soirée de 10 h à 10 h et changement d'heure à Paris",()=>{
  assert.deepEqual(eveningWindow("2026-12-21"),{start:"2026-12-21T09:00:00.000Z",end:"2026-12-22T09:00:00.000Z"});
  assert.deepEqual(eveningWindow("2026-03-28"),{start:"2026-03-28T09:00:00.000Z",end:"2026-03-29T08:00:00.000Z"});
});
test("bilan, texte et pagination",()=>{
  const matches=Array.from({length:7},(_,i)=>({...match,id:String(i)}));
  assert.deepEqual(eveningTotals(matches),{played:7,wins:7,draws:0,losses:0,goalsFor:21,goalsAgainst:7});
  assert.equal(eveningPageCount(matches.length),2);
  assert.equal(eveningPage(matches,1).length,1);
  assert.equal(formatEveningMessage("{equipe} {date} {bilan}","AY NOVA",data),"AY NOVA 21/12/2026 1 match(s) · 1 V · 0 N · 0 D · 3–1 buts");
  assert.equal(validEveningTemplate("   "),false);
  assert.equal(validEveningTemplate("{equipe}".repeat(30)),false);
});
test("génère un PNG paysage avec plusieurs matchs",async()=>{
  const bytes=await renderEveningResultsImage(roster,{...data,matches:Array.from({length:6},(_,i)=>({...match,id:String(i)}))},0);
  const meta=await sharp(bytes).metadata();
  assert.equal(meta.format,"png");
  assert.equal(meta.width,2160);
  assert.ok((meta.height??0)<2160);
  if(process.env.COMPOSITION_TEST_IMAGES) await writeFile("/tmp/atyom-evening.png",bytes);
  await assert.rejects(()=>renderEveningResultsImage(roster,data,1));
});
