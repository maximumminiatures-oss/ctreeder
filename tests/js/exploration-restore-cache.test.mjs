import test from 'node:test';
import assert from 'node:assert/strict';
import clipping from '../../S3_content/src/vendor/polygon-clipping.js';
import {createEmptyDungeonState} from '../../S3_content/src/state-schema.js';
import {recomputeVisibility} from '../../S3_content/src/visibility.js';
import {serializeDungeonState,hydrateDungeonState} from '../../S3_content/src/persistence.js';
import {reuseExplorationComputationCache,serializeExplorationMemory} from '../../S3_content/src/exploration-memory.js';

function scene(){
  const state=createEmptyDungeonState(19);state.map={width:12,height:12};
  state.tiles=Array.from({length:144},(_,i)=>({x:i%12,y:Math.floor(i/12),type:'floor',roomId:'room',meta:{}}));
  state.rooms=[{id:'room',x:0,y:0,width:12,height:12}];state.underpasses=[];
  Object.assign(state.player,{x:2,y:2,roomId:'room',torchLit:true,lightRadius:2});
  recomputeVisibility(state);return state;
}
const memory=s=>serializeExplorationMemory(s.visibility.explorationMemory,s);

test('identical same-page restore reuses bounded observation work while recomputing current visibility',()=>{
  const previous=scene(),restored=hydrateDungeonState(serializeDungeonState(previous)),expected=memory(previous);
  assert.equal(reuseExplorationComputationCache(previous,restored),true);
  let unions=0;const original=clipping.union;clipping.union=(...args)=>{unions++;return original(...args);};
  try{recomputeVisibility(restored);}finally{clipping.union=original;}
  assert.equal(unions,0,'already-remembered observations do not re-enter the clipper');
  assert.deepEqual(memory(restored),expected);
  assert.deepEqual([...restored.visibility.visibleNow].sort(),[...previous.visibility.visibleNow].sort());
  const formerlyVisible=[...restored.visibility.visibleNow].sort();restored.player.x=8;restored.player.y=8;
  recomputeVisibility(restored);
  assert.notDeepEqual([...restored.visibility.visibleNow].sort(),formerlyVisible,'changed sight is recalculated');
  assert.ok(restored.visibility.exploredEver.has('8,8'),'new view still records exploration');
});

test('different memory, wall geometry, routes, floors and lighting versions cannot inherit observation keys',()=>{
  const previous=scene();
  const changes=[
    s=>{s.visibility.explorationMemory.routes[''].complete={};s.visibility.explorationMemory.routes[''].partial={};},
    s=>{s.tiles[0].meta.neverExplore=true;},s=>{s.underpasses=[{id:'new-route'}];},
    s=>{s.entities.push({id:'door',subtype:'door',x:2,y:2,doorState:'closed'});},
    s=>{s.rooms[0].width--;},
    s=>{s.level++;},s=>{s.seed++;},s=>{s.visibility.lightGeometryVersion--;}
  ];
  for(const change of changes){const restored=hydrateDungeonState(serializeDungeonState(previous));change(restored);assert.equal(reuseExplorationComputationCache(previous,restored),false);}
  assert.equal(reuseExplorationComputationCache(null,previous),false);
});


test('server-sorted JSON keys and absent empty route lists do not invalidate identical observations',()=>{
  const previous=scene();delete previous.underpasses;
  const sort=value=>Array.isArray(value)?value.map(sort):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,sort(value[key])])):value;
  const restored=hydrateDungeonState(sort(serializeDungeonState(previous)));
  assert.equal(reuseExplorationComputationCache(previous,restored),true);
  const expected=memory(restored);recomputeVisibility(restored);assert.deepEqual(memory(restored),expected);
});
