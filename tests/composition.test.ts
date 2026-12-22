import { test } from "node:test";
import assert from "node:assert/strict";
import { COMPOSITION_FORMATIONS, emptyDebrief, validateComposition, validSessionDate, type Composition } from "@/lib/composition/model";
import { lineupCardPosition, renderCompositionImage } from "@/lib/composition/render";
import type { AtyomRoster } from "@/lib/platform/rosters";
import sharp from "sharp";
import { writeFile } from "node:fs/promises";
import { DEFAULT_DEBRIEF_MESSAGE, debriefMessageTemplateOf, formatDebriefMessage, validateDebriefMessageTemplate } from "@/lib/composition/debrief-announcement";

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
test("les joueurs restent séparés sur le terrain paysage pour chaque dispositif",()=>{
  for(const formation of COMPOSITION_FORMATIONS) {
    const cards=formation.slots.map(lineupCardPosition);
    for(const c of cards) {
      assert.ok(c.x>=0 && c.y>=0 && c.x+c.width<=1640 && c.y+c.height<=1030,formation.name);
    }
    for(let i=0;i<cards.length;i++) for(let j=i+1;j<cards.length;j++) {
      const a=cards[i],b=cards[j];
      assert.ok(a.x+a.width<=b.x || b.x+b.width<=a.x || a.y+a.height<=b.y || b.y+b.height<=a.y,formation.name);
    }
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
test("message Discord du débrief personnalisable et compatible avec les anciennes sessions",()=>{
  const data=fixture();
  const legacy={...data.debrief};
  delete legacy.discordMessageTemplate;
  assert.equal(validateComposition({...data,debrief:legacy})?.debrief.discordMessageTemplate,DEFAULT_DEBRIEF_MESSAGE);
  assert.equal(debriefMessageTemplateOf(legacy),DEFAULT_DEBRIEF_MESSAGE);
  const message=formatDebriefMessage("2026-12-21","AY NOVA");
  assert.match(message,/21\/12\/2026/);
  assert.match(message,/AY NOVA/);
  assert.match(message,/Réagissez avec ✅/);
  assert.doesNotMatch(message,/@everyone|\{date\}|\{equipe\}/);
  const custom="Débrief {equipe} du {date} — merci de valider avec ✅";
  assert.equal(validateComposition({...data,debrief:{...legacy,discordMessageTemplate:custom}})?.debrief.discordMessageTemplate,custom);
  assert.equal(formatDebriefMessage("2026-12-21","AY NOVA",custom),"Débrief AY NOVA du 21/12/2026 — merci de valider avec ✅");
  assert.equal(validateDebriefMessageTemplate("   "),null);
  assert.equal(validateDebriefMessageTemplate("{equipe}".repeat(30)),null);
  assert.equal(validateComposition({...data,debrief:{...legacy,discordMessageTemplate:"x".repeat(2001)}}),null);
});
test("génère des PNG pour la composition et le débrief",async()=>{
  for(const kind of ["composition","debrief"] as const) {
    const bytes=await renderCompositionImage(roster,"2026-12-21",kind,fixture());
    const metadata=await sharp(bytes).metadata();
    assert.equal(metadata.format,"png");
    if(kind==="composition") {
      assert.equal(metadata.width,2160);
      assert.ok((metadata.height??0)<(metadata.width??0));
    }
    else {
      assert.ok([2160,2880,3600].includes(metadata.width??0));
      assert.ok((metadata.width??0)>(metadata.height??0));
    }
    if(process.env.COMPOSITION_TEST_IMAGES) await writeFile("/tmp/atyom-"+kind+".png",bytes);
  }
});

import { defaultAnnouncement, formatAnnouncement, validateAnnouncement } from "@/lib/composition/announcement";
import { applyAvailability, parisDeadline, verifyDiscordSignature } from "@/lib/composition/availability-discord";
import { generateKeyPairSync, sign } from "node:crypto";

test("annonce Discord personnalisée et mentions contrôlées",()=>{
  const a=defaultAnnouncement(), content=formatAnnouncement("2026-08-12","3-1-4-2",a);
  assert.match(content,/COMPO DU 12\/08/);
  assert.match(content,/20H50/);
  assert.match(content,/3-1-4-2/);
  assert.match(content,/@everyone$/);
  assert.doesNotMatch(formatAnnouncement("2026-08-12","3-1-4-2",{...a,mentionEveryone:false}),/@everyone/);
  assert.equal(validateAnnouncement({...a,competition:"@everyone"}),null);
  assert.equal(validateAnnouncement({...a,instructionsUrl:"https://example.com"}),null);
});
test("texte de publication personnalisable et compatible avec les anciens modèles",()=>{
  const a=defaultAnnouncement();
  const custom=validateAnnouncement({...a,messageTemplate:"📆 {date} · {formation}\nRDV {heure_rdv} · {competition}\nLimite {heure_limite}\n{consignes}"});
  assert.ok(custom);
  const text=formatAnnouncement("2026-08-12","3-5-2",custom);
  assert.match(text,/12\/08 · 3-5-2/);
  assert.match(text,/20H50 · VPG/);
  assert.match(text,/Limite 19h00/);
  assert.ok(text.includes(a.instructionsUrl));
  assert.match(text,/@everyone$/);
  assert.doesNotMatch(formatAnnouncement("2026-08-13","4-3-3",{...custom,mentionEveryone:false,instructionsUrl:""}),/@everyone|consignes/);
  assert.equal(validateAnnouncement({...a,messageTemplate:"   "}),null);
  assert.equal(validateAnnouncement({...a,messageTemplate:"{consignes}".repeat(150),instructionsUrl:a.instructionsUrl}),null);
  const {messageTemplate:unused,...legacy}=a;
  assert.ok(unused);
  assert.equal(formatAnnouncement("2026-08-12","3-5-2",legacy),formatAnnouncement("2026-08-12","3-5-2",a));
});
test("signature Discord et échéance de Paris",()=>{
  const {publicKey,privateKey}=generateKeyPairSync("ed25519");
  const key=publicKey.export({format:"der",type:"spki"}).subarray(-32).toString("hex");
  const ts=String(Math.floor(Date.now()/1000)), body='{"type":1}';
  const signature=sign(null,Buffer.from(ts+body),privateKey).toString("hex");
  assert.ok(verifyDiscordSignature(body,signature,ts,key));
  assert.equal(verifyDiscordSignature(body+" ",signature,ts,key),false);
  assert.equal(verifyDiscordSignature(body,signature,ts,key,Date.now()+600000),false);
  assert.equal(parisDeadline("2026-12-21","19:00"),"2026-12-21T18:00:00.000Z");
  assert.equal(parisDeadline("2026-08-12","19:00"),"2026-08-12T17:00:00.000Z");
});
test("les réponses sont associées par identifiant Discord",()=>{
  const data=fixture(), id="123456789012345678";
  const responses=[{discordId:id,name:"Autre pseudo",status:"available" as const,updatedAt:"2026-12-21T12:00:00Z"}];
  const result=applyAvailability(data,responses,{[id]:data.players[1].id});
  assert.equal(result.data.availability[data.players[1].id],"available");
  assert.equal(result.data.players[1].discordId,id);
  const old=applyAvailability(data,responses,{[id]:data.players[1].id},"2026-12-21T13:00:00Z");
  assert.equal(old.data.availability[data.players[1].id],undefined);
});

import { availabilityEmbed } from "@/lib/composition/availability-message";

test("la collecte Discord affiche les trois listes, leurs effectifs et protège les pseudos",()=>{
  const responses=[
    {discordId:"1",name:"Zoé",status:"available" as const,updatedAt:"2026-12-21T12:00:00Z"},
    {discordId:"2",name:"Alex @everyone **",status:"available" as const,updatedAt:"2026-12-21T12:00:00Z"},
    {discordId:"3",name:"Cam",status:"maybe" as const,updatedAt:"2026-12-21T12:00:00Z"},
  ];
  const embed=availabilityEmbed({team:"AY NOVA",competition:"VPG",meetingAt:"2026-12-21T19:50:00Z",
    closesAt:"2026-12-21T18:00:00Z",responses});
  assert.equal(embed.fields[0].name,"✅ Disponibles (2)");
  assert.match(embed.fields[0].value,/@\u200beveryone/);
  assert.match(embed.fields[0].value,/\\\*/);
  assert.equal(embed.fields[1].value,"Aucune réponse");
  assert.equal(embed.fields[2].name,"❔ Incertains (1)");
  const many=Array.from({length:200},(_,i)=>({...responses[0],discordId:String(i),name:"Joueur "+String(i).padStart(3,"0")+" x".repeat(12)}));
  const large=availabilityEmbed({team:"AY NOVA",competition:"VPG",meetingAt:"2026-12-21T19:50:00Z",
    closesAt:"2026-12-21T18:00:00Z",responses:many});
  assert.equal(large.fields[0].name,"✅ Disponibles (200)");
  assert.ok(large.fields[0].value.length<=1024);
  assert.match(large.fields[0].value,/autres$/);
});

test("les notes des remplaçants sont validées et intégrées au PNG",async()=>{
  const data=fixture();
  data.players.push({id:"test:bench",name:"Remplaçant",number:12});
  data.bench=["test:bench"];
  data.debrief.benchRatings={"test:bench":{rating:7.5,comment:"Entrée efficace."}};
  assert.ok(validateComposition(data));
  assert.equal(validateComposition({...data,debrief:{...data.debrief,benchRatings:{
    "test:bench":{rating:7.3,comment:""},
  }}}),null);
  assert.equal(validateComposition({...data,bench:[]}),null);
  const bytes=await renderCompositionImage(roster,"2026-12-21","debrief",data);
  const base=await renderCompositionImage(roster,"2026-12-21","debrief",fixture());
  assert.notDeepEqual(bytes,base);
});

import { summarizeAvailability } from "@/lib/composition/session-list";
import { mvpCandidates, mvpMessage } from "@/lib/composition/mvp";

test("les compteurs réunissent les statuts enregistrés et les réponses Discord sans doublon",()=>{
  const data=fixture();
  data.players[0].discordId="123456789012345678";
  data.availability[data.players[1].id]="maybe";
  const counts=summarizeAvailability(data,[
    {discordId:"123456789012345678",name:"Gardien",status:"absent",updatedAt:"2026-12-21T13:00:00Z"},
    {discordId:"223456789012345678",name:"Invité",status:"available",updatedAt:"2026-12-21T13:00:00Z"},
  ],{},"2026-12-21T12:00:00Z");
  assert.deepEqual(counts,{available:1,absent:1,maybe:1});
  assert.deepEqual(summarizeAvailability(data,[
    {discordId:"123456789012345678",name:"Gardien",status:"absent",updatedAt:"2026-12-21T11:00:00Z"},
  ],{},"2026-12-21T12:00:00Z"),{available:1,absent:0,maybe:1});
});

test("le sondage MVP limite les candidats à la composition et affiche les ex æquo",()=>{
  const data=fixture();
  data.players.push({id:"test:bench",name:"Remplaçant",number:12},{id:"test:other",name:"Hors compo",number:13});
  data.bench=["test:bench"];
  const candidates=mvpCandidates(data,["test:bench"]);
  assert.ok(candidates);
  assert.equal(candidates.length,12);
  assert.equal(mvpCandidates(data,["test:other"]),null);
  assert.equal(mvpCandidates(data,["test:bench","test:bench"]),null);
  assert.equal(mvpCandidates({...data,assignments:{}},[]),null);
  const open=mvpMessage("00000000-0000-0000-0000-000000000001","AY NOVA","2026-12-21",candidates,Array(12).fill(0),true);
  assert.equal(open.components[0].components[0].options.length,12);
  assert.ok(open.embeds[0].description.includes("0 vote"));
  const closed=mvpMessage("00000000-0000-0000-0000-000000000001","AY NOVA","2026-12-21",candidates,[2,2,...Array(10).fill(0)],false);
  assert.equal(closed.components.length,0);
  assert.match(closed.embeds[0].description,/Ex æquo/);
});

import { confirmationButtons, selectedConfirmations } from "@/lib/composition/confirmation";
test("les confirmations suivent le joueur associé et les postes sélectionnés",()=>{
  const data=fixture();
  data.players[0].discordId="123456789012345678";
  const rows=[
    {player_key:data.players[0].id,discord_id:"123456789012345678",status:"confirmed"},
    {player_key:data.players[1].id,discord_id:"223456789012345678",status:"declined"},
    {player_key:data.players[2].id,discord_id:"323456789012345678",status:"confirmed"},
  ];
  const links={"223456789012345678":data.players[1].id,"323456789012345678":data.players[2].id};
  assert.deepEqual(selectedConfirmations(data,rows,links),{
    [data.players[0].id]:"confirmed",[data.players[1].id]:"declined",[data.players[2].id]:"confirmed",
  });
  const changed={...data,assignments:{...data.assignments}};
  delete changed.assignments[formation.slots[2].slot];
  assert.equal(selectedConfirmations(changed,rows,links)[data.players[2].id],undefined);
  assert.equal(selectedConfirmations(data,rows,{"223456789012345678":data.players[2].id})[data.players[1].id],undefined);
  const buttons=confirmationButtons("00000000-0000-0000-0000-000000000001",false)[0].components;
  assert.equal(buttons.length,2);
  assert.ok(buttons[0].custom_id.endsWith(":confirmed"));
  assert.ok(buttons[1].custom_id.endsWith(":declined"));
  assert.ok(confirmationButtons("test",true)[0].components.every(b=>b.disabled));
});
test("le visuel de composition affiche les confirmations",async()=>{
  const data=fixture();
  const plain=await renderCompositionImage(roster,"2026-12-21","composition",data);
  const marked=await renderCompositionImage(roster,"2026-12-21","composition",data,{
    [data.players[0].id]:"confirmed",[data.players[1].id]:"declined",
  });
  assert.notDeepEqual(marked,plain);
  if(process.env.COMPOSITION_TEST_IMAGES) await writeFile("/tmp/atyom-confirmations.png",marked);
});
test("le banc et les noms Discord restent disponibles sur le visuel paysage",async()=>{
  const data=fixture();
  data.players.push({id:"bench:1",name:"Remplaçant",number:18});
  data.bench=["bench:1"];
  const image=await renderCompositionImage(roster,"2026-12-21","composition",data,
    {"bench:1":"confirmed"},{"bench:1":"Pseudo Discord"});
  const meta=await sharp(image).metadata();
  assert.equal(meta.width,2160);
  assert.ok((meta.height??0)>1280);
  if(process.env.COMPOSITION_TEST_IMAGES) await writeFile("/tmp/atyom-composition-banc.png",image);
});

import { discordDisplayName, presenceEmbed, presenceGroups } from "@/lib/composition/presence-presentation";

test("la liste de présence suit les postes, les réponses et le banc",()=>{
  const data=fixture();
  const benchPlayer={id:"bench:1",name:"Banc",number:18};
  data.players.push(benchPlayer);
  data.bench=[benchPlayer.id];
  const goalkeeper=data.assignments.GK;
  const forward=data.assignments.ATG;
  const statuses={ [goalkeeper]:"confirmed" as const,[forward]:"declined" as const,[benchPlayer.id]:"confirmed" as const };
  const result=presenceGroups(data,statuses,{[goalkeeper]:"Pseudo Discord"});
  assert.deepEqual(result.counts,{confirmed:1,declined:1,pending:9});
  assert.equal(result.groups[0].players[0].name,"Pseudo Discord");
  assert.equal(result.groups[0].players[0].slot,"GK");
  assert.equal(result.bench[0].status,"confirmed");
  assert.equal(result.groups.flatMap(g=>g.players).length,11);
  const embed=presenceEmbed(data,statuses,{[goalkeeper]:"Pseudo Discord"});
  assert.match(embed.description,/1 confirmés/);
  assert.match(embed.fields[0].value,/🟢 \*\*Pseudo Discord\*\* · GK/);
  assert.equal(embed.fields.at(-1)?.name,"Remplaçants");
});

test("une modification du onze retire les anciennes réponses et neutralise les pseudos Discord",()=>{
  const data=fixture(), old=data.assignments.GK;
  const replacement={id:"new:1",name:"Nouveau",number:null};
  data.players.push(replacement);
  data.assignments.GK=replacement.id;
  const statuses={[old]:"confirmed" as const};
  const result=presenceGroups(data,statuses,{[replacement.id]:"@everyone\n**Nom**"});
  assert.equal(result.counts.confirmed,0);
  assert.equal(result.counts.pending,11);
  const embed=presenceEmbed(data,statuses,{[replacement.id]:"@everyone\n**Nom**"});
  assert.ok(!JSON.stringify(embed).includes("@everyone"));
  assert.equal(discordDisplayName(" Salut\nDiscord "), "Salut Discord");
});

test("les champs de l’embed restent dans les limites Discord",()=>{
  const data=fixture(), names:Record<string,string>={};
  for(let i=0;i<12;i++){
    const p={id:"bench:"+i,name:"Remplaçant "+i,number:null};
    data.players.push(p);data.bench.push(p.id);names[p.id]="*".repeat(40);
  }
  const embed=presenceEmbed(data,{},names);
  assert.ok(embed.fields.every(f=>f.value.length<=1024));
  assert.ok(embed.fields.length<=25);
});

import { applyLineupDefault, validateLineupDefault } from "@/lib/composition/lineup-default";

test("le modèle conserve le onze et le banc sans données de session",()=>{
  const data=fixture();
  data.players.push({id:"bench:1",name:"Banc",number:18,discordId:"123456789012345678"});
  data.bench=["bench:1"];
  const template=validateLineupDefault(data);
  assert.ok(template);
  assert.deepEqual(Object.keys(template).sort(),["assignments","bench","formation","players"]);
  assert.equal(template.players.length,12);
  assert.equal(template.players.at(-1)?.discordId,"123456789012345678");
  assert.equal(validateLineupDefault({...data,assignments:{}}),null);
  assert.equal(validateLineupDefault({...data,bench:[data.assignments.GK]}),null);
});

test("appliquer un modèle préserve les disponibilités et les informations de la date",()=>{
  const original=fixture(), template=validateLineupDefault(original)!;
  const current=fixture(), previous=current.assignments.GK;
  current.players.push({id:"manual:00000000-0000-0000-0000-000000000001",name:"Autre joueur",number:12});
  current.assignments.GK=current.players.at(-1)!.id;
  current.availability[previous]="maybe";
  current.debrief.summary="Bilan de cette date";
  current.debrief.ratings.GK={rating:8,comment:"Ancien gardien"};
  current.debrief.bestSlot="GK";
  const {data,error}=applyLineupDefault(current,template);
  assert.equal(error,undefined);
  assert.equal(data.assignments.GK,previous);
  assert.equal(data.availability[previous],"maybe");
  assert.equal(data.debrief.summary,"Bilan de cette date");
  assert.equal(data.debrief.ratings.GK,undefined);
  assert.equal(data.debrief.bestSlot,"");
  assert.deepEqual(data.debrief.ratings[formation.slots[0].slot],current.debrief.ratings[formation.slots[0].slot]);
  assert.equal(current.assignments.GK,current.players.at(-1)!.id);
});

test("les joueurs manuels du modèle peuvent être ajoutés sans dupliquer l’effectif",()=>{
  const original=fixture();
  const id="manual:00000000-0000-0000-0000-000000000001";
  original.players.push({id,name:"Invité",number:12,discordId:"123456789012345678"});
  original.assignments.GK=id;
  const template=validateLineupDefault(original)!;
  const current=fixture();
  const result=applyLineupDefault(current,template);
  assert.equal(result.error,undefined);
  assert.equal(result.data.assignments.GK,id);
  assert.equal(result.data.players.filter(p=>p.id===id).length,1);
  const conflict=fixture();
  conflict.players.push({id:"other:1",name:"Invité",number:null,discordId:"223456789012345678"});
  assert.ok(applyLineupDefault(conflict,template).error);
});

import { confirmedStarters, mvpDue, pendingRecipients, reminderDue, replaceStarter, replacementSuggestions,
  shiftDay, parisParts, validAutomationSettings } from "@/lib/composition/automations";

test("les horaires suivent Paris en hiver et en été",()=>{
  assert.deepEqual(parisParts(new Date("2026-12-21T22:00:00Z")),{date:"2026-12-21",minutes:1380});
  assert.deepEqual(parisParts(new Date("2026-07-21T21:00:00Z")),{date:"2026-07-21",minutes:1380});
  assert.equal(shiftDay("2026-12-31",1),"2027-01-01");
  const deadline=Date.parse(parisDeadline("2026-12-21","19:00"));
  assert.equal(reminderDue(deadline-3600001,deadline),false);
  assert.equal(reminderDue(deadline-3600000,deadline),true);
  assert.equal(reminderDue(deadline,deadline),false);
  assert.equal(mvpDue(new Date("2026-12-21T22:00:00Z"),"2026-12-21"),true);
  assert.equal(mvpDue(new Date("2026-12-21T23:10:00Z"),"2026-12-21"),true);
  assert.equal(mvpDue(new Date("2026-12-21T23:15:00Z"),"2026-12-21"),false);
  assert.equal(validAutomationSettings({replacements:true,reminders:false,mvp:false}),true);
  assert.equal(validAutomationSettings({replacements:true,reminders:"true",mvp:false}),false);
});

test("les relances et le MVP ciblent les titulaires concernés",()=>{
  const data=fixture();
  data.players.forEach((p,i)=>{p.discordId="1234567890123456"+String(i).padStart(2,"0");});
  const ids=Object.values(data.assignments), confirmations:{[id:string]:"confirmed"|"declined"}={
    [ids[0]]:"confirmed",[ids[1]]:"declined",
  };
  assert.equal(pendingRecipients(data,confirmations).length,9);
  assert.deepEqual([...confirmedStarters(data,confirmations)],[ids[0]]);
  data.bench=[ids[2]];delete data.assignments[formation.slots[2].slot];
  assert.equal(pendingRecipients(data,confirmations).length,8);
});

test("les suggestions privilégient les postes connus et le remplacement efface la note précédente",()=>{
  const data=fixture(),slot=formation.slots[0].slot,old=data.assignments[slot];
  data.players.push({id:"bench:1",name:"Banc",number:18},{id:"other:1",name:"Autre",number:null});
  data.bench=["bench:1"];data.availability={"bench:1":"available","other:1":"maybe"};
  const result=replacementSuggestions(data,{[old]:"declined"},{"bench:1":[slot]});
  assert.equal(result[slot][0].id,"bench:1");
  assert.equal(result[slot][0].reason,"A déjà joué à ce poste");
  assert.equal(result[slot].length,1);
  const updated=replaceStarter(data,slot,"bench:1")!;
  assert.equal(updated.assignments[slot],"bench:1");
  assert.equal(updated.debrief.ratings[slot],undefined);
  assert.equal(updated.bench.length,0);
  assert.equal(data.assignments[slot],old);
  assert.equal(replaceStarter(data,slot,Object.values(data.assignments)[1]),null);
});

import { deliverDiscordMessage } from "@/lib/composition/discord-delivery";
import { compositionPublicationChanged } from "@/lib/composition/publication-changes";

test("enregistrer uniquement le débrief ne modifie pas la publication Compo",()=>{
  const before=fixture(), after=structuredClone(before);
  after.debrief.summary="Nouveau bilan";
  after.debrief.ratings[formation.slots[0].slot]={rating:9,comment:"Nouvelle note"};
  after.availability[after.players[0].id]="absent";
  after.players.reverse();
  after.players.push({id:"guest:1",name:"Invité",number:null});
  assert.equal(compositionPublicationChanged(before,after),false);
  after.players.find(p=>p.id===before.players[0].id)!.name="Nouveau pseudo";
  assert.equal(compositionPublicationChanged(before,after),true);
});

test("les changements du onze, du banc et de l’annonce restent synchronisables",()=>{
  const before=fixture(), slot=formation.slots[0].slot;
  const lineup=structuredClone(before);
  [lineup.assignments[slot],lineup.assignments[formation.slots[1].slot]]=
    [lineup.assignments[formation.slots[1].slot],lineup.assignments[slot]];
  assert.equal(compositionPublicationChanged(before,lineup),true);
  const bench=structuredClone(before);
  bench.players.push({id:"guest:1",name:"Invité",number:null});
  bench.bench.push("guest:1");
  assert.equal(compositionPublicationChanged(before,bench),true);
  const announcement=structuredClone(before);
  announcement.announcement={...defaultAnnouncement(),meetingTime:"21:00"};
  assert.equal(compositionPublicationChanged(before,announcement),true);
});

test("une synchronisation automatique ne recrée jamais un message supprimé",async()=>{
  const calls:string[]=[];
  const send=async(method:"POST"|"PATCH",id:string|null)=>{calls.push(method+":"+(id??""));return null;};
  assert.deepEqual(await deliverDiscordMessage("123",true,send),{id:null,missing:true});
  assert.deepEqual(calls,["PATCH:123"]);
  calls.length=0;
  assert.deepEqual(await deliverDiscordMessage(null,true,send),{id:null,missing:true});
  assert.deepEqual(calls,[]);
});

test("seule une publication manuelle peut recréer un message supprimé",async()=>{
  const calls:string[]=[];
  const send=async(method:"POST"|"PATCH",id:string|null)=>{
    calls.push(method+":"+(id??""));return method==="POST"?"456":null;
  };
  assert.deepEqual(await deliverDiscordMessage("123",false,send),{id:"456",missing:false});
  assert.deepEqual(calls,["PATCH:123","POST:"]);
  calls.length=0;
  assert.deepEqual(await deliverDiscordMessage(null,false,send),{id:"456",missing:false});
  assert.deepEqual(calls,["POST:"]);
  calls.length=0;
  assert.deepEqual(await deliverDiscordMessage("123",true,async(method,id)=>{calls.push(method);return id;}),
    {id:"123",missing:false});
  assert.deepEqual(calls,["PATCH"]);
});

test("le justificatif du joueur de la session est enregistré et les anciens débriefs restent valides",()=>{
  const data=fixture();
  const {bestJustification:unused,...legacy}=data.debrief;
  assert.equal(validateComposition({...data,debrief:legacy})?.debrief.bestJustification,"");
  const reason="Ses déplacements et son réalisme ont porté l’attaque.";
  assert.equal(validateComposition({...data,debrief:{...legacy,bestJustification:reason}})?.debrief.bestJustification,reason);
  assert.equal(validateComposition({...data,debrief:{...legacy,bestJustification:"x".repeat(601)}}),null);
  assert.equal(validateComposition({...data,debrief:{...legacy,bestJustification:12}}),null);
  assert.equal(validateComposition({...data,debrief:{...legacy,bestSlot:"",bestJustification:reason}}),null);
  void unused;
});

test("le justificatif suit le joueur désigné lors des changements de composition",()=>{
  const data=fixture(), slot=data.debrief.bestSlot;
  data.debrief.bestJustification="Un vrai leader défensif.";
  const template=validateLineupDefault(data)!;
  assert.equal(applyLineupDefault(data,template).data.debrief.bestJustification,data.debrief.bestJustification);
  const replacement={id:"bench:1",name:"Remplaçant",number:18};
  data.players.push(replacement);
  const updated=replaceStarter(data,slot,replacement.id)!;
  assert.equal(updated.debrief.bestSlot,"");
  assert.equal(updated.debrief.bestJustification,"");
  const otherSlot=formation.slots.find(s=>s.slot!==slot)!.slot;
  assert.equal(replaceStarter(data,otherSlot,replacement.id)?.debrief.bestJustification,data.debrief.bestJustification);
});

test("le PNG réserve de la hauteur au justificatif de l’homme de la session",async()=>{
  const data=fixture();
  const shortImage=await renderCompositionImage(roster,"2026-12-21","debrief",data);
  data.debrief.bestJustification=(
    "Un vrai leader offensivement. Ses déplacements et son réalisme ont porté notre attaque, "+
    "en pesant sur la défense adverse et en créant des espaces pour ses partenaires. "
  ).repeat(3).slice(0,600).trim();
  const longImage=await renderCompositionImage(roster,"2026-12-21","debrief",data);
  const shortMeta=await sharp(shortImage).metadata(),longMeta=await sharp(longImage).metadata();
  assert.ok((longMeta.width??0)>(longMeta.height??0));
  assert.ok((longMeta.width??0)>=(shortMeta.width??0));
  if(longMeta.width===shortMeta.width) assert.ok((longMeta.height??0)>=(shortMeta.height??0));
  if(process.env.COMPOSITION_TEST_IMAGES) await writeFile("/tmp/atyom-debrief-justificatif.png",longImage);
});
