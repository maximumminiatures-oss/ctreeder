import {poisonAllies} from './poison-allegiance.js';
import {rollCheck} from './interactions.js';
import {setCharacterHp,abilityScoreModifier} from './characters.js';
import {canTouchCharacter,canReceiveHealing} from './spell-effects.js';
import {revealAfterOffense} from './concealment.js';
export const HEALING_TOUCH_SPELL=Object.freeze({name:'Healing Touch',tier:1,classes:['Priest'],duration:'Instant',range:'Close',
 paragraphs:['DC 11. Heal one creature within close for 1d4 HP.'],damage:[],implementationStatus:'implemented',nativeMonsterAbility:true});
const source=actor=>actor?.companion?.source||actor;
export const hasNativeHealingTouch=actor=>/^acolyte$/i.test(source(actor)?.waterBaseName||source(actor)?.name||'');
export const nativeHealingSpellNames=actor=>hasNativeHealingTouch(actor)?['Healing Touch']:[];
export function nativeSpellcastingBonus(actor){
 const monster=source(actor),attack=String(monster?.attack||monster?.['**ATK**']||'');
 const explicit=attack.match(/\bspell\s*([+-]\d+)/i);return explicit?Number(explicit[1]):actor.stats?abilityScoreModifier(actor.stats.WIS):Number(actor.W||0);
}
export function nativeHealingAvailable(actor){return hasNativeHealingTouch(actor)&&!(actor.failedSpellKeys||[]).includes('healing touch')&&!(actor.failedMonsterSpells||[]).includes('healingTouch');}
export function validateHealingTouchTarget(state,caster,targetId){
 const target=[...(state.characters||[]),...(state.entities||[])].find(actor=>actor.id===targetId);
 if(!target||target.defeated||!canReceiveHealing(target)||!canTouchCharacter(state,caster,target))throw Error('Choose a living or dying creature within touch range.');
 return target;
}
export function castNativeHealingTouch(state,caster,targetId,{check=rollCheck,random=Math.random,advantage=false,disadvantage=false}={}){
 if(!nativeHealingAvailable(caster))throw Error('Healing Touch is unavailable.');
 const target=validateHealingTouchTarget(state,caster,targetId);
 revealAfterOffense(caster);
 const result=check(nativeSpellcastingBonus(caster),{doubleRoll:advantage&&!disadvantage,disadvantage:disadvantage&&!advantage});
 const dc=target.conditions?.necrosis?15:11,succeeded=result.roll!==1&&(result.roll===20||result.total>=dc);
 if(!succeeded){
  if(caster.companion){caster.failedSpellKeys=[...new Set([...(caster.failedSpellKeys||[]),'healing touch'])];}
  else caster.failedMonsterSpells=[...new Set([...(caster.failedMonsterSpells||[]),'healingTouch'])];
  return {check:result,dc,succeeded:false,message:`${caster.name} fails to cast Healing Touch.`};
 }
 const rolls=Array.from({length:result.roll===20?2:1},()=>1+Math.floor(random()*4));
 const total=rolls.reduce((a,b)=>a+b,0),before=Number(target.hp);
 if((state.characters||[]).includes(target))setCharacterHp(target,before+total);
 else target.hp=Math.min(Number(target.maxHp)||before,before+total);
 const healed=target.hp-before;
 return {check:result,dc,succeeded:true,critical:result.roll===20,rolls,healed,targetId:target.id,message:`${caster.name} heals ${target.name} with Healing Touch: ${healed} HP restored.`};
}

export function nativeHealingTargets(state,caster,{canSee=()=>true}={}){
 if(!nativeHealingAvailable(caster))return [];
 return [...(state.characters||[]),...(state.entities||[]).filter(actor=>actor.type==='monster')]
  .filter(actor=>!actor.defeated&&poisonAllies(state,caster,actor)&&canReceiveHealing(actor)&&
    Number(actor.hp)<Number(actor.maxHitPoints??actor.maxHp??actor.HP)&&canSee(actor))
  .sort((a,b)=>(Number(b.maxHitPoints??b.maxHp??b.HP)-Number(b.hp))-(Number(a.maxHitPoints??a.maxHp??a.HP)-Number(a.hp)));
}
