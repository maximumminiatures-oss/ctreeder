import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeCharacterState} from '../../S3_content/src/characters.js';
import {serializeDungeonState,hydrateDungeonState} from '../../S3_content/src/persistence.js';
import {createEmptyDungeonState} from '../../S3_content/src/state-schema.js';
import {defeatMonster,collectLoot,isSpectralCorpse} from '../../S3_content/src/interactions.js';
import {isGemItem} from '../../S3_content/src/inventory-policies.js';

test('gems remain free to carry through normalization and JSON save/load; decorated weapons remain equipment',()=>{
 const s=createEmptyDungeonState(15);s.characters=[{id:'hero',name:'Hero',ancestry:'Dwarf',className:'Fighter',level:1,hp:8,maxHitPoints:8,stats:{STR:10,DEX:10,CON:10,INT:10,WIS:10,CHA:10},equipmentInitialized:true,gear:[{name:'Gem',slots:1},{name:'Sapphire',treasureKind:'gems',slots:1},{name:'Gem-studded sword',slots:1}]}];
 normalizeCharacterState(s);const c=s.characters[0];
 assert.deepEqual(c.gear.slice(0,2).map(g=>[g.slots,g.freeCarry]),[[0,true],[0,true]]);
 assert.equal(isGemItem(c.gear[2]),false);assert.equal(c.gearSlotsUsed,1);
 const restored=hydrateDungeonState(JSON.parse(JSON.stringify(serializeDungeonState(s))));normalizeCharacterState(restored);
 assert.deepEqual(restored.characters[0].gear,c.gear);assert.equal(restored.characters[0].ancestry,'Dwarf');
});

test('spectral deaths leave real carried items, but no collectible body; legacy bodies cannot be picked up',()=>{
 for(const name of ['Ghost','Will-o’-Wisp','Will-O-Wisp']){
  const s=createEmptyDungeonState(15),m={id:'spectre',type:'monster',name,hp:0,x:2,y:2,gear:[{name:'Dagger',slots:1,totalUnits:1}],carriedGear:[]};s.entities=[m];
  defeatMonster(s,m);
  assert.equal(s.entities.some(e=>e.corpseLoot),false,name);
  assert.ok(s.entities.some(e=>e.gearItem?.name==='Dagger'));
  const corpse={id:'old',name:`Dead ${name}`,subtype:'corpse-loot',corpseLoot:true,x:2,y:2};s.entities.push(corpse);
  assert.equal(isSpectralCorpse(corpse),true);
  assert.equal(collectLoot(s,'old').collected,0);assert.equal(corpse.collected,undefined);
 }
 const s=createEmptyDungeonState(15),m={id:'bandit',type:'monster',name:'Bandit',hp:0,x:2,y:2,gear:[],carriedGear:[]};s.entities=[m];defeatMonster(s,m);
 assert.ok(s.entities.some(e=>e.corpseLoot),'physical creatures still leave bodies');
});
