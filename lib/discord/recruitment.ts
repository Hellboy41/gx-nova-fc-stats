export const RECRUITMENT_POSITIONS=["GB","DC","DCG","DCD","DD","DG","MDC","MC","MCG","MCD","MOC","MG","MD","ATG","ATD","BU","AT"] as const;
export type RecruitmentPosition=typeof RECRUITMENT_POSITIONS[number];
export const validSnowflake=(v:unknown):v is string=>typeof v==="string" && /^\d{15,24}$/.test(v);
export const validPosition=(v:unknown):v is RecruitmentPosition=>typeof v==="string" && (RECRUITMENT_POSITIONS as readonly string[]).includes(v);
export function recruitmentName(value:unknown) {
  return typeof value==="string"?value.replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,40):"";
}
export function discordAvatarUrl(id:unknown,avatar:unknown,memberAvatar:unknown,guild:unknown,discriminator:unknown) {
  if(!validSnowflake(id) || !validSnowflake(guild)) return null;
  const hash=(v:unknown):v is string=>typeof v==="string" && /^(?:a_)?[a-f0-9]{32}$/i.test(v);
  if(hash(memberAvatar)) return "https://cdn.discordapp.com/guilds/"+guild+"/users/"+id+"/avatars/"+memberAvatar+".png?size=512";
  if(hash(avatar)) return "https://cdn.discordapp.com/avatars/"+id+"/"+avatar+".png?size=512";
  const index=typeof discriminator==="string" && /^\d{4}$/.test(discriminator) && discriminator!=="0" && discriminator!=="0000"
    ?Number(discriminator)%5:Number((BigInt(id)>>BigInt(22))%BigInt(6));
  return "https://cdn.discordapp.com/embed/avatars/"+index+".png";
}
export function validAvatarUrl(value:unknown) {
  return typeof value==="string" &&
    /^https:\/\/cdn\.discordapp\.com\/(?:avatars\/\d{15,24}\/(?:a_)?[a-f0-9]{32}\.png\?size=512|guilds\/\d{15,24}\/users\/\d{15,24}\/avatars\/(?:a_)?[a-f0-9]{32}\.png\?size=512|embed\/avatars\/[0-5]\.png)$/i.test(value);
}
export function recruitmentMessage(name:string,team:string,position:string,number:number|null,custom?:string) {
  const clean=(s:string)=>s.replace(/([\\*_~`|>])/g,"\\$1").replace(/@/g,"＠");
  if(custom?.trim()) return custom.trim().slice(0,700);
  return [
    "✍️ **Nouvelle recrue chez "+clean(team)+" !**",
    "Bienvenue à **"+clean(name)+"**, qui rejoint le club au poste de **"+position+"**"+(number?" avec le numéro **"+number+"**":"")+".",
    "🔥 Toute l’équipe te souhaite une belle saison sous nos couleurs. Bienvenue au club !",
  ].join("\n");
}
export function recruitmentAuthorized(roles:unknown,staffRole:string) {
  return Array.isArray(roles) && validSnowflake(staffRole) && roles.includes(staffRole);
}
export const recruitmentCommand={
  name:"recrutement",description:"Préparer une annonce de recrutement du club",type:1,
  options:[
    {type:6,name:"joueur",description:"Membre Discord qui rejoint le club",required:true},
    {type:3,name:"poste",description:"Poste du joueur",required:true,choices:RECRUITMENT_POSITIONS.map(p=>({name:p,value:p}))},
    {type:4,name:"numero",description:"Numéro de maillot",required:false,min_value:1,max_value:99},
    {type:3,name:"message",description:"Texte personnalisé (facultatif)",required:false,max_length:700},
    {type:11,name:"photo",description:"Photo de profil personnalisée (PNG, JPG ou WebP, 8 Mo max.)",required:false,file_types:[".png",".jpg",".jpeg",".webp"]},
  ],
};
