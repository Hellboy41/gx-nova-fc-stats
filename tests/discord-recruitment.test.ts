import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile,writeFile } from "node:fs/promises";
import sharp from "sharp";
import { discordAvatarUrl, recruitmentAuthorized, recruitmentCommand, recruitmentMessage, recruitmentName, validAvatarUrl,validPosition } from "@/lib/discord/recruitment";
import { renderRecruitmentImage } from "@/lib/discord/recruitment-render";
import type { AtyomRoster } from "@/lib/platform/rosters";

const id="123456789012345678",guild="234567890123456789",role="345678901234567890";
const hash="a_0123456789abcdef0123456789abcdef";
const roster:AtyomRoster={id:"gx-nova-legacy",organisation_id:"atyom-pilot",name:"GX NØVA",ea_club_id:"1663",
  game_edition:"FC27",workspace_mode:"legacy",status:"active",primary_color:"#22d3ee",secondary_color:"#facc15",logo_path:null};

test("sélection de la photo Discord et validation des URL",()=>{
  const member=discordAvatarUrl(id,hash,hash,guild,"0");
  assert.match(member!,/\/guilds\//);
  assert.ok(validAvatarUrl(member));
  assert.ok(validAvatarUrl(discordAvatarUrl(id,hash,null,guild,"0")));
  assert.ok(validAvatarUrl(discordAvatarUrl(id,null,null,guild,"0")));
  assert.equal(discordAvatarUrl("bad",hash,null,guild,"0"),null);
  assert.equal(validAvatarUrl("https://cdn.discordapp.com.evil.example/avatar.png"),false);
  assert.equal(validAvatarUrl("https://cdn.discordapp.com/avatars/123456789012345678/../../secret"),false);
});
test("rôle exact, poste et texte",()=>{
  assert.equal(recruitmentAuthorized([role],role),true);
  assert.equal(recruitmentAuthorized(["Staff"],role),false);
  assert.equal(validPosition("MDC"),true);
  assert.equal(validPosition("@everyone"),false);
  assert.equal(recruitmentName("Luca\nBen"),"Luca Ben");
  assert.match(recruitmentMessage("Luca","AY NOVA","MDC",7),/Luca/);
  assert.equal(recruitmentMessage("Luca","AY NOVA","MDC",null,"Bonjour"),"Bonjour");
  assert.equal(recruitmentCommand.options[0].type,6);
});
test("génère un visuel de recrutement avec le logo",async()=>{
  const avatar=await sharp(await readFile("public/branding/ay-nova.webp")).resize(512,512,{fit:"contain"}).png().toBuffer();
  const original=globalThis.fetch;
  globalThis.fetch=async(input,init)=>String(input).startsWith("https://cdn.discordapp.com/")
    ?new Response(new Uint8Array(avatar),{headers:{"Content-Type":"image/png"}}):original(input,init);
  try {
    const bytes=await renderRecruitmentImage(roster,{playerName:"LUCA",position:"MDC",number:70,
      avatarUrl:discordAvatarUrl(id,hash,null,guild,"0")!});
    const meta=await sharp(bytes).metadata();
    assert.equal(meta.width,2160);
    assert.equal(meta.height,1215);
    if(process.env.RECRUITMENT_TEST_IMAGE) await writeFile("/tmp/atyom-recruitment.png",bytes);
  } finally {globalThis.fetch=original;}
});
