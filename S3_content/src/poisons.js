import {elementalDamage,elementalSaveOptions} from './elemental-effects.js';
import {sameRoute,routeOf} from './underpasses.js';
import {putToSleep} from './conditions.js';
import {abilityScoreModifier} from './characters.js';
import {handItemKind} from './equipment.js';
import {poisonSide} from './poison-allegiance.js';

const copy=value=>structuredClone(value);
const die=(sides,random)=>1+Math.floor(random()*sides);
const dice=(expression,random)=>{const [,n,s]=String(expression).match(/^(\d+)d(\d+)$/);return Array.from({length:Number(n)},()=>die(Number(s),random)).reduce((a,b)=>a+b,0);};
const mod=(actor,stat)=>actor.stats?abilityScoreModifier(actor.stats[stat]??10):Number(actor[{INT:'I',CON:'C',WIS:'W'}[stat]]||0);
const traits=monster=>[...(monster?.talents||[]),...Object.entries(monster?.abilities||{}).map(([k,v])=>`${k.replace(/\*/g,'')}. ${v}`)].join(' ');
export function poisonDefinition(monster){
 if(monster?.poisonProfile)return copy(monster.poisonProfile);
 const source=monster?.companion?.source||monster;
 if(!source)return null;
 const text=traits(source),match=text.match(/\b(?:Poison(?: Breath| Web)?|Toxin)\.\s*(.*?)(?=\s+[A-Z][A-Za-z ]{1,24}\.\s|$)/);
 if(!match){
  if(/^assassin$/i.test(source.name||''))return {monsterName:source.name,level:Number(source.level??source['**LV**'])||0,damage:'1d4'};
  return null;
 }
 const description=match[0],check=description.match(/DC\s+(\d+)\s+(CON|DEX)/i);
 const profile={monsterName:source.name,level:Number(source.level??source['**LV**'])||0,description,
  ...(check?{dc:Number(check[1]),stat:check[2].toUpperCase()}:{})};
 const duration=description.match(/(\d+d\d+)\s+(rounds?|hours?)/i);
 if(duration){profile.durationDice=duration[1];profile.durationUnit=/hour/i.test(duration[2])?'hours':'rounds';}
 if(/turns on.*allies/i.test(description)){profile.condition='poisonControl';profile.endTurnSave={stat:'WIS',dc:15};}
 else if(/paralyz/i.test(description))profile.condition='paralyzed';
 else if(/unconscious/i.test(description))profile.condition='unconscious';
 else if(/sleep/i.test(description))profile.condition='sleeping';
 else if(/(?:go|drop|fall|reduced).*\b0\s+(?:HP|hit points)/i.test(description)){
  profile.zeroHp=true;profile.delayed=Boolean(duration);
  const timer=description.match(/death timer of (\d+)/i);if(timer)profile.deathTimer=Number(timer[1]);
 }else{
  const damage=description.match(/(\d+d\d+)\s+damage/i);if(damage)profile.damage=damage[1];
 }
 if(/Poison Web\./.test(description)){
  profile.condition='poisonWeb';profile.damagePerRound=profile.damage;delete profile.damage;delete profile.dc;delete profile.stat;
  profile.escape={stat:'DEX',dc:12};
 }
 return profile;
}
export const poisonImmune=target=>elementalDamage(target,1,{damageType:'poison'}).immunity==='poison';
export const hasPoisonHarvestTraining=actor=>Boolean(actor&&
 (/\bherbalist\b/i.test(actor.background&&typeof actor.background==='object'?actor.background.name:actor.background||actor.raw?.background||'')||
 /\bthief\b/i.test(actor.className||actor.class||'')&&Number(actor.level)>=3));
export const canHarvestPoison=actor=>Boolean(actor&&!actor.dead&&!actor.slain&&Number(actor.hp)>0&&hasPoisonHarvestTraining(actor));
export function spawnHarvestablePoison(state,monster){
 if(monster.conjuredCreature||!(state.characters||[]).some(actor=>hasPoisonHarvestTraining(actor)&&poisonSide(state,actor)==='party'))return null;
 const profile=poisonDefinition(monster);if(!profile)return null;
 const id=`poison-${monster.id}`;if(state.entities.some(e=>e.id===id))return null;
 const entity={id,type:'treasure',subtype:'unharvested-poison',kind:'poison',name:`${profile.monsterName} poison`,
  poisonProfile:profile,sourceMonsterId:monster.id,x:monster.x,y:monster.y,routeId:routeOf(state,monster),roomId:monster.roomId,
  visible:true,revealed:true,collected:false,value:0,slots:1};
 state.entities.push(entity);return entity;
}
export function applyPoison(state,target,profile,{source=null,check,random=Math.random,harm}={}){
 if(poisonImmune(target))return {immune:true,applied:false,damage:0};
 const saved=profile.dc!=null&&check(mod(target,profile.stat||'CON'),elementalSaveOptions(target,'poison',{state})).total>=profile.dc;
 if(saved)return {saved:true,applied:false,damage:0};
 let damage=0;
 if(profile.damage){damage=elementalDamage(target,dice(profile.damage,random),{damageType:'poison'},state).total;harm?.(target,damage,{alreadyReduced:true});}
 const duration=profile.durationDice?dice(profile.durationDice,random):null;
 const timing=duration==null?{}:profile.durationUnit==='hours'?{milliseconds:duration*3600000}:{rounds:duration};
 const provenance={sourceId:source?.id||'poison',sourceSide:poisonSide(state,source),poison:true,poisonProfile:copy(profile),...timing,...(timing.rounds!=null?{waitForFirstTurn:true}:{})};
 target.conditions||={};
 if(profile.condition){
  if(profile.condition==='sleeping')putToSleep(target,source?.id);
  target.conditions[profile.condition]={...provenance,...(profile.endTurnSave?{endTurnSave:copy(profile.endTurnSave)}:{})};
  if(['sleeping','unconscious'].includes(profile.condition)){target.conditions.prone=true;target.pendingSpell=null;target.focusSpell=null;}
 }
 if(profile.zeroHp){
  if(profile.delayed)target.conditions.poison={...provenance,rounds:null,delayRounds:duration};
  else {harm?.(target,Math.max(0,Number(target.hp)||0),{conditionDamage:true});
   if(profile.deathTimer!=null&&!target.dead){target.dyingRounds=profile.deathTimer;if(target.raw)target.raw.dyingRounds=target.dyingRounds;}}
 }
 if(target.raw){target.raw.conditions=copy(target.conditions);target.raw.hp=target.hp;}
 return {applied:true,damage,condition:profile.condition||null};
}
export function harvestPoison(state,actor,entity,{check,freeSlots=0,random=Math.random,harm}={}){
 if(!canHarvestPoison(actor))throw Error('A herbalist or level 3+ thief must harvest poison.');
 if(!entity||entity.subtype!=='unharvested-poison'||entity.collected||entity.harvestAttempted)throw Error('This poison is no longer available.');
 if(!sameRoute(state,actor,entity)||Math.max(Math.abs(actor.x-entity.x),Math.abs(actor.y-entity.y))>1)throw Error('Stand adjacent to harvest poison.');
 const roll=check(mod(actor,'INT')),dc=10+entity.poisonProfile.level;
 entity.harvestAttempted=true;
 if(roll.roll===1||roll.total<dc){
  entity.collected=true;
  if(roll.roll===1)applyPoison(state,actor,entity.poisonProfile,{source:{id:entity.sourceMonsterId},check,random,harm});
  return {success:false,roll,dc,message:`${actor.name} fails to harvest poison from the ${entity.poisonProfile.monsterName.toLowerCase()}.`};
 }
 const profile=copy(entity.poisonProfile);
 const item={name:`Vial of ${profile.monsterName} poison`,type:'sundry',quantity:1,totalUnits:1,slots:1,value:100*profile.level,
  poisonVial:profile,description:`Apply to a weapon and the next attack will deal ${profile.monsterName} poison.`};
 if(freeSlots>=1){actor.gear||=[];actor.gear.push(item);entity.collected=true;if(actor.raw)actor.raw.gear=copy(actor.gear);}
 else Object.assign(entity,{subtype:'dropped-equipment',kind:'gear',gearItem:item,name:item.name,value:item.value});
 return {success:true,roll,dc,destination:freeSlots>=1?'gear':'floor',item,message:`${actor.name} harvests poison from the ${profile.monsterName.toLowerCase()}.`};
}
export function applyWeaponPoison(actor,index){
 const vial=actor.gear?.[index],weapon=actor.gear?.find(item=>item.equipped&&handItemKind(item)==='weapon');
 if(!vial?.poisonVial)throw Error('That item is not a poison vial.');
 if(!weapon)throw Error('Equip a weapon before applying poison.');
 weapon.poisonCoating=copy(vial.poisonVial);actor.gear.splice(index,1);
 if(actor.raw)actor.raw.gear=copy(actor.gear);
 return {message:`${actor.name} applies ${weapon.poisonCoating.monsterName.toLowerCase()} poison to ${weapon.name.toLowerCase()}.`};
}
export function consumeWeaponPoison(state,actor,weapon,target,options={}){
 if(!weapon?.poisonCoating)return null;
 const profile=copy(weapon.poisonCoating);delete weapon.poisonCoating;
 if(actor.raw)actor.raw.gear=copy(actor.gear);
 return applyPoison(state,target,profile,{...options,source:actor});
}
export function advancePoisonDelays(state,rounds,{harm}={}){
 for(const target of [...(state.characters||[]),...(state.entities||[])]){
  const effect=target.conditions?.poison;
  if(!(effect?.delayRounds>0))continue;
  effect.delayRounds-=rounds;
  if(effect.delayRounds<=0){delete target.conditions.poison;harm?.(target,Math.max(0,Number(target.hp)||0),{conditionDamage:true});}
 }
}
export function poisonStartTurn(state,actor,{harm,random=Math.random}={}){
 const effect=actor?.conditions?.poisonWeb;
 if(!effect?.poisonProfile?.damagePerRound)return null;
 const damage=elementalDamage(actor,dice(effect.poisonProfile.damagePerRound,random),{damageType:'poison'},state).total;
 harm?.(actor,damage,{alreadyReduced:true});return {damage};
}
export function endPoisonedTurn(state,actor,{check}={}){
 const effect=actor?.conditions?.poisonControl;
 if(!effect?.endTurnSave)return null;
 const roll=check(mod(actor,effect.endTurnSave.stat));
 if(roll.total>=effect.endTurnSave.dc){delete actor.conditions.poisonControl;if(actor.raw)actor.raw.conditions=copy(actor.conditions);}
 return {roll,dc:effect.endTurnSave.dc,ended:!actor.conditions.poisonControl};
}
