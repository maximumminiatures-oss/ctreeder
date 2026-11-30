import { renderSpellDetailView } from '../../S3_content/src/spell-detail-view.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
const root=new URL('../../',import.meta.url);
const spells=[1,2,3,4,5].flatMap(t=>JSON.parse(fs.readFileSync(new URL(`S3_content/spells/tier-${t}.json`,root),'utf8')));
const source=JSON.parse(fs.readFileSync(new URL('S3_content/spells/rulebook-source.json',root),'utf8'));
function signature(s){const b=s.rulebook;return createHash('sha256').update(JSON.stringify([b.name,b.tier,b.classes,b.duration,b.range,b.page,s.description,s.paragraphs])).digest('hex');}

test('all 85 full printed entries retain their independently PDF-verified fingerprints and paragraph layout',()=>{
 assert.equal(spells.length,85);assert.equal(Object.keys(source.entries).length,85);
 for(const spell of spells){
  assert.equal(signature(spell),source.entries[spell.slug].sha256,spell.name);
  assert.equal(spell.description,spell.paragraphs.join('\n\n'),spell.name);
  assert.equal(spell.rulebook.tier,spell.tier);assert.deepEqual([...spell.rulebook.classes].sort(),[...spell.classes].sort());
  assert.ok(spell.rulebook.page>=54&&spell.rulebook.page<=73);
 }
});
test('printed duration and name corrections do not overwrite operational duration, identity or eligibility',()=>{
 const alarm=spells.find(s=>s.slug==='alarm');assert.equal(alarm.duration,'One unfinished rest');assert.equal(alarm.rulebook.duration,'1 day');
 const disk=spells.find(s=>s.slug==='floating-disk');assert.equal(disk.name,'Floating Disc');assert.equal(disk.duration,'1 hour');assert.equal(disk.rulebook.name,'Floating Disk');assert.equal(disk.rulebook.duration,'10 rounds');
 const summon=spells.find(s=>s.slug==='extraplanar');assert.equal(summon.name,'Extraplanar');assert.equal(summon.rulebook.name,'Summon Extraplanar');
 for(const name of ['Fabricate','Sending'])assert.equal(spells.find(s=>s.name===name).implementationStatus,'unfinished');
});
test('the actual popup renders every printed entry without mutating any spell record',()=>{
 const dom=new JSDOM('<body></body>'),document=dom.window.document;
 const ui=Object.fromEntries(['spellDetailModal','spellDetailTitle','spellDetailMeta','spellDetailDuration','spellDetailRange','spellDetailBody'].map(k=>[k,document.createElement('div')]));
 const unused=Object.fromEntries(['canControlCharacter', 'isCombatActive', 'restInProgress', 'performPenance', 'canReceiveHealing', 'canTouchCharacter', 'getSpellCastingDc', 'isCharacterAbleToAct', 'isMagicSuppressed', 'performMagicGearAction', 'performSpellCast', 'appendDamageAwareText', 'characterHasSpellCastingAdvantage', 'wizardCastingMode'].map(name=>[name,()=>null]));
 const context=vm.createContext({...unused,renderSpellDetailView,document,ui,SERVER_RUNTIME:false,state:{},getCurrentCharacter:()=>null,getActiveCharacter:()=>null,getSpellKey:s=>s.name.toLowerCase(),isCharacterSpellFailed:()=>false,spellLockRemaining:()=>0});
 const main=fs.readFileSync(new URL('S3_content/src/main.js',root),'utf8');vm.runInContext(main.slice(main.indexOf('function renderSpellDetail('),main.indexOf('function createSpellButton(')),context);
 try{for(const spell of spells){
  const before=JSON.stringify(spell);context.renderSpellDetail(spell,null,{readOnly:true});
  assert.equal(ui.spellDetailTitle.textContent,spell.rulebook.name.toUpperCase());assert.equal(ui.spellDetailDuration.textContent,spell.rulebook.duration);assert.equal(ui.spellDetailRange.textContent,spell.rulebook.range);
  assert.deepEqual([...ui.spellDetailBody.querySelectorAll('.spell-reference-paragraph')].map(p=>p.textContent),spell.paragraphs);assert.equal(JSON.stringify(spell),before);
 }}finally{dom.window.close();}
});
