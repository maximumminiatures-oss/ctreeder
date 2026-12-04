import {elementalDamage} from './elemental-effects.js';

const key=value=>String(value||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const rules=[
 ['aboleth','*','psychic'],['archangel','*','fire','1d12'],['ankheg','acid spray','acid'],
 ['archmage','fireblast','fire'],['azer','*','fire'],['black pudding','*','acid'],
 ['brain eater','tentacle|mind blast','psychic'],['demon balor','hellfire','fire'],['devil cubi','kiss','psychic'],
 ['devil horned','burning trident','fire','1d6'],['devil horned','fire blast','fire'],
 ['dragon desert','lightning breath','lightning'],['dragon fire','fire breath','fire'],
 ['dragon forest','poison breath','poison'],['dragon frost','ice breath','cold'],
 ['dragon sea','steam breath','fire'],['dragon swamp','smog breath','acid'],
 ['efreeti','scimitar','fire','1d10'],['efreeti','fire bolt','fire'],['elemental fire','*','fire'],
 ['gelatinous cube','*','acid'],['ghost','*','necrotic'],['gray ooze','*','acid'],
 ['hag weald','drink pain','psychic'],['hell hound','fire breath','fire'],['jellyfish','*','poison'],
 ['kobold sorcerer','scorpion sting','poison'],['lich','touch|wither','necrotic'],['mage','blast','force'],
 ['mummy','rot touch','necrotic'],['ochre jelly','*','acid'],['oni','hellfrost','cold'],
 ['otyugh','disease','necrotic'],['primordial slime','*','acid'],['void spawn','*','psychic'],
 ['rime walker','*','cold'],['phoenix','*','fire'],['purple worm','swallow','acid'],
 ['remorhaz','swallow','acid'],['salamander','heat aura','fire'],['shadow','*','necrotic'],
 ['sphinx','unmake','force'],['viperian wizard','venom','poison'],['wolf winter','frost breath','cold'],
 ['wraith','*','necrotic'],['wyvern','poison','poison'],['assassin','poisoned dagger','poison','1d4','piercing']
];
const aliases={'balor':'demon balor','cubi':'devil cubi','horned devil':'devil horned','fire elemental':'elemental fire',
 'weald hag':'hag weald','winter wolf':'wolf winter','wizard viperian':'viperian wizard','ocre jelly':'ochre jelly'};
function monsterKey(monster){
 const value=key(monster?.waterBaseName||monster?.companion?.source?.name||monster?.name);
 if(aliases[value])return aliases[value];
 const words=value.split(' ');
 for(const [name] of rules)if(name.split(' ').length===words.length&&name.split(' ').every(w=>words.includes(w)))return name;
 return value;
}
export function monsterDamageProfile(monster,attack={}){
 const name=monsterKey(monster),attackName=key(attack.name||attack.title);
 const rule=rules.find(([creature,names])=>creature===name&&(names==='*'||names.split('|').includes(attackName)));
 const explicit=attack.damageType||attack.damageTypes;
 if(explicit)return {damageType:explicit,...(attack.bonusDice?{bonusDice:attack.bonusDice,physicalType:attack.physicalType||null}:{})};
 if(rule)return {damageType:rule[2],...(rule[3]?{bonusDice:rule[3],physicalType:rule[4]||null}:{})};
 if(/\b(?:necrosis|blood drain|life drain)\b/i.test([attackName,attack.detail,attack.segment].join(' ')))return {damageType:'necrotic'};
 if(name==='otyugh'&&/\bdisease\b/i.test(attack.detail||attack.segment||''))return {damageType:'necrotic'};
 return {damageType:null};
}
// Partition dice already rolled, so a mixed hit preserves its original dice and
// critical/backstab multiplier. Defenses are applied independently to each part.
export function monsterDamageComponents(monster,attack,damage){
 const profile=monsterDamageProfile(monster,attack);
 if(!profile.bonusDice)return [{damageType:profile.damageType,amount:damage.total}];
 const [,countText,sidesText]=profile.bonusDice.match(/^(\d+)d(\d+)$/),sides=Number(sidesText),count=Number(countText);
 const baseDice=String(attack.damageExpression||damage.expression||'').match(/^(\d+)d(\d+)/);
 const baseCount=baseDice?Number(baseDice[1]):count*2;
 const terms=(damage.terms||[]).filter(t=>t.type==='die'&&t.label===`1d${sides}`&&t.sign>0);
 const fraction=Math.min(1,count/baseCount),take=Math.round(terms.length*fraction);
 if(!terms.length)throw Error('Mixed monster damage requires the original rolled dice.');
 const bonus=terms.slice(-take).reduce((n,t)=>n+t.value,0)*(damage.multiplier||1);
 return [{damageType:profile.physicalType,amount:damage.total-bonus},{damageType:profile.damageType,amount:bonus}];
}
export function resolveMonsterDamage(monster,attack,damage,target,state,{canDamage=()=>true}={}){
 const components=monsterDamageComponents(monster,attack,damage).map(component=>{
  const protection=elementalDamage(target,component.amount,{damageType:component.damageType||[]},state);
  return {...component,...protection,total:canDamage(component)?protection.total:0};
 });
 return {original:damage.total,total:components.reduce((n,c)=>n+c.total,0),components,
  resistance:components.find(c=>c.resistance)?.resistance||null,immunity:components.find(c=>c.immunity)?.immunity||null,
  water:components.some(c=>c.water)};
}
export const priestDamageType=caster=>/^(?:c|chaotic)$/i.test(caster?.alignment||'')?'necrotic':'radiant';
export function spellDamageType(spell,caster){
 const name=key(spell);
 if(['smite','wrath'].includes(name))return priestDamageType(caster);
 return {'magic missile':'force',disintegrate:'force',cloudkill:'poison','mind blast':'psychic'}[name]||null;
}
