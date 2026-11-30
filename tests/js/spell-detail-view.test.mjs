import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { renderSpellDetailView } from '../../S3_content/src/spell-detail-view.js';

const root = new URL('../../', import.meta.url);
const before = fs.readFileSync(new URL('tests/fixtures/spell-detail-before-extraction.js', root), 'utf8');
const main = fs.readFileSync(new URL('S3_content/src/main.js', root), 'utf8');
const after = main.slice(main.indexOf('function renderSpellDetail('), main.indexOf('function createSpellButton('));
const spells = [1,2,3,4,5].flatMap(t => JSON.parse(fs.readFileSync(new URL(`S3_content/spells/tier-${t}.json`, root))));

function fixture(source, flags = {}) {
  const dom = new JSDOM(), document = dom.window.document, actions = [];
  const ui = Object.fromEntries(['spellDetailModal','spellDetailTitle','spellDetailMeta','spellDetailDuration','spellDetailRange','spellDetailBody'].map(k => [k, document.createElement('div')]));
  const caster = { id:'caster', name:'Caster', hp:5, maxHitPoints:10, gear: flags.wand ? [{magic:{kind:'wand',disabledUntilRest:!!flags.wandDisabled}}] : [{}],
    ...(flags.pending ? {pendingSpell:{}} : {}), ...(flags.fall ? {pendingFall:{}} : {}), spellPenance:flags.penance ? {'cure wounds':{paid:!!flags.paid}} : {} };
  const ally = {id:'ally',name:'Ally',hp:2,maxHitPoints:12};
  const context = vm.createContext({ document, ui, renderSpellDetailView, SERVER_RUNTIME:!!flags.server, state:{characters:[caster,ally],combat:{actionUsed:!!flags.actionUsed}},
    getCurrentCharacter: c=>c, getActiveCharacter:()=>caster, getSpellKey:s=>String(typeof s==='string'?s:s.name).toLowerCase(),
    isCharacterSpellFailed:()=>!!flags.failed, spellLockRemaining:()=>flags.lock?3600001:0,
    canControlCharacter:()=>!flags.foreign, isCombatActive:()=>!!flags.combat, restInProgress:()=>!!flags.rest,
    performPenance:(c,key)=>actions.push(['penance',c.id,key]), canReceiveHealing:()=>!flags.noHealing,
    canTouchCharacter:()=>true, getSpellCastingDc:()=>11, isCharacterAbleToAct:()=>!flags.unable,
    isMagicSuppressed:()=>!!flags.suppressed, performMagicGearAction:(kind,c,index,target)=>actions.push([kind,c.id,index,target]),
    performSpellCast:(c,s,target)=>actions.push(['cast',c.id,s.name,target]),
    appendDamageAwareText:(p,text,options)=>{p.textContent=text;actions.push(['damage-reference',options]);},
    characterHasSpellCastingAdvantage:()=>!!flags.advantage, wizardCastingMode:()=>({doubleRoll:!flags.cancelAdvantage}) });
  vm.runInContext(source, context);
  return {dom,ui,context,caster,actions};
}

function compare(spell, flags = {}, options = {}) {
  const old = fixture(before, flags), current = fixture(after, flags);
  try {
    for (const f of [old,current]) {
      f.context.renderSpellDetail(spell,f.caster,options);
      const picker=f.ui.spellDetailBody.querySelector('select');if(picker?.options.length>1)picker.value='ally';
      f.context.renderSpellDetail(spell,f.caster,options);
      for(const button of f.ui.spellDetailBody.querySelectorAll('button'))button.click();
    }
    assert.deepEqual(Object.fromEntries(Object.entries(current.ui).map(([k,v])=>[k,v.outerHTML])),Object.fromEntries(Object.entries(old.ui).map(([k,v])=>[k,v.outerHTML])),spell.name);
    assert.equal(JSON.stringify(current.actions),JSON.stringify(old.actions),spell.name+' callbacks');
    assert.deepEqual(current.caster,old.caster,spell.name+' caster');
  } finally { old.dom.window.close();current.dom.window.close(); }
}

test('extracted view matches pre-extraction DOM for all 85 full printed entries',()=>{
  for(const spell of spells)compare(spell,{}, {readOnly:true,returnToSpellList:true});
});

test('extracted view preserves targets, scroll/wand commands, disabled actions, penance and advantage notes',()=>{
  const cure=spells.find(s=>s.slug==='cure-wounds');
  for(const flags of [{},{foreign:true},{pending:true},{noHealing:true},{unable:true},{combat:true,actionUsed:true},{failed:true,penance:true},{failed:true,penance:true,paid:true},{rest:true,failed:true,penance:true},{lock:true},{advantage:true},{advantage:true,cancelAdvantage:true}])compare(cure,flags);
  for(const flags of [{},{wand:true},{wand:true,wandDisabled:true},{wand:true,suppressed:true}])compare(cure,flags,{scrollIndex:0});
  for(const fall of [false,true])compare(spells.find(s=>s.slug==='feather-fall'),{fall});
  compare(cure,{server:true});
});
