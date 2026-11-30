import test from 'node:test';
import assert from 'node:assert/strict';

async function images(run) {
  const originalImage=globalThis.Image,originalFetch=globalThis.fetch,requested=[];
  let required;
  globalThis.Image=class {
    set src(value) {
      this.url=value;if(!value)return;requested.push(value);
      if(value.includes('room_grid_background-small'))required=this;
      else queueMicrotask(()=>this.onload?.());
    }
  };
  globalThis.fetch=async()=>({ok:true,json:async()=>[]});
  try {await run({requested,required:()=>required});}
  finally {globalThis.Image=originalImage;globalThis.fetch=originalFetch;}
}

test('required floor completes before any optional artwork enters the download queue',()=>images(async({requested,required})=>{
  const {preloadRendererAssets}=await import('../../S3_content/src/render.js?required-first');
  let ready=0;
  const pending=preloadRendererAssets({onRequiredReady:()=>{ready++;assert.equal(requested.length,1);}});
  assert.equal(requested.length,1);assert.match(requested[0],/room_grid_background-small/);
  required().onload();await pending;
  assert.equal(ready,1);assert.ok(requested.length>100);
  assert.equal(requested.filter(s=>s.includes('room_grid_background-small')).length,1);
}));

test('failed required artwork leaves optional work unstarted and retries successfully',()=>images(async({requested,required})=>{
  const {preloadRendererAssets}=await import('../../S3_content/src/render.js?required-retry');
  const first=preloadRendererAssets();required().onerror();
  await assert.rejects(first,/Unable to load renderer asset/);assert.equal(requested.length,1);
  let ready=false;const retry=preloadRendererAssets({onRequiredReady:()=>{ready=true;}});
  required().onload();await retry;
  assert.equal(ready,true);assert.ok(requested.length>100);
}));


test('optional artwork waits for world readiness after the required floor is ready',()=>images(async({requested,required})=>{
  const {preloadRendererAssets}=await import('../../S3_content/src/render.js?world-ready');
  let release;const optionalReady=new Promise(resolve=>{release=resolve;});
  let floorReady=false;
  const pending=preloadRendererAssets({optionalReady,onRequiredReady:()=>{floorReady=true;}});
  required().onload();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(floorReady,true);assert.equal(requested.length,1);
  release();await pending;assert.ok(requested.length>100);
}));
