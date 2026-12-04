import data from './creature-taxonomy-data.js';
const normalize=value=>String(value||'').toLowerCase().replace(/\bthe\s+/g,'').replace(/['’]/g,'').match(/[a-z0-9]+/g)?.sort().join(' ')||'';
const aliases=new Map(Object.entries(data.aliases).map(([a,b])=>[normalize(a),normalize(b)]));
export const creatureNameKey=value=>aliases.get(normalize(value))||normalize(value);
export const creatureDefinition=creature=>{
 const source=creature?.companion?.source||creature;
 if(creature?.ancestry&&!creature.companion&&creature.type!=='monster')return data.creatures[creatureNameKey(creature.ancestry)]||null;
 return data.creatures[creatureNameKey(source?.waterBaseName||source?.name||source?.['Monster Name'])]||null;
};
export const GENERIC_MONSTER_ANCESTRIES=Object.freeze(data.genericAncestries);
export function primaryCreatureType(creature){
 if(creature?.conditions?.vampirism||/\bvampire\b/i.test(creature?.ancestry||''))return 'undead';
 if(creature?.conditions?.lycanthropy?.transformed||/\b(?:wererat|werewolf)\b/i.test(creature?.ancestry||''))return 'lycanthrope';
 if(creature?.companion?.kind==='animate-dead')return 'undead';
 if(creature?.ancestry&&!creature?.companion){
  if(/^(?:human|dwarf|elf|goblin|halfling|half[- ]orc)$/i.test(creature.ancestry))return 'humanoid';
  const ancestry=data.creatures[creatureNameKey(creature.ancestry)];if(ancestry)return ancestry.category;
 }
 const definition=creatureDefinition(creature);if(definition)return definition.category;
 if(creature?.type!=='monster'&&/^(?:fighter|thief|wizard|priest)$/i.test(creature?.className||'')&&!creature?.companion)return 'humanoid';
 return null;
}
export const isOutsiderType=category=>data.outsiderCategories.includes(category);
const primaryTags=new Set(['fiend','demon','devil','fey','undead','primordial','elemental','celestial','angel','aberration','animal','beast','construct','golem','dragon','giant','monstrosity','ooze','plant','shapechanger','lycanthrope','humanoid','outsider']);
export function applyCreatureTaxonomy(creature){
 const definition=creatureDefinition(creature);if(!definition)return creature;
 const category=primaryCreatureType(creature),context=(creature.tags||[]).filter(tag=>!primaryTags.has(String(tag).toLowerCase()));
 creature.tags=[category,...(isOutsiderType(category)?['outsider']:[]),...new Set(context)];
 creature.creatureCategory=category;return creature;
}
