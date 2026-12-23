import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { downloadRecruitmentPhoto, normalizeRecruitmentPhoto, recruitmentPortrait, validAttachmentUrl } from "@/lib/discord/recruitment-photo";
import { recruitmentCommand } from "@/lib/discord/recruitment";

const id="123456789012345678",channel="234567890123456789";
const url=`https://cdn.discordapp.com/attachments/${channel}/${id}/photo%20club.png?ex=123&is=456&hm=abc`;

test("option photo facultative et URL Discord limitées à la pièce jointe",()=>{
  const option=recruitmentCommand.options.find(o=>o.name==="photo");
  assert.equal(option?.type,11);
  assert.equal(option?.required,false);
  assert.ok(validAttachmentUrl(url,id));
  assert.ok(validAttachmentUrl(url.replace("/attachments/","/ephemeral-attachments/"),id));
  assert.ok(validAttachmentUrl(url.replace(channel+"/",channel+"/345678901234567890/"),id));
  assert.ok(validAttachmentUrl(url.replace(channel,"0").replace("/attachments/","/ephemeral-attachments/"),id));
  for(const bad of [
    url.replace("cdn.discordapp.com","cdn.discordapp.com.evil.example"),
    url.replace("https:","http:"),
    url.replace(id,"345678901234567890"),
    url.replace("photo%20club.png","photo%2Fsecret.png"),
    url.replace("/attachments/","/unrelated/"),
    url.replace("/attachments/","/ephemeral-attachments/").replace("cdn.discordapp.com","evil.example"),
    url+"&redirect=evil",
  ]) assert.equal(validAttachmentUrl(bad,id),false);
});

test("photo temporaire Discord avec métadonnées partielles",async()=>{
  const source=await sharp({create:{width:1254,height:1254,channels:4,background:{r:10,g:80,b:160,alpha:0.8}}}).png().toBuffer();
  const ephemeral=url.replace("/attachments/","/ephemeral-attachments/");
  const original=globalThis.fetch;
  globalThis.fetch=async(input,init)=>{
    assert.equal(String(input),ephemeral);
    assert.equal(init?.redirect,"error");
    return new Response(new Uint8Array(source),{headers:{"Content-Type":"image/png"}});
  };
  try {
    const encoded=await downloadRecruitmentPhoto({url:ephemeral},id);
    assert.ok(encoded.length>0);
    await assert.rejects(()=>downloadRecruitmentPhoto({url:ephemeral,id:"345678901234567890"},id),/introuvable/);
    await assert.rejects(()=>downloadRecruitmentPhoto({url:ephemeral,id,size:8_000_001},id),/volumineuse/);
  } finally {globalThis.fetch=original;}
});

test("photo jointe normalisée et réutilisée sans télécharger la PP Discord",async()=>{
  const source=await sharp({create:{width:320,height:480,channels:3,background:"#7825d5"}}).png().toBuffer();
  const original=globalThis.fetch;
  let calls=0;
  globalThis.fetch=async(input,init)=>{
    calls++;
    assert.equal(String(input),url);
    assert.equal(init?.redirect,"error");
    return new Response(new Uint8Array(source),{headers:{"Content-Type":"image/png"}});
  };
  try {
    const encoded=await downloadRecruitmentPhoto({id,url,size:source.length},id);
    const portrait=await recruitmentPortrait("unused",encoded);
    const meta=await sharp(portrait).metadata();
    assert.equal(meta.width,860);
    assert.equal(meta.height,860);
    assert.equal(calls,1);
    await assert.rejects(()=>downloadRecruitmentPhoto({id,url,size:8_000_001},id));
    await assert.rejects(()=>recruitmentPortrait("unused","not base64"));
    await assert.rejects(()=>normalizeRecruitmentPhoto(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'/>")));
  } finally {globalThis.fetch=original;}
});
