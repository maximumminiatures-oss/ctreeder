import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {conditionAttackMode} from '../../S3_content/src/conditions.js';
import {elementalDamage} from '../../S3_content/src/elemental-effects.js';
import {monsterDamageProfile,resolveMonsterDamage,spellDamageType} from '../../S3_content/src/monster-damage.js';
import {rollDamageExpression} from '../../S3_content/src/damage.js';
import {poisonDefinition,applyPoison,spawnHarvestablePoison,harvestPoison,applyWeaponPoison,consumeWeaponPoison,endPoisonedTurn} from '../../S3_content/src/poisons.js';
import {createEmptyDungeonState,getTile} from '../../S3_content/src/state-schema.js';
import {quenchImmersedEffects} from '../../S3_content/src/water-rules.js';
import {immerseDroppedLight} from '../../S3_content/src/dropped-water-gear.js';
import {removeAffliction,restorableConditions,blockedByAffliction} from '../../S3_content/src/creature-afflictions.js';
import {setCharacterHp,decrementCharacterDyingRounds} from '../../S3_content/src/characters.js';
import {castMagicMissile} from '../../S3_content/src/magic-missile.js';
import {monsterAbilityDefinitions,castMonsterAbility} from '../../S3_content/src/monster-abilities.js';
const catalog=JSON.parse(readFileSync(new URL('../../S3_content/data/shadowdark-content.json',import.meta.url))).monsters;
const monster=name=>structuredClone(catalog.find(m=>m.name===name&&m.source[0]!=='srd5e'));
const hero=(extra={})=>({id:'hero',name:'Telarna',className:'Thief',level:3,hp:30,maxHitPoints:30,x:2,y:2,gear:[],stats:{INT:14,CON:12,WIS:12},...extra});
const roll=(number,total=number)=>()=>({roll:number,total});
const harm=(target,amount)=>{target.hp=Math.max(0,target.hp-amount);return amount;};
test('hidden attacker and hidden prone target cancel all sources; nonadjacent ranged attacks against prone have disadvantage',()=>{
 assert.deepEqual(conditionAttackMode({invisible:true,conditions:{prone:true}},{attacker:{stealthed:true},melee:true}),{doubleRoll:false,disadvantage:false});
 assert.deepEqual(conditionAttackMode({conditions:{prone:true}},{attacker:{},melee:false,close:false}),{doubleRoll:false,disadvantage:true});
 assert.deepEqual(conditionAttackMode({conditions:{prone:true}},{attacker:{stealthed:true},melee:false,close:false}),{doubleRoll:false,disadvantage:false});
});
test('Assassin mixed damage triples both components and poison immunity removes only poison',()=>{
 const foe={name:'Assassin'},attack={name:'poisoned dagger',damageExpression:'2d4'};
 const damage=rollDamageExpression('6d4',()=>.99);
 const result=resolveMonsterDamage(foe,attack,damage,{tags:['undead'],gear:[]});
 assert.equal(result.original,24);assert.equal(result.total,12);
 assert.deepEqual(result.components.map(c=>[c.damageType,c.amount,c.total]),[['piercing',12,12],['poison',12,0]]);
});
test('Archangel fire bonus reduces independently and special monster names never turn a rend into elemental damage',()=>{
 const result=resolveMonsterDamage({name:'Archangel'},{name:'sword',damageExpression:'2d12'},rollDamageExpression('2d12',()=>.99),{gear:[{equipped:true,magic:{resistance:'fire'}}]});
 assert.equal(result.total,18);assert.equal(monsterDamageProfile({name:'Fire Dragon'},{name:'rend'}).damageType,null);
 assert.equal(monsterDamageProfile({name:'Fire Elemental'},{name:'touch'}).damageType,'fire');
 assert.equal(monsterDamageProfile({name:'Wyvern'},{name:'stinger',detail:'(1d6 + poison)'}).damageType,null);
 assert.equal(monsterDamageProfile({name:'Wyvern'},{name:'Poison'}).damageType,'poison');
});
test('new spell and monster damage kinds follow the user mappings',()=>{
 assert.equal(spellDamageType('Smite',{alignment:'Chaotic'}),'necrotic');assert.equal(spellDamageType('Wrath',{alignment:'Neutral'}),'radiant');
 for(const name of ['Magic Missile','Disintegrate'])assert.equal(spellDamageType(name),'force');
 assert.equal(spellDamageType('Cloudkill'),'poison');
 assert.equal(monsterDamageProfile({name:'Mummy'},{name:'rot touch'}).damageType,'necrotic');
 assert.equal(monsterDamageProfile({name:'Brain Eater'},{name:'tentacle'}).damageType,'psychic');
 assert.equal(monsterDamageProfile({name:'Vampire'},{name:'bite',detail:'1d8 + Blood Drain'}).damageType,'necrotic');
});
test('all undead and constructs are immune to poison HP damage and poison conditions',()=>{
 for(const tags of [['undead'],['construct'],['golem']]){
  const target=hero({tags});assert.equal(elementalDamage(target,29,'poison').total,0);
  const result=applyPoison({},target,{dc:12,condition:'paralyzed',durationDice:'1d4'},{check:()=>{throw Error('An immune creature must not roll.');},harm});
  assert.equal(result.immune,true);assert.equal(target.conditions,undefined);
 }
});
test('Centipede poison uses its printed paralysis and no generic poisoned action lock',()=>{
 const definition=poisonDefinition(monster('Giant Centipede'));assert.equal(definition.dc,12);assert.equal(definition.condition,'paralyzed');
 const target=hero();applyPoison({},target,definition,{source:{id:'centipede'},check:roll(1),random:()=>.99,harm});
 assert.equal(target.conditions.paralyzed.rounds,4);assert.equal(target.hp,30);
 assert.equal(blockedByAffliction({conditions:{poison:{},stupefied:{},toxin:{}}}),false);
});
test('harvesting is one adjacent INT attempt and full inventory turns poison into normal priced floor loot',()=>{
 const actor=hero(),foe={...monster('Giant Centipede'),id:'centipede',x:3,y:2};
 const state={characters:[actor],entities:[]};const entity=spawnHarvestablePoison(state,foe);assert.ok(entity);
 assert.throws(()=>harvestPoison(state,{...actor,x:20},entity,{check:roll(20),freeSlots:1}),/adjacent/);
 assert.equal(entity.harvestAttempted,undefined);
 const result=harvestPoison(state,actor,entity,{check:roll(10,12),freeSlots:0});assert.equal(result.success,true);
 assert.equal(result.dc,11);assert.equal(entity.subtype,'dropped-equipment');assert.equal(entity.value,100);assert.equal(entity.gearItem.slots,1);
 assert.throws(()=>harvestPoison(state,actor,entity,{check:roll(20),freeSlots:1}),/no longer/);
});
test('failed harvest is exhausted and natural one immediately inflicts that source poison',()=>{
 const actor=hero(),foe={...monster('Giant Centipede'),id:'centipede',x:3,y:2};const state={characters:[actor],entities:[]};
 const entity=spawnHarvestablePoison(state,foe);const result=harvestPoison(state,actor,entity,{check:roll(1),random:()=>0,harm});
 assert.equal(result.success,false);assert.equal(entity.collected,true);assert.equal(actor.conditions.paralyzed.rounds,1);assert.equal(actor.gear.length,0);
 const careful=hero(),savedState={characters:[careful],entities:[]},second=spawnHarvestablePoison(savedState,foe);let saves=0;
 const resisted=harvestPoison(savedState,careful,second,{check:()=>++saves===1?{roll:1,total:3}:{roll:20,total:22},random:()=>0,harm});
 assert.equal(resisted.success,false);assert.equal(saves,2);assert.equal(careful.conditions?.paralyzed,undefined,'the natural-1 mishap still permits the normal poison save');

 assert.equal(spawnHarvestablePoison({characters:[hero({level:2})],entities:[]},foe),null);
});
test('coating survives save/load and is consumed only when the hit-resolution function executes',()=>{
 const actor=hero({gear:[{name:'Longsword',type:'weapon',equipped:true},{name:'Vial',poisonVial:poisonDefinition(monster('Giant Centipede'))}]});
 applyWeaponPoison(actor,1);assert.equal(actor.gear.length,1);const restored=JSON.parse(JSON.stringify(actor));
 assert.ok(restored.gear[0].poisonCoating);const target=hero({id:'target'});
 consumeWeaponPoison({},restored,restored.gear[0],target,{check:roll(1),random:()=>0,harm});
 assert.equal(restored.gear[0].poisonCoating,undefined);assert.equal(target.conditions.paralyzed.rounds,1);
});
test('Erinyes poison controls until an end-of-turn WIS success',()=>{
 const profile=poisonDefinition(monster('Erinyes'));assert.equal(profile.condition,'poisonControl');assert.deepEqual(profile.endTurnSave,{stat:'WIS',dc:15});
 const actor=hero();applyPoison({},actor,profile,{source:{id:'erinyes'},check:roll(1),random:()=>.99,harm});
 assert.equal(endPoisonedTurn({},actor,{check:roll(12,13)}).ended,false);assert.equal(endPoisonedTurn({},actor,{check:roll(14,15)}).ended,true);
});
test('immersion removes only fire, retains Acid Arrow targets, and dropped lights differ from carried lights',()=>{
 const state=createEmptyDungeonState(1),actor=hero();state.characters=[actor];getTile(state,2,2).type='floor';getTile(state,2,2).meta.slowWater=true;
 actor.conditions={hellfire:{}};actor.spellEffects=[{damageType:'acid',ongoing:true},{damageType:'fire',ongoing:true}];
 const caster=hero({id:'caster',focusSpell:{spell:'acid arrow',targetIds:[actor.id]}});state.characters.push(caster);
 assert.equal(quenchImmersedEffects(state,actor),true);assert.equal(actor.spellEffects.length,1);assert.equal(caster.focusSpell.targetIds.length,1);
 const torch={name:'Torch',lit:true,value:.5};immerseDroppedLight(state,torch,actor);assert.equal(torch.name,'Ruined Torch');assert.equal(torch.lit,false);
 const lantern={name:'Lantern',lit:true,value:5};immerseDroppedLight(state,lantern,actor);assert.equal(lantern.lit,false);assert.equal(lantern.value,5);
});
test('Restoration stabilizes without healing or reviving and stability survives repeated HP bookkeeping',()=>{
 const actor=hero({hp:0,dyingRounds:2,conditions:{},raw:{}}),state={characters:[actor],entities:[]};
 assert.ok(restorableConditions(actor).some(e=>e.key==='dying'));removeAffliction(state,actor,'dying');assert.equal(actor.hp,0);assert.equal(actor.conditions.stable,true);
 setCharacterHp(actor,0);decrementCharacterDyingRounds(actor);assert.equal(actor.dead,undefined);assert.equal(actor.dyingRounds,0);
 setCharacterHp(actor,1);assert.equal(actor.conditions.stable,undefined);assert.equal(actor.hp,1);
 assert.equal(restorableConditions({...actor,dead:true,dyingRounds:2}).some(e=>e.key==='dying'),false);
});
test('stupefaction blocks wizard casting without spending a roll; Stink Bomb is a one-target combat spell',()=>{
 assert.throws(()=>castMagicMissile({},hero({conditions:{stupefied:{}}}),{rollCheck:()=>{throw Error('Should not roll');}}),/Stupefied/);
 const shaman={name:'Goblin, Shaman',id:'shaman',W:2};const entry=monsterAbilityDefinitions(shaman).find(e=>e[0]==='stinkBomb');assert.equal(entry[6].spell,'WIS');
 assert.throws(()=>castMonsterAbility({},shaman,entry,[hero(),hero()],{}),/exactly one/);
});
