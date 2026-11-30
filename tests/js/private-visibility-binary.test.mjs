import test from 'node:test';
import assert from 'node:assert/strict';
import {packVisibilityCoordinates,unpackVisibilityCoordinates,FLOAT64_VISIBILITY_ENCODING} from '../../S3_content/src/private-visibility-binary.js';
import {packPrivateVisibility,unpackPrivateVisibility} from '../../S3_content/src/private-visibility.js';
const LIMIT=5*1024*1024;
function fixture(){const ring=[[1,1],[1.9999999999999998,1.2345678901234567],[2,2],[1,1]];return {floorLevel:1,explorationMemory:{version:1,routes:{'':{complete:{'2,2':true},partial:{'1,1':[[ring,[[1.1,1.1],[1.2,1.1],[1.1,1.2],[1.1,1.1]]]]},rooms:{},halls:{}},'@legacy':{complete:{'3,3':true},partial:{},rooms:{},halls:{}}}},closedDoorExploredSides:{door:['left']}};}

test('Float64 numeric container preserves exact values, all ring/route structure and flags',()=>{
 const value=fixture(),before=JSON.stringify(value),encoded=packVisibilityCoordinates(value,LIMIT);
 assert.deepEqual(unpackVisibilityCoordinates(encoded,LIMIT),value);assert.equal(JSON.stringify(value),before);
});

test('binary decoder rejects corrupt headers, impossible lengths, count mismatches and nonfinite coordinates',()=>{
 for(const mutate of [b=>b[0]=0,b=>new DataView(b.buffer).setUint32(8,b.length+1,true),b=>{const offset=12+new DataView(b.buffer).getUint32(8,true),count=(b.length-offset)/8,n=new DataView(new ArrayBuffer(8));n.setFloat64(0,NaN,true);for(let p=0;p<8;p++)b[offset+p*count]=n.getUint8(p);}]){
  const b=packVisibilityCoordinates(fixture(),LIMIT);mutate(b);assert.throws(()=>unpackVisibilityCoordinates(b,LIMIT));
 }
 const b=packVisibilityCoordinates(fixture(),LIMIT);assert.throws(()=>unpackVisibilityCoordinates(new Uint8Array([...b,0]),LIMIT));
});

test('high-entropy coordinates use the negotiated fallback within the same 1 MiB wire limit',async()=>{
 let state=1984n;const mask=(1n<<64n)-1n;const random=()=>{state^=state<<13n;state^=state>>7n;state^=state<<17n;state&=mask;return Number(state>>11n)/2**53;};
 const value=fixture(),ring=Array.from({length:45000},()=>[1+random(),1+random()]);ring.push([...ring[0]]);value.explorationMemory.routes[''].partial['1,1']=[[ring]];
 await assert.rejects(()=>packPrivateVisibility(value));
 const packed=await packPrivateVisibility(value,{allowFloat64:true});assert.equal(packed.encoding,FLOAT64_VISIBILITY_ENCODING);
 assert.ok(new TextEncoder().encode(JSON.stringify(packed)).length<=1024*1024);assert.deepEqual(await unpackPrivateVisibility(packed),value);
 // The large-result cache must never return a new format to a legacy-only caller.
 await assert.rejects(()=>packPrivateVisibility(value));
});


test('expanded node budget is enforced before allocating reconstructed coordinates',()=>{
 const value=fixture(),ring=Array.from({length:45000},()=>[1.1,1.1]);
 value.explorationMemory.routes[''].partial['1,1']=[[ring,ring,ring,ring]];
 assert.throws(()=>unpackVisibilityCoordinates(packVisibilityCoordinates(value,LIMIT),LIMIT));
});
