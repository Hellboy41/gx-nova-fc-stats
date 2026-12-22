type SendMessage = (method:"POST"|"PATCH",id:string|null)=>Promise<string|null>;

/** Une synchronisation automatique ne crée jamais de nouveau message. */
export async function deliverDiscordMessage(existingId:string|null,onlyExisting:boolean,send:SendMessage) {
  if(existingId) {
    const id=await send("PATCH",existingId);
    if(id) return {id,missing:false};
  }
  if(onlyExisting) return {id:null,missing:true};
  const id=await send("POST",null);
  if(!id) throw new Error("Discord n’a pas confirmé le message.");
  return {id,missing:false};
}
