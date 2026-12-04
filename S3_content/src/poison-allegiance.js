// Keep identity/ownership in character storage while temporary enemy allegiance
// removes the actor from party presentation, observers and allied targeting.
export function poisonSide(state,actor,seen=new Set()){
 const party=(state.characters||[]).some(member=>member.id===actor?.id);
 if(!actor||seen.has(actor.id))return party?'party':'dungeon';
 const sourceId=actor.conditions?.poisonControl?.sourceId;
 if(!sourceId)return party?'party':'dungeon';
 seen.add(actor.id);
 const source=[...(state.characters||[]),...(state.entities||[])].find(member=>member.id===sourceId);
 return source?poisonSide(state,source,seen):actor.conditions.poisonControl.sourceSide||'dungeon';
}
export const enemyPoisonedPartyMember=(state,actor)=>Boolean(actor?.conditions?.poisonControl)&&poisonSide(state,actor)==='dungeon';
export const poisonAllies=(state,left,right)=>poisonSide(state,left)===poisonSide(state,right);
