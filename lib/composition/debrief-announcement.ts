export const DEFAULT_DEBRIEF_MESSAGE = [
  "📋 **Débrief de la session du {date}** · **{equipe}**",
  "",
  "Merci de lire le bilan collectif, vos notes et les appréciations sur le visuel.",
  "✅ Réagissez avec ✅ à ce message pour valider votre lecture.",
  "🎯 Retenez les axes de progrès pour la prochaine session. Pour toute question ou remarque, échangez avec le staff.",
].join("\n");

export const debriefMessageTemplateOf = (value:{discordMessageTemplate?:string}) =>
  value.discordMessageTemplate ?? DEFAULT_DEBRIEF_MESSAGE;

export function formatDebriefMessage(date:string,team:string,template=DEFAULT_DEBRIEF_MESSAGE):string {
  const values:Record<string,string> = {
    date:date.slice(8,10)+"/"+date.slice(5,7)+"/"+date.slice(0,4), equipe:team.slice(0,80),
  };
  return template.replace(/\{(date|equipe)\}/g,(_,key:string)=>values[key]);
}

export function validateDebriefMessageTemplate(raw:unknown):string|null {
  if(typeof raw!=="string" || !raw.trim() || raw.length>2000 ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(raw)) return null;
  const template=raw.replace(/\r\n?/g,"\n").trim();
  // Discord limite le contenu final, après remplacement des variables.
  if(formatDebriefMessage("2000-12-31","X".repeat(80),template).length>2000) return null;
  return template;
}
