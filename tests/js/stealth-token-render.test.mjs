import test, {before} from 'node:test';
import assert from 'node:assert/strict';
import {renderDungeon,drawMirrorImages,preloadRendererAssets} from '../../S3_content/src/render.js';
import {createEmptyDungeonState} from '../../S3_content/src/state-schema.js';

before(async()=>{
  const originalImage=globalThis.Image,originalFetch=globalThis.fetch;
  globalThis.Image=class {width=54;height=54;set src(path){this.path=path;queueMicrotask(()=>this.onload?.());}get src(){return this.path;}};
  globalThis.fetch=async()=>({ok:true,json:async()=>[]});
  try{await preloadRendererAssets();}finally{globalThis.Image=originalImage;globalThis.fetch=originalFetch;}
});
function scene(){
  const state=createEmptyDungeonState(17);state.map={width:8,height:8};
  state.tiles=Array.from({length:64},(_,i)=>({x:i%8,y:Math.floor(i/8),type:'floor',meta:{}}));
  state.player.torchLit=false;
  state.characters=[{id:'hero',name:'Hero',hp:20,x:2,y:2,colorValue:'#22aacc',gear:[],conditions:{}}];
  state.activeCharacterId='hero';return state;
}
function context(){
  const calls=[],stack=[];
  const target={canvas:{width:432,height:432},globalAlpha:1,globalCompositeOperation:'source-over',fillStyle:'',strokeStyle:'',lineWidth:1,
    save(){stack.push({globalAlpha:this.globalAlpha,globalCompositeOperation:this.globalCompositeOperation,fillStyle:this.fillStyle,strokeStyle:this.strokeStyle,lineWidth:this.lineWidth});},
    restore(){Object.assign(this,stack.pop());},
    drawImage(image,...args){calls.push({method:'image',image:image.src,alpha:this.globalAlpha,args});},
    fill(){calls.push({method:'fill',color:this.fillStyle,alpha:this.globalAlpha});},
    stroke(){calls.push({method:'stroke',color:this.strokeStyle,width:this.lineWidth,alpha:this.globalAlpha});}};
  const ctx=new Proxy(target,{get:(object,key)=>key in object?object[key]:()=>{}});
  return {ctx,calls,stack};
}
const markers=calls=>calls.filter(call=>call.method==='image'&&call.image==='./assets/stealth.png');
const coloredFills=(calls,color)=>calls.filter(call=>call.method==='fill'&&call.color===color);
const rings=(calls,color)=>calls.filter(call=>call.method==='stroke'&&call.color===color);

for(const hidden of [{stealthed:true},{stealthState:{attempted:true,revealed:false}},{illusionStealthIds:['illusory-floor']}]){
  test(`ordinary stealth draws its supplied artwork rather than an invisibility ring: ${Object.keys(hidden)[0]}`,()=>{
    const state=scene(),hero=state.characters[0];Object.assign(hero,hidden);
    const before=structuredClone(hero),{ctx,calls,stack}=context();
    renderDungeon(state,{fogCtx:ctx},{motionOnly:true});
    assert.equal(coloredFills(calls,hero.colorValue).length,1);
    assert.equal(markers(calls).length,1);assert.equal(markers(calls)[0].alpha,.9);
    assert.equal(rings(calls,hero.colorValue).length,0);
    assert.ok(rings(calls,'#ffffff').length,'active selection outline remains');
    assert.deepEqual(hero,before);assert.equal(stack.length,0);assert.equal(ctx.globalAlpha,1);
  });
}
for(const hidden of [{invisible:true},{invisibility:{rounds:3,source:'halfling'}},{stealthed:true,invisibility:{rounds:10,source:'spell',breakOnOffense:true}},{name:'Invisible Stalker'}]){
  test(`actual invisibility keeps its colored ring, including when also stealthed: ${JSON.stringify(hidden)}`,()=>{
    const state=scene(),hero=state.characters[0];Object.assign(hero,hidden);
    const {ctx,calls}=context();renderDungeon(state,{fogCtx:ctx},{motionOnly:true});
    assert.equal(coloredFills(calls,hero.colorValue).length,0);
    assert.equal(rings(calls,hero.colorValue).length,1);assert.equal(markers(calls).length,0);
  });
}
test('mirror images preserve the caster stealth/invisibility visual distinction and their own opacity',()=>{
  for(const invisible of [false,true]){
    const state=scene(),hero=state.characters[0];hero.stealthed=true;
    if(invisible)hero.invisibility={rounds:3,source:'halfling'};
    hero.transformationEffects=[{spell:'mirror image',rounds:5,offsets:[{dx:.3,dy:0},{dx:0,dy:-.3}]}];
    const {ctx,calls,stack}=context();drawMirrorImages(state,ctx,hero);
    assert.equal(coloredFills(calls,hero.colorValue).length,invisible?0:2);
    assert.equal(rings(calls,hero.colorValue).length,invisible?2:0);
    assert.equal(markers(calls).length,invisible?0:2);
    if(!invisible)assert.ok(markers(calls).every(call=>call.alpha===.45));
    assert.equal(stack.length,0);assert.equal(ctx.globalAlpha,1);
  }
});
test('a known stealthed enemy uses stealth artwork; unknown hidden enemies remain absent',()=>{
  for(const invisible of [false,true]){
    const state=scene(),foe={id:'foe',type:'monster',name:'Goblin',hp:10,x:4,y:4,hostile:true,stealthState:{attempted:true,revealed:false},darkGuess:{x:4,y:4,routeId:''}};
    if(invisible)foe.invisible=true;state.entities=[foe];
    const {ctx,calls}=context(),fog=context();renderDungeon(state,{objectsCtx:ctx,fogCtx:fog.ctx},{motionOnly:true});
    assert.equal(coloredFills(calls,'#be2d2d').length,invisible?0:1);
    assert.equal(rings(calls,'#be2d2d').length,invisible?1:0);
    assert.equal(markers(calls).length,invisible?0:1);
    delete foe.darkGuess;calls.length=0;
    renderDungeon(state,{objectsCtx:ctx,fogCtx:fog.ctx},{motionOnly:true});
    assert.equal(markers(calls).length,0);assert.equal(coloredFills(calls,'#be2d2d').length,0);assert.equal(rings(calls,'#be2d2d').length,0);
  }
});
