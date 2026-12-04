import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {spawnHarvestablePoison,poisonDefinition,applyPoison} from '../../S3_content/src/poisons.js';
import {monsterAbilityDefinitions,castMonsterAbility} from '../../S3_content/src/monster-abilities.js';
import {buildMonsterCompanion,companionLeaves} from '../../S3_content/src/companions.js';
import {castNativeHealingTouch} from '../../S3_content/src/native-healing.js';
import {canUnderstandCreature,canSpeakCreature} from '../../S3_content/src/monster-languages.js';
import {primaryCreatureType} from '../../S3_content/src/creature-taxonomy.js';
const root=new URL('../../S3_content/',import.meta.url),dom=new JSDOM(await readFile(new URL('index.html',root),'utf8'),{url:'http://localhost/site/'});
Object.assign(globalThis,{window:dom.window,document:dom.window.document,Image:dom.window.Image,__SD_SERVER_RUNTIME__:true});
globalThis.fetch=async input=>new Response(await readFile(new URL(String(input).replace(/^\.\//,''),root)),{headers:{'Content-Type':'application/json'}});
const {executeGameCommand}=await import('../../S3_content/src/main.js');
const catalog=JSON.parse(await readFile(new URL('data/shadowdark-content.json',root))).monsters;
const monster=name=>structuredClone(catalog.find(m=>m.name===name));
test.after(()=>dom.window.close());
function scene(){const width=7;return {seed:123,level:1,map:{width,height:7},generation:{entranceRoomId:'room'},
 tiles:Array.from({length:49},(_,i)=>({x:i%7,y:Math.floor(i/7),type:'floor',roomId:'room'})),rooms:[{id:'room',x:0,y:0,width:7,height:7}],
 visibility:{exploredEver:Array.from({length:49},(_,i)=>`${i%7},${Math.floor(i/7)}`)},
 entities:[{id:'foe',type:'monster',name:'Stingbat',hp:80,maxHp:80,ac:10,level:1,x:3,y:2,roomId:'room',visible:true,hostile:true,attitude:'combat',attitudeChecked:true,attack:'1 claw +0 (1d4)',stealthState:{attempted:true,revealed:true}}],
 characters:[{id:'hero',name:'Telarna',className:'Thief',ancestry:'Human',level:3,hp:30,maxHitPoints:30,armorClass:12,x:2,y:2,roomId:'room',
  stats:{STR:14,DEX:14,INT:14,CON:12,WIS:12,CHA:12},lightSpellLit:true,lightSource:'light-spell',lightRadius:12,equipmentInitialized:true,
  gear:[{name:'Dagger',type:'weapon',equipped:true,slots:1}]}],
 player:{x:2,y:2,roomId:'room',torchLit:true,lightSource:'light-spell',lightRadius:12},activeCharacterId:'hero',rollHistory:[],timers:{lightEverLit:true,lastTickAt:Date.now()},wanderingMonsters:{numerator:0,denominator:6},
 combat:{active:true,round:1,turnIndex:0,actionUsed:false,movementRemaining:6,turnOrder:[{type:'character',id:'hero'},{type:'monster',id:'foe'}],playerOrderIds:['hero'],monsterIds:['foe']}};}
async function command(state,fields,random=.7){const original=Math.random;Math.random=()=>random;try{return await executeGameCommand(state,{character_id:'hero',...fields});}finally{Math.random=original;}}
test('authoritative harvest is one adjacent action, and applying a vial is a separate action',async()=>{
 const s=scene(),body={...monster('Giant Centipede'),id:'corpse',x:2,y:3,roomId:'room'};
 const loot=spawnHarvestablePoison(s,body);assert.ok(loot);
 const result=await command(s,{type:'harvest_poison',entity_id:loot.id});
 const actor=result.state_json.characters[0],index=actor.gear.findIndex(i=>i.poisonVial);assert.ok(index>=0);assert.equal(result.state_json.combat.actionUsed,true);
 await assert.rejects(()=>command(result.state_json,{type:'apply_poison',gear_index:index}),/already acted/);
 result.state_json.combat.actionUsed=false;
 const applied=await command(result.state_json,{type:'apply_poison',gear_index:index});assert.ok(applied.state_json.characters[0].gear[0].poisonCoating);
 assert.equal(applied.state_json.combat.actionUsed,true);assert.equal(applied.state_json.characters[0].gear.some(i=>i.poisonVial),false);
});
test('a coated weapon keeps poison on a miss, and Luck consumes it on the rerolled hit without duplication',async()=>{
 const s=scene();s.characters[0].luckToken=true;s.characters[0].gear[0].poisonCoating={monsterName:'Assassin',level:8,damage:'1d4'};
 const missed=await command(s,{type:'attack',monster_id:'foe'},.01);assert.ok(missed.state_json.characters[0].gear[0].poisonCoating);
 const hit=await command(missed.state_json,{type:'luck'},.8);assert.equal(hit.state_json.characters[0].gear[0].poisonCoating,undefined);
 assert.equal(hit.state_json.characters[0].gear.length,1);assert.ok(hit.state_json.entities.find(e=>e.id==='foe').hp<80);
});
test('a charmed native Assassin retains separate physical and poison components against undead',async()=>{
 const s=scene(),source={...monster('Assassin'),id:'native',x:2,y:2,roomId:'room',hp:20,maxHp:20};
 const c=buildMonsterCompanion(source,{id:'hero',kind:'charmed',random:()=>0});s.characters=[c];c.lightSpellLit=true;c.lightSource='light-spell';c.lightRadius=12;
 Object.assign(s.entities[0],{name:'Zombie',tags:['undead'],hp:80,maxHp:80});
 const result=await command(s,{type:'attack',monster_id:'foe'},.7);
 assert.equal(result.state_json.entities.find(e=>e.id==='foe').hp,77,'one 1d4 physical die hits; the other poison die is negated');
});
test('Stink Bomb is poison, affects exactly one target and does nothing to poison-immune targets',()=>{
 const caster={...monster('Goblin Shaman'),id:'shaman',stealthed:true};const entry=monsterAbilityDefinitions(caster).find(e=>e[0]==='stinkBomb');
 assert.equal(entry[6].damageType,'poison');const target={id:'z',name:'Zombie',type:'monster',hp:10,tags:['undead']};
 let checks=0;castMonsterAbility({characters:[],entities:[]},caster,entry,[target],{check:()=>{checks++;return {roll:12,total:14};},harm:()=>{throw Error('Poison immunity failed');}});
 assert.equal(checks,1,'casting check only; no saving check for an immune target');assert.equal(target.hp,10);assert.equal(target.conditions,undefined);assert.equal(caster.stealthed,false);
});
test('silent undead understand but cannot answer; spores exclude poison-immune interlocutors',()=>{
 const human={name:'Hero',ancestry:'Human',className:'Fighter',languages:'Common'},skeleton={...monster('Skeleton'),type:'monster'};
 assert.equal(canUnderstandCreature(skeleton,human),true);assert.equal(canSpeakCreature(skeleton),false);
 const mushroom={...monster('Mushroomfolk'),type:'monster'};assert.equal(canUnderstandCreature(human,mushroom),true);
 assert.equal(canUnderstandCreature(skeleton,mushroom),false);
});
test('native healing loss and assigned faith survive companion departure',()=>{
 const s=scene(),c=buildMonsterCompanion({...monster('Acolyte'),id:'native',type:'monster',hp:6,maxHp:6,x:2,y:2,roomId:'room'},{id:'helper',kind:'charmed',random:()=>0});
 s.characters.push(c);castNativeHealingTouch(s,c,'hero',{check:()=>({roll:1,total:3})});companionLeaves(s,c);
 const returned=s.entities.find(e=>e.id==='native');assert.ok(returned.failedMonsterSpells.includes('healingTouch'));assert.equal(returned.deity,c.deity);
});
test('every included creature has exactly one primary category and the five excluded NPCs cannot spawn',()=>{
 const omitted=['Rathgamnon','Mordanticus the Flayed','Obe-Ixx of Azarumme','The Ten-Eyed Oracle','The Wandering Merchant'];
 for(const name of omitted)assert.ok(!catalog.some(m=>m.name===name));
 for(const source of catalog){const category=primaryCreatureType({...source,type:'monster'});assert.ok(category,source.name);assert.equal(source.tags.filter(tag=>['fiend','fey','undead','primordial','celestial','aberration','animal','construct','dragon','giant','monstrosity','ooze','plant','lycanthrope','humanoid'].includes(tag)).length,1,source.name);}
});

test('combat ends while all surviving enemies are temporary poison allies, without losing their poison duration',async()=>{
 const s=scene();s.entities[0].conditions={poisonControl:{sourceId:'hero',sourceSide:'party',poison:true,rounds:4,endTurnSave:{stat:'WIS',dc:15}}};
 let result=await command(s,{type:'end_turn'});
 assert.equal(result.state_json.combat.active,false);assert.match(result.message,/No hostile monsters remain/);
 assert.equal(result.state_json.entities.find(e=>e.id==='foe').conditions.poisonControl.rounds,4);
 result=await command(result.state_json,{type:'tick',elapsed_ms:0});
 assert.equal(result.state_json.combat.active,false,'seeing/hearing the temporary ally cannot immediately restart combat');
 assert.ok(result.state_json.entities.find(e=>e.id==='foe').conditions.poisonControl);
});
