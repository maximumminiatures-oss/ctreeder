import {makeUnderpass} from '../../S3_content/src/underpasses.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import clipping from '../../S3_content/src/vendor/polygon-clipping.js';
import {createEmptyDungeonState} from '../../S3_content/src/state-schema.js';
import {recomputeVisibility} from '../../S3_content/src/visibility.js';
import {serializeDungeonState,hydrateDungeonState} from '../../S3_content/src/persistence.js';
const memory=s=>serializeDungeonState(s).visibility.explorationMemory;
function scene(){
 const s=createEmptyDungeonState(19);s.map={width:12,height:12};s.tiles=Array.from({length:144},(_,i)=>({x:i%12,y:Math.floor(i/12),type:'floor',roomId:'room',meta:{}}));s.rooms=[{id:'room',x:0,y:0,width:12,height:12}];
 Object.assign(s.player,{x:2,y:2,roomId:'room',torchLit:true,lightRadius:2});recomputeVisibility(s);return s;
}
test('100 genuinely cold JSON restores preserve exact memory and avoid repeated unions',()=>{
 let state=scene(),expected=memory(state);assert.ok(expected.replay);
 const original=clipping.union;let unions=0;clipping.union=(...args)=>{unions++;return original(...args);};
 try{for(let i=0;i<100;i++){state=hydrateDungeonState(JSON.parse(JSON.stringify(serializeDungeonState(state))));recomputeVisibility(state);assert.deepEqual(memory(state),expected);}}finally{clipping.union=original;}
 assert.equal(unions,0);
 const before=state.visibility.exploredEver.size;state.player.x=8;state.player.y=8;recomputeVisibility(state);assert.ok(state.visibility.exploredEver.size>before);
});
test('a changed saved wall, route, door, suppression scope or floor cannot suppress a new observation',()=>{
 const base=serializeDungeonState(scene());
 for(const change of [s=>{s.tiles[26].meta.neverExplore=true;},s=>{s.seed++;},s=>{s.entities.push({id:'door',subtype:'door',x:3,y:2,doorState:'closed'});},s=>{s.underpasses=[makeUnderpass('new',Array.from({length:5},(_,i)=>({x:i+2,y:7})),{x:4,y:7},[{x:1,y:7},{x:7,y:7}])];}]){
  const raw=structuredClone(base);change(raw);const s=hydrateDungeonState(raw);
  assert.equal(memory(s).replay,undefined);
 }
});
