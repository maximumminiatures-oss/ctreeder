import test from 'node:test';
import assert from 'node:assert/strict';
import {compactAttackText,combatMessagePosition} from '../../S3_content/src/combat-feedback.js';
const entry={rollCard:{type:'Attack',actorName:'Telarna',results:[{value:5},{value:18,bold:true}],targetName:'the vulture',targetAC:10,outcome:'Hit',damage:{value:7}}};
test('combat feedback uses chosen total and actual damage, without exposing the discarded die',()=>{
 assert.equal(compactAttackText(entry),'Telarna attacks: 18 vs. vulture AC 10, hits: 7 damage.');
 assert.equal(compactAttackText({rollCard:{...entry.rollCard,outcome:'Miss'}}),'Telarna attacks: 18 vs. vulture AC 10, misses.');
 assert.equal(compactAttackText({rollCard:{...entry.rollCard,type:'Spellcasting',damage:{value:0}}}),'Telarna attacks: 18 vs. vulture AC 10, hits: 0 damage.');
 assert.equal(compactAttackText({rollCard:{...entry.rollCard,type:'Saving Throw'}}),'');
});
test('messages move above a mini sheet in the bottom fifth, with map bounds preserved',()=>{
 const panel={top:10,left:10,height:500,width:800};
 assert.deepEqual(combatMessagePosition(panel,{top:100,bottom:200,left:50},40),{left:40,top:198});
 assert.deepEqual(combatMessagePosition(panel,{top:410,bottom:480,left:50},40),{left:40,top:352});
});
