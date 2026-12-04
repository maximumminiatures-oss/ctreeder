import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {secretDoorSpriteKeys,isClosedSecretDoor,doorBoundaryCenter} from '../../S3_content/src/door-geometry.js';
const source=readFileSync(new URL('../../S3_content/src/render.js',import.meta.url),'utf8');
const body=source.slice(source.indexOf('function getSecretDoorRotationAngle('),source.indexOf('function isSecretDoorFoundMarkVisible('));
test('all three filename pairs remain the same variant through opening, closing and saved filename forms',()=>{
 for(const n of [1,2,3])for(const id of [`door-secret-${n}`,`door-secret-${n}-open`,`assets/DOOR-SECRET-${n}-OPEN.png`]){
  assert.deepEqual(secretDoorSpriteKeys({doorSpriteId:id}),{closed:`door-secret-${n}`,open:`door-secret-${n}-open`});
 }
 assert.deepEqual(secretDoorSpriteKeys({doorSpriteId:'door4'}),{closed:'door-secret-1',open:'door-secret-1-open'});
});
test('closed disguises draw matching native art in every orientation without revealing the secret',()=>{
 const images=Object.fromEntries([1,2,3].flatMap(n=>[`door-secret-${n}`,`door-secret-${n}-open`]).map(name=>[name,{name,width:54,height:108}]));
 const context=vm.createContext({secretDoorSpriteKeys,isClosedSecretDoor,getDoorBoundaryCenter:doorBoundaryCenter,rendererAssets:{doors:images},DOOR_STATES:{OPEN:'open'}});vm.runInContext(body,context);
 for(const n of [1,2,3])for(const side of ['north','south','east','west']){
  const door={id:'door',subtype:'door',secret:true,secretFound:false,revealed:false,visible:false,doorState:'closed',doorSpriteId:`door-secret-${n}`,x:3,y:3,wallSide:side};
  const before=structuredClone(door),calls=[];const ctx={save(){},restore(){},translate(){},rotate(angle){calls.push(['angle',angle]);},drawImage(image,...args){calls.push([image.name,...args]);}};
  context.drawClosedSecretDoorDisguises({entities:[door]},ctx);assert.deepEqual(door,before);assert.equal(calls[1][0],`door-secret-${n}`);assert.deepEqual(calls[1].slice(1),[-27,-54,54,108]);
  door.doorState='open';assert.equal(context.getSecretDoorSpriteKey(door),`door-secret-${n}-open`);calls.length=0;context.drawClosedSecretDoorDisguises({entities:[door]},ctx);assert.equal(calls.length,0);
 }
});
test('missing open art never substitutes a different variant or its closed state',()=>{
 const context=vm.createContext({secretDoorSpriteKeys,rendererAssets:{doors:{}},DOOR_STATES:{OPEN:'open'}});vm.runInContext(body,context);
 assert.equal(context.getSecretDoorSpriteKey({doorSpriteId:'door-secret-3',doorState:'open'}),'door-secret-3-open');
 assert.match(source,/drawHandDrawnTopology\(state, topologyCtx\);\s*drawClosedSecretDoorDisguises\(state,topologyCtx\)/);
});
