import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {tableTreasureValue} from '../../S3_content/src/treasure-valuation.js';
import {formatTreasureValue,createTreasureDetails,createCoinTreasureForValue,rebalancePrintedTreasure} from '../../S3_content/src/treasure.js';
import {SeededRng} from '../../S3_content/src/rng.js';
import {beginPartyRest,advancePartyRest,restSupplyStatus} from '../../S3_content/src/rest.js';
import {hasLiveTimedLight,TORCH_DURATION_MS,lightNewTorch} from '../../S3_content/src/timers.js';
import {serializeDungeonState,hydrateDungeonState} from '../../S3_content/src/persistence.js';
import {assignNpcFaith,NPC_DEITIES} from '../../S3_content/src/npc-faith.js';
import {buildMonsterCompanion} from '../../S3_content/src/companions.js';
import {castNativeHealingTouch,nativeHealingAvailable,nativeHealingTargets,nativeSpellcastingBonus} from '../../S3_content/src/native-healing.js';
import {normalizeCharacterState} from '../../S3_content/src/characters.js';
const catalog=JSON.parse(readFileSync(new URL('../../S3_content/data/shadowdark-content.json',import.meta.url))).monsters;
const monster=name=>structuredClone(catalog.find(m=>m.name===name));
const roll=(value,total=value)=>()=>({roll:value,total,modifier:total-value});
function scene(){return {seed:1,level:1,map:{width:8,height:8},generation:{entranceRoomId:'r'},rooms:[{id:'r',x:0,y:0,width:8,height:8}],halls:[],
 tiles:Array.from({length:64},(_,i)=>({x:i%8,y:Math.floor(i/8),type:'floor',roomId:'r',meta:{}})),entities:[],visibility:{exploredEver:new Set(Array.from({length:64},(_,i)=>`${i%8},${Math.floor(i/8)}`))},player:{},combat:{active:false},
 characters:[{id:'hero',name:'Telarna',hp:5,maxHitPoints:10,className:'Fighter',ancestry:'Human',level:1,roomId:'r',x:2,y:2,
  stats:{STR:12,DEX:12,CON:10,INT:10,WIS:10,CHA:10},gear:[{name:'Rations',quantity:2},{name:'Torch',quantity:6,totalUnits:6,lit:true,equipped:true,slots:6}],raw:{},lightSource:'torch',lightRadius:6}]};}
test('material, object size and craftsmanship price mundane treasure independently of list position',()=>{
 const price=(adj,noun,options)=>tableTreasureValue('jewels',adj,noun,options);
 assert.ok(price('copper','buckle')<price('silver','buckle'));assert.ok(price('silver','buckle')<price('gold','buckle'));
 assert.ok(price('gold','buckle')<price('diamond','ring'));
 for(const [value,text] of [[0,'0 gp'],[.08,'8 cp'],[.5,'5 sp'],[1.75,'1 gp 7 sp 5 cp'],[1005,'1005 gp']])assert.equal(formatTreasureValue(value),text);
 assert.ok(price('copper','spittoon')>price('silver','ring'),'large base metal may exceed a tiny precious object');
 assert.ok(price('gold','crown')>price('gold','ring'));
 assert.equal(price('silver','ring',{quantity:3}),price('silver','ring')*3);
 assert.equal(price('silver','ring',{craftsmanship:2}),price('silver','ring')*2);
 assert.equal(price('silver','ring',{size:2}),price('silver','ring')*2);
 assert.ok(tableTreasureValue('gems','flawless','diamond')>tableTreasureValue('gems','flawed','diamond'));
 assert.ok(tableTreasureValue('instrument','masterwork','lute')>tableTreasureValue('instrument','broken','lute'));
});
test('generated table valuation metadata records the inputs, and budget normalization never inflates a named object',()=>{
 const rng=new SeededRng(4),state={level:1};
 let copperBuckle;
 for(let i=0;i<20000;i++){const loot=createTreasureDetails(state,rng);if(loot.name==='copper buckle'){copperBuckle=loot;break;}}
 assert.ok(copperBuckle);assert.equal(copperBuckle.value,.08);assert.equal(copperBuckle.valuation.noun,'buckle');
 const pile={...copperBuckle,id:'buckle',type:'treasure'};state.entities=[pile];state.generation={};
 assert.equal(rebalancePrintedTreasure(state,4400),4399.92);assert.equal(pile.value,.08);
});
test('new coin allocation keeps denomination probabilities and all physical coins survive serialization',()=>{
 for(const [draw,denomination] of [[0,'copper'],[.3,'silver'],[.99,'gold']]){
  const loot=createCoinTreasureForValue({level:1},{nextFloat:()=>draw},700.25);
  assert.equal(loot.coinBreakdown.gold*100+loot.coinBreakdown.silver*10+loot.coinBreakdown.copper,70025);
  assert.ok(loot.coinBreakdown[denomination]>0);
  assert.deepEqual(JSON.parse(JSON.stringify(loot)).coinBreakdown,loot.coinBreakdown);
 }
});
test('rest expires carried and dropped torch/lantern fuel after one game hour, preserving spare supplies',()=>{
 const s=scene();s.characters[0].gear.push({name:'Lantern',quantity:1,lit:true,equipped:true,slots:1});
 s.entities=[{id:'ground',type:'treasure',subtype:'dropped-equipment',lightSource:'torch',lightRadius:6,gearItem:{name:'Torch',lit:true}},
  {id:'lantern',type:'treasure',subtype:'dropped-equipment',lightSource:'lantern',lightRadius:12,gearItem:{name:'Lantern',lit:true}}];
 lightNewTorch(s);beginPartyRest(s,{safe:true,now:0});
 assert.equal(hasLiveTimedLight(s),true);advancePartyRest(s,{now:999});assert.equal(hasLiveTimedLight(s),true);
 advancePartyRest(s,{now:1000});assert.equal(hasLiveTimedLight(s),false);
 assert.equal(s.timers.torchElapsedMs,TORCH_DURATION_MS);assert.equal(s.characters[0].gear.find(i=>i.name==='Torch').quantity,2);
 assert.equal(s.characters[0].gear.find(i=>i.name==='Lantern').lit,false);assert.equal(s.entities.some(e=>e.id==='ground'),false);
 assert.equal(s.entities.find(e=>e.id==='lantern').gearItem.lit,false);
 advancePartyRest(s,{now:8000});assert.equal(hasLiveTimedLight(s),false);assert.equal(s.characters[0].gear.find(i=>i.name==='Torch').quantity,2);
});
test('interrupted rest, save and resumed rest do not relight or consume spare lights a second time',()=>{
 let s=scene();lightNewTorch(s);beginPartyRest(s,{now:0});
 advancePartyRest(s,{now:1000,encounter:()=>true,interruptionCheck:roll(20)});
 assert.equal(hasLiveTimedLight(s),false);s=hydrateDungeonState(serializeDungeonState(s));
 const torches=s.characters[0].gear.find(i=>i.name==='Torch').quantity;
 beginPartyRest(s,{safe:true,now:10000});advancePartyRest(s,{now:18000});
 assert.equal(hasLiveTimedLight(s),false);assert.equal(s.characters[0].gear.find(i=>i.name==='Torch').quantity,torches);
 s.characters[0].gear=[{name:'Ruined Torch',quantity:20},{name:'Rations',quantity:10}];s.rest=null;
 assert.equal(restSupplyStatus(s).sufficient,false);
});
test('NPC alignment/god odds match every weighted bucket and assignments persist',()=>{
 for(let i=0;i<7;i++){
  const m={...monster('Acolyte'),id:'a'};let n=0;assignNpcFaith(m,{random:()=>n++?0:(i+.5)/7});
  assert.equal(m.alignment,i<4?'Chaotic':i<6?'Neutral':'Lawful');assert.ok(NPC_DEITIES[m.alignment].includes(m.deity));
  const saved=JSON.parse(JSON.stringify(m));assignNpcFaith(saved,{random:()=>{throw Error('Faith rerolled');}});assert.deepEqual(saved,m);
 }
 for(let i=0;i<4;i++){const m=monster('Druid');assignNpcFaith(m,{random:()=>(i+.5)/4});assert.equal(m.alignment,'Neutral');assert.equal(m.deity,i<3?'Gede':'Ord');}
 for(let i=0;i<3;i++){const m=monster('Priest');let n=0;assignNpcFaith(m,{random:()=>n++?(i+.5)/3:.99});assert.equal(m.deity,i<2?'Saint Terragnis':'Madeera the Covenant');}
});
test('recruited acolyte keeps printed spell bonus and Healing Touch through normalization and save/load',()=>{
 let s=scene();const m={...monster('Acolyte'),id:'a',type:'monster',hp:6,maxHp:6,x:3,y:2,roomId:'r'};
 assignNpcFaith(m,{random:()=>.1});let c=buildMonsterCompanion(m,{id:'friend',kind:'charmed',random:()=>0});s.characters.push(c);
 normalizeCharacterState(s);s=hydrateDungeonState(serializeDungeonState(s));c=s.characters.find(a=>a.id==='friend');
 assert.equal(nativeHealingAvailable(c),true);assert.equal(c.deity,m.deity);assert.equal(c.alignment,m.alignment);
 assert.equal(nativeSpellcastingBonus(c),Number(m.attack.match(/spell\s*([+-]\d+)/i)[1]));
 let result=castNativeHealingTouch(s,c,'hero',{check:roll(12),random:()=>0});assert.equal(result.healed,1);
 result=castNativeHealingTouch(s,c,'hero',{check:roll(20),random:()=>.99});assert.deepEqual(result.rolls,[4,4]);assert.equal(s.characters[0].hp,10);
 castNativeHealingTouch(s,c,'hero',{check:roll(1)});assert.equal(nativeHealingAvailable(c),false);
});
test('native acolyte AI chooses wounded allies and stops offering healing after spell failure',()=>{
 const s=scene(),caster={...monster('Acolyte'),id:'a',type:'monster',x:3,y:2,roomId:'r',hp:6,maxHp:6};
 const ally={id:'ally',type:'monster',name:'Goblin',hp:1,maxHp:5,x:3,y:3,roomId:'r'};s.entities=[caster,ally];
 assert.deepEqual(nativeHealingTargets(s,caster).map(a=>a.id),['ally']);
 const result=castNativeHealingTouch(s,caster,'ally',{check:roll(12),random:()=>.99});assert.equal(result.healed,4);
 ally.hp=1;castNativeHealingTouch(s,caster,'ally',{check:roll(1)});assert.deepEqual(nativeHealingTargets(s,caster),[]);
});
