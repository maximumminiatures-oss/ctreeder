import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';
import {cookingRollMode,cookingMealTier,cookingResultTier,cookingMeal,createCampCooking,campCookingMessages} from '../../S3_content/src/camp-cooking.js';
import {renderCampCooking} from '../../S3_content/src/camp-cooking-view.js';
import data from '../../S3_content/src/camp-cooking-data.js';
import {beginPartyRest,acceptPartyRest,advancePartyRest,cancelPartyRest} from '../../S3_content/src/rest.js';
import {serializeDungeonState,hydrateDungeonState} from '../../S3_content/src/persistence.js';
const person=(name,ancestry='Human')=>({id:name,name,ancestry,stats:{STR:10,CON:10,INT:10,WIS:14},hp:3,maxHitPoints:8,x:2,y:2,roomId:'room',gear:[{name:'Rations',quantity:3},{name:'Torch',quantity:4}],raw:{}});
const scene=()=>({seed:1,level:1,map:{width:7,height:7},characters:[person('Telarna'),person('Ad','Halfling')],entities:[],tiles:[],rooms:[{id:'room'}],combat:{active:false},player:{}});

test('all supplied meal tables and result sentences are retained in the generated browser data',()=>{
 assert.deepEqual(data,JSON.parse(fs.readFileSync(new URL('../../S3_content/data/camp-meals.json',import.meta.url),'utf8')));
 for(const [key,count] of Object.entries({mealTypes:6,halflingMealTypes:9,poor:18,plain:21,rustic:37,rich:26,failures:15})){
  assert.equal(data[key].length,count,key);assert.equal(new Set(data[key]).size,count,key);
 }
});
test('confirmed meal and result boundaries include every formerly overlapping total exactly once',()=>{
 for(const [total,tier] of [[-100,'poor'],[5,'poor'],[6,'plain'],[9,'plain'],[10,'rustic'],[11,'rustic'],[14,'rustic'],[15,'choice'],[17,'choice'],[18,'feast'],[24,'feast']])assert.equal(cookingMealTier(total),tier);
 for(const [total,tier] of [[-100,'failures'],[5,'failures'],[6,'filling'],[12,'filling'],[13,'delicious'],[17,'delicious'],[18,'exquisite'],[24,'exquisite']])assert.equal(cookingResultTier(total),tier);
});
test('both independent WIS checks use the cooking ancestry mode, without granting unrelated traits',()=>{
 for(const ancestry of ['Human','Elf','Halfling','Dwarf','Orc','Half-Orc','HalfOrc','Goblin']){
  const calls=[],cook=person('Ad',ancestry),copy=structuredClone(cook);
  const result=createCampCooking([cook],{now:100,random:()=>0,check:(modifier,options)=>{calls.push([modifier,{...options}]);return {roll:calls.length===1?10:18,total:calls.length===1?12:20};}});
  const mode={doubleRoll:ancestry==='Halfling',disadvantage:['Dwarf','Orc','Half-Orc','HalfOrc','Goblin'].includes(ancestry)};
  assert.deepEqual(calls,[[2,mode],[2,mode]]);assert.notEqual(result.mealCheck.total,result.resultCheck.total);assert.deepEqual(cook,copy);
 }
});
test('Halflings use their own meal types and changing appearance does not change inherited cooking mode',()=>{
 const half=person('Ad','Halfling'),cook=createCampCooking([half],{random:()=>.15,check:()=>({total:8})});
 assert.equal(cook.mealType,'second-breakfast');
 assert.equal(createCampCooking([person('Telarna')],{random:()=>.15,check:()=>({total:8})}).mealType,'breakfast');
 assert.deepEqual(cookingRollMode({...half,ancestry:'Goblin',transformationEffects:[{spell:'alter self',rounds:3,originalAncestry:'Halfling'}]}),{doubleRoll:true,disadvantage:false});
});
test('15-17 splits equally between one rich dish and 2-4 distinct rustic dishes',()=>{
 for(const [draw,count] of [[0,2],[.5,3],[.999,4]]){
  const draws=[0,draw];const dishes=cookingMeal(15,()=>draws.length?draws.shift():0);
  assert.equal(dishes.length,count);assert.equal(new Set(dishes).size,count);assert.ok(dishes.every(dish=>data.rustic.includes(dish)));
 }
 const dishes=cookingMeal(17,()=>.5);assert.equal(dishes.length,1);assert.ok(data.rich.includes(dishes[0]));
});
test('18+ produces 2-4 distinct rich dishes, even with repeated random draws',()=>{
 for(const [draw,count] of [[0,2],[.5,3],[.999,4]]){
  const dishes=cookingMeal(18,()=>draw);assert.equal(dishes.length,count);assert.equal(new Set(dishes).size,count);assert.ok(dishes.every(dish=>data.rich.includes(dish)));
 }
});
test('the independent result check selects the requested outcome sentence',()=>{
 for(const [total,text] of [[5,data.failures[0]],[6,'It was filling and good.'],[12,'It was filling and good.'],[13,'It was delicious.'],[17,'It was delicious.'],[18,'The taste was exquisite!']]){
  let calls=0;const result=createCampCooking([person('Telarna')],{random:()=>0,check:()=>({total:++calls===1?6:total})});assert.equal(result.result,text);
 }
});
test('cooking begins only after every player accepts, consuming the same rations and torches as before',()=>{
 const s=scene();beginPartyRest(s,{memberId:'host',requiredMemberIds:['host','guest'],safe:true,now:100});
 assert.equal(s.rest.cooking,undefined);assert.equal(s.characters[0].gear[0].quantity,3);
 acceptPartyRest(s,'guest',100);assert.ok(s.rest.cooking);assert.ok(s.rest.participantIds.includes(s.rest.cooking.cookId));assert.equal(s.rest.cooking.startedAt,100);
 assert.equal(s.characters[0].gear.find(item=>item.name==='Rations').quantity,2);assert.equal(s.characters[1].gear.find(item=>item.name==='Rations').quantity,2);
 assert.equal(s.characters.flatMap(c=>c.gear).filter(item=>item.name==='Torch').reduce((n,i)=>n+i.quantity,0),5);
});
test('save/load and interrupted-rest resumption preserve the cook, rolls, dishes and ration payments',()=>{
 let s=scene();beginPartyRest(s,{safe:true,now:100});const original=structuredClone(s.rest.cooking);
 advancePartyRest(s,{now:1100});cancelPartyRest(s);s=hydrateDungeonState(serializeDungeonState(s));
 const supplies=s.characters.map(c=>c.gear.map(i=>[i.name,i.quantity]));
 const random=Math.random;Math.random=()=>{throw Error('A resumed meal was rerolled');};
 try{beginPartyRest(s,{safe:true,now:10000});}finally{Math.random=random;}
 assert.deepEqual(s.rest.cooking,original);assert.deepEqual(s.characters.map(c=>c.gear.map(i=>[i.name,i.quantity])),supplies);
 advancePartyRest(s,{now:18000});assert.equal(s.rest.phase,'completed');assert.deepEqual(s.rest.cooking,original);assert.ok(s.characters.every(c=>c.hp===c.maxHitPoints));
 beginPartyRest(s,{safe:true,now:20000});assert.equal(s.rest.cooking.startedAt,20000);
});
test('messages are appended at zero, one and two seconds, preserving the cook name and every dish',()=>{
 const cooking={cookName:'Anne-Marie',startedAt:100,dishes:['spinach lasagna','apricot tarts','vanilla cake'],mealType:'dinner',result:'It was delicious.'};
 assert.deepEqual(campCookingMessages(cooking,100),["It's Anne-Marie's turn to cook."]);
 assert.equal(campCookingMessages(cooking,1099).length,1);
 assert.deepEqual(campCookingMessages(cooking,1100),["It's Anne-Marie's turn to cook.",'They make spinach lasagna, apricot tarts, and vanilla cake for dinner.']);
 assert.equal(campCookingMessages(cooking,2099).length,2);assert.equal(campCookingMessages(cooking,2100).at(-1),'It was delicious.');
});
test('text reveals use only two cancellable deadlines and cannot parse a character name as HTML',()=>{
 const dom=new JSDOM('<div id="camp"></div>'),host=dom.window.document.getElementById('camp');let now=100,id=0;const timers=new Map();
 dom.window.setTimeout=(callback,delay)=>{timers.set(++id,{callback,deadline:now+delay});return id;};dom.window.clearTimeout=id=>timers.delete(id);
 const rest={phase:'sleeping',cooking:{cookName:'Ad <img src=x>',startedAt:-10000,dishes:['bees'],mealType:'tea',result:'Everything was burnt.'}};
 const options={clock:()=>now};renderCampCooking(host,rest,options);assert.equal(host.children.length,1);assert.equal(host.querySelector('img'),null);assert.equal(timers.size,1);
 renderCampCooking(host,structuredClone(rest),options);assert.equal(timers.size,1);const firstLine=host.firstChild;
 for(const deadline of [1100,2100]){now=deadline;const [key,timer]=[...timers][0];timers.delete(key);assert.equal(timer.deadline,deadline);timer.callback();}
 assert.equal(host.firstChild,firstLine,'new narrative lines append without replacing earlier text');assert.equal(host.children.length,3);assert.equal(timers.size,0);assert.equal(host.lastChild.textContent,'Everything was burnt.');
 renderCampCooking(host,{phase:'voting'},options);assert.equal(host.hidden,true);assert.equal(host.children.length,0);dom.window.close();
});
