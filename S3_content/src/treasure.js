import {tableTreasureValue} from './treasure-valuation.js';
import {STARTING_ROOM_SHOP_ITEMS} from './shop-catalog.js';
const DEFAULT_RULES_DATA = Object.freeze({
  gear: [
    { name: "arrows", costGp: 1, quantityDie: "1d20", stackSize: 20, slots: 1, ammoType: "arrows" },
    { name: "backpack", costGp: 2, slots: 0 },
    { name: "caltrops", costGp: 0.5, slots: 1 },
    { name: "crossbow bolts", costGp: 1, quantityDie: "1d20", stackSize: 20, slots: 1, ammoType: "bolts" },
    { name: "crowbar", costGp: 0.5, slots: 1 },
    { name: "flask", costGp: 0.3, slots: 1 },
    { name: "bottle", costGp: 0.3, slots: 1 },
    { name: "flint and steel", costGp: 0.5, slots: 1 },
    { name: "gem", costGp: 14, slots: 0 },
    { name: "grappling hook", costGp: 1, slots: 1 },
    { name: "iron spikes", costGp: 1, quantityDie: "1d10", stackSize: 10, slots: 1 },
    { name: "lantern", costGp: 5, slots: 1, lightSource: "lantern", lit: false },
    { name: "mirror", costGp: 10, slots: 1 },
    { name: "oil flask", costGp: 0.5, slots: 1 },
    { name: "pole", costGp: 0.5, slots: 1 },
    { name: "rations", costGp: 0.5, stackSize: 3, slots: 1 },
    { name: "rope 60'", costGp: 1, slots: 1 },
    { name: "torch", costGp: 0.5, slots: 1, lightSource: "torch", lit: false }
  ],
  weapons: [
    { name: "bastard sword", costGp: 10, slots: 2, damage: "1d8", versatileDamage: "1d10" },
    { name: "club", costGp: 0.05, slots: 1, damage: "1d4" },
    { name: "crossbow", costGp: 8, slots: 1, damage: "1d6", ammoType: "bolts" },
    { name: "dagger", costGp: 1, slots: 1, damage: "1d4" },
    { name: "greataxe", costGp: 10, slots: 2, damage: "1d8", versatileDamage: "1d10" },
    { name: "javelin", costGp: 0.5, slots: 1, damage: "1d4" },
    { name: "longbow", costGp: 8, slots: 1, damage: "1d8", ammoType: "arrows" },
    { name: "longsword", costGp: 9, slots: 1, damage: "1d8" },
    { name: "mace", costGp: 5, slots: 1, damage: "1d6" },
    { name: "shortbow", costGp: 6, slots: 1, damage: "1d4", ammoType: "arrows" },
    { name: "shortsword", costGp: 7, slots: 1, damage: "1d6" },
    { name: "spear", costGp: 0.5, slots: 1, damage: "1d6" },
    { name: "staff", costGp: 0.5, slots: 1, damage: "1d4" },
    { name: "warhammer", costGp: 10, slots: 1, damage: "1d10" }
  ]
});

const NOUN_DISTANCE_WEIGHTS = Object.freeze([5, 4, 4, 3, 3, 3, 2, 2, 2, 1]);
const ADJECTIVE_DISTANCE_WEIGHTS = Object.freeze([20, 18, 16, 12, 9, 5, 4, 3, 2, 1]);
const COIN_POUCH_DENOMINATION_WEIGHTS = Object.freeze([
  { copper: 25, silver: 25, gold: 50 },
  { copper: 20, silver: 20, gold: 60 },
  { copper: 10, silver: 25, gold: 65 },
  { copper: 10, silver: 15, gold: 75 },
  { copper: 5, silver: 15, gold: 80 },
  { copper: 5, silver: 10, gold: 85 },
  { copper: 5, silver: 7.5, gold: 92 },
  { copper: 5, silver: 5, gold: 90 },
  { copper: 2.5, silver: 5, gold: 92.5 },
  { copper: 2.5, silver: 2.5, gold: 95 }
]);

const TREASURE_TYPES = Object.freeze([
  {
    key: "herbs",
    weight: 10,
    valueRangeGp: [0.03, 20],
    nouns: ["salt", "parsley", "oregano", "basil", "rosemary", "thyme", "mint", "dill", "pepper", "bay laurel", "lavender", "turmeric", "paprika", "cloves", "cardamom", "nutmeg", "cinnamon", "ginger", "vanilla", "saffron"],
    adjectives: ["rotten", "moldy", "bitter", "goblin", "witch's", "old", "dried", "powdered", "minotaur", "crushed", "fresh", "elven", "druid's", "dryad's", "fragrant", "aromatic", "halfling", "enchanted"]
  },
  {
    key: "leather",
    weight: 10,
    valueRangeGp: [5, 1000],
    nouns: ["padded", "hide", "hardened cloth", "leather", "studded leather", "hardened leather", "bone armor", "wooden armor"],
    adjectives: ["broken", "mildewy", "costume", "cursed", "goblin", "halfling", "orcish", "spiked", "knight's", "masterwork", "inlaid", "ceremonial", "elven", "holy"]
  },
  {
    key: "clothing",
    weight: 10,
    valueRangeGp: [0.1, 50],
    nouns: ["neckerchief", "bandana", "handkerchief", "underwear", "socks", "apron", "skirt", "mask", "tunic", "cape", "cloak", "hat", "bra", "turban", "bonnet", "breeches", "robe", "costume", "lingerie", "boots", "dress", "gown"],
    adjectives: ["beggar's", "threadbare", "stained", "dirty", "tattered", "grass", "worn", "torn", "hide", "peasant", "weathered", "hemp", "wool", "rain-proof", "leather", "deerskin", "linen", "adventurer's", "merchant's", "fur", "fancy", "silk", "embroidered", "ceremonial", "royal"]
  },
  {
    key: "dagger",
    weight: 10,
    valueRangeGp: [0.1, 100],
    nouns: ["shiv", "spike", "knife", "cleaver", "dagger", "dirk", "stiletto", "kukri", "cutlass", "tanto", "kris", "wakizashi"],
    adjectives: ["fake", "rusty", "chipped", "bronze", "copper", "iron", "steel", "curved", "ornate", "ritual", "silver", "obsidian"],
    valueOverrides: {
      "fake|shiv": 0.1,
      "iron|dirk": 1,
      "silver|shiv": 100
    }
  },
  {
    key: "shield",
    weight: 10,
    valueRangeGp: [1, 1000],
    nouns: ["turtle shell", "buckler", "shield", "round shield", "kite shield", "tower shield"],
    adjectives: ["broken", "rusty", "dented", "costume", "cursed", "copper", "bronze", "iron", "spiked", "steel", "knight's", "masterwork", "inlaid", "ceremonial"]
  },
  {
    key: "instrument",
    weight: 10,
    valueRangeGp: [0.5, 5000],
    nouns: ["lute", "flute", "drum", "horn", "trumpet", "harp", "hurdy-gurdy", "fife", "bagpipes", "tambourine", "pan flute", "shawm", "viol", "recorder", "ocarina", "lyre", "mandolin", "sitar", "zither", "dulcimer", "accordion", "maraca", "marimba", "castanets", "gong", "cymbal", "crwth", "theorbo", "bandora", "cornet", "psaltery", "crumhorn", "chalumeau", "clarinet", "bassoon", "oud", "ney", "qanun", "daf", "djembe", "tar", "zurna", "riq", "guqin", "guzheng", "pipa", "erhu", "dizi", "sheng", "koto", "biwa", "shakuhachi", "shamisen", "gayageum", "haegeum", "suona", "bianzhong", "tabla", "sarangi", "tambura", "sarod", "kora", "mbira", "kalimba", "angklung", "didgeridoo", "tama", "balafon", "shekere", "udu", "algaita", "siku", "quena", "teponaztli", "huehuetl", "ayotl", "gamelan gong", "bonang gong", "kempul gong"],
    adjectives: ["beggar's", "broken", "out of tune", "cursed", "goblin", "worn", "student", "rustic", "bard's", "polished", "resonant", "lacquered", "fine", "antique", "varnished", "ornate", "pristine", "masterwork", "exquisite", "elven", "ritual", "holy", "magic"]
  },
  {
    key: "chainmail",
    weight: 4,
    valueRangeGp: [5, 2000],
    nouns: ["chain shirt", "scale mail", "chainmail", "breastplate", "ringmail", "hauberk"],
    adjectives: ["broken", "rusty", "dented", "costume", "cursed", "goblin", "copper", "bronze", "iron", "orcish", "spiked", "steel", "elven", "knight's", "masterwork", "inlaid", "ceremonial", "dwarven"]
  },
  {
    key: "gems",
    weight: 10,
    valueRangeGp: [10, 10000],
    nouns: ["quartz", "topaz", "garnet", "opal", "fire opal", "sapphire", "ruby", "emerald", "diamond"],
    adjectives: ["dull", "flawed", "chipped", "rough", "cloudy", "polished", "shiny", "bright", "sparkling", "brilliant", "flawless", "enchanted", "holy", "radiant"],
    valueOverrides: {
      "cloudy|quartz": 10,
      "radiant|quartz": 500,
      "cloudy|sapphire": 100,
      "bright|sapphire": 500,
      "radiant|sapphire": 5000,
      "cloudy|diamond": 50,
      "radiant|diamond": 10000
    }
  },
  {
    key: "platemail",
    weight: 1,
    valueRangeGp: [65, 10000],
    nouns: ["lamellar", "splint", "breastplate", "plate mail", "full plate", "half plate", "cuirass", "brigandine", "banded mail", "gothic plate", "royal plate"],
    adjectives: ["broken", "rusty", "dented", "bent", "costume", "cursed", "copper", "tarnished", "bronze", "goblin", "iron", "orcish", "spiked", "steel", "knight's", "polished", "fire forged", "masterwork", "elven", "inlaid", "ceremonial", "dwarven", "holy"],
    valueOverrides: {
      "dented|breastplate": 65,
      "holy|royal plate": 10000
    }
  },
  {
    key: "jewels",
    weight: 10,
    valueRangeGp: [20, 20000],
    nouns: ["buckle", "brooch", "spittoon", "flagon", "scabbard", "mask", "flask", "dentures", "prosthetic hand", "torc", "choker", "candlestick", "earrings", "cloak pin", "goblet", "bracelet", "necklace", "gavel", "reliquary", "orb", "ring", "diadem", "tiara", "amulet", "crown"],
    adjectives: ["beggar's", "broken", "counterfeit", "tarnished", "lead", "wooden", "copper", "pewter", "tin", "bronze", "nickel", "silver", "quartz", "topaz", "garnet", "opal", "ornate", "fire opal", "ancient", "gold", "emerald", "ruby", "sapphire", "diamond", "royal", "holy"],
    valueOverrides: {
      "counterfeit|crown": 20,
      "holy|crown": 20000
    }
  },
  { key: "weapon", weight: 15, equipmentTable: "weapons" },
  { key: "items", weight: 10, equipmentTable: "gear" },
  { key: "weapons", weight: 5, equipmentTable: "weapons" }
]);

const HERB_CONTAINERS = Object.freeze(["box", "pouch", "tin", "shaker", "sack"]);
const DIVINE_SUFFIXES = Object.freeze(["Saint Terragnis", "Gede", "Madeera", "Ord", "Memnon", "Ramlaat", "Shune"]);
const SPECIAL_SUFFIX_ADJECTIVES = new Set(["ceremonial", "holy", "ritual"]);

function clampLevel(level) {
  return Math.max(1, Math.min(10, Math.round(Number(level) || 1)));
}

function getScaledIndex(index, count) {
  if (count <= 1) {
    return 0;
  }
  return Math.max(0, Math.min(9, Math.round((index / (count - 1)) * 9)));
}

function getDungeonLevelIndex(level) {
  return clampLevel(level) - 1;
}

function getPositionWeight(index, count, level, profile) {
  const distance = Math.abs(getScaledIndex(index, count) - getDungeonLevelIndex(level));
  return profile[Math.max(0, Math.min(profile.length - 1, distance))] || 1;
}

function weightedPick(rng, entries, getWeight) {
  const weighted = entries
    .map((entry, index) => ({ entry, weight: Math.max(0, Number(getWeight(entry, index)) || 0) }))
    .filter((item) => item.weight > 0);
  const total = weighted.reduce((sum, item) => sum + item.weight, 0);
  if (!total) {
    return entries[0];
  }
  let roll = rng.nextFloat() * total;
  for (const item of weighted) {
    roll -= item.weight;
    if (roll <= 0) {
      return item.entry;
    }
  }
  return weighted[weighted.length - 1].entry;
}

function rollQuantity(rng, die) {
  const match = String(die || "").match(/^1d(\d+)$/i);
  if (!match) {
    return 1;
  }
  return rng.nextInt(1, Number(match[1]));
}

function roundTreasureValue(valueGp) {
  const value = Math.max(0.01, Number(valueGp) || 0.01);
  if (value >= 1000) return Math.round(value / 100) * 100;
  if (value >= 100) return Math.round(value / 10) * 10;
  if (value >= 1) return Math.round(value);
  return Math.max(0.01, Math.round(value * 100) / 100);
}

// A price quote decomposes value; it never exchanges anyone's physical coins.
function formatCoinLabelFromValue(valueGp) {
  const total=Math.max(0,Math.round((Number(valueGp)||0)*100));
  const gp=Math.floor(total/100),sp=Math.floor((total%100)/10),cp=total%10;
  return [[gp,'gp'],[sp,'sp'],[cp,'cp']].filter(([amount])=>amount>0).map(([amount,unit])=>`${amount} ${unit}`).join(' ')||'0 gp';
}

function normalizeTreasureKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function getTypedTreasureValue(category, adjective, adjectiveIndex, noun, nounIndex) {
  const overrideKey = `${normalizeTreasureKey(adjective)}|${normalizeTreasureKey(noun)}`;
  if (Object.prototype.hasOwnProperty.call(category.valueOverrides || {}, overrideKey)) return roundTreasureValue(category.valueOverrides[overrideKey]);
  return tableTreasureValue(category.key,adjective,noun);
}

export function recordedTreasureValue(valuation){
  const category=TREASURE_TYPES.find(type=>type.key===valuation?.category);
  if(!category||!category.nouns?.includes(valuation.noun)||!category.adjectives?.includes(valuation.adjective))return null;
  return getTypedTreasureValue(category,valuation.adjective,0,valuation.noun,0)*Math.max(1,Number(valuation.quantity)||1);
}

function getCoinDenominationWeights(level) {
  return COIN_POUCH_DENOMINATION_WEIGHTS[getDungeonLevelIndex(level)] || COIN_POUCH_DENOMINATION_WEIGHTS[0];
}

function pickCoinDenomination(level, rng) {
  const weights = getCoinDenominationWeights(level);
  const entries = [
    { key: "copper", weight: weights.copper },
    { key: "silver", weight: weights.silver },
    { key: "gold", weight: weights.gold }
  ];
  return weightedPick(rng, entries, (entry) => entry.weight).key;
}

function buildHolySuffix(rng) {
  return `of ${weightedPick(rng, DIVINE_SUFFIXES, () => 1)}`;
}

function buildName(rng, category, adjective, noun) {
  if (category.key === "herbs") {
    const container = weightedPick(rng, HERB_CONTAINERS, () => 1);
    return `a ${container} of ${adjective ? `${adjective} ` : ""}${noun}`;
  }
  const base = adjective ? `${adjective} ${noun}` : noun;
  return SPECIAL_SUFFIX_ADJECTIVES.has(adjective) ? `${base} ${buildHolySuffix(rng)}` : base;
}

function getRulesData(state) {
  return state?.rulesData || state?.shadowdarkRules || DEFAULT_RULES_DATA;
}

const priceKey=name=>String(name||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const equipmentPrices=new Map(STARTING_ROOM_SHOP_ITEMS.flatMap(item=>[[priceKey(item.name),item],[priceKey(item.id),item]]));
for(const [alias,id] of [['pole','pole'],['quarterstaff','staff'],['flask','flask-or-bottle'],['bottle','flask-or-bottle']])equipmentPrices.set(priceKey(alias),STARTING_ROOM_SHOP_ITEMS.find(item=>item.id===id));
export function printedEquipmentUnitValue(item){
  if(!item||item.magic||item.magical||item.treasureItem)return null;
  const tags=Array.isArray(item.tags)?item.tags:String(item.tags||'').split(',');
  if(tags.some(tag=>/^magic(?:al| items?| gear| treasure)?$/i.test(String(tag).trim())))return null;
  const name=String(item.fireDamage?.originalName||item.name||'').replace(/\s+x\d+$/i,'');
  const config=equipmentPrices.get(priceKey(item.silver&&!/^silver\b/i.test(name)?'Silver '+name:name));
  if(!config)return null;
  return config.costCopper/100/(config.quantity||1)*(item.fireDamage?.response==='charred'?.5:1);
}
export function applyPrintedEquipmentValue(entity){
  if(!entity?.gearItem||entity.subtype==='dropped-equipment'||!['gear','weapon'].includes(entity.kind))return false;
  const unit=printedEquipmentUnitValue(entity.gearItem);if(unit===null)return false;
  const units=Math.max(1,Number(entity.gearItem.totalUnits??entity.gearItem.quantity??1)||1);
  entity.value=unit*units;entity.gearItem.value=unit;return true;
}
// Generation-only repricing of a fresh coin pouch retains its denomination.
export function setTreasurePileValue(entity,valueGp){
  entity.value=Math.max(0,Math.round((Number(valueGp)||0)*100)/100);
  if(entity.coinBreakdown){
    const key=Number(entity.coinBreakdown.gold)>0?'gold':Number(entity.coinBreakdown.silver)>0?'silver':'copper';
    const unit=key==='gold'?100:key==='silver'?10:1;
    const coins=Math.max(1,Math.round(entity.value*100/unit));
    entity.coinBreakdown={gold:0,silver:0,copper:0,[key]:coins};entity.value=coins*unit/100;
    entity.description=`Coins: ${entity.coinBreakdown.gold} gp, ${entity.coinBreakdown.silver} sp, ${entity.coinBreakdown.copper} cp.`;
    entity.slots=Math.max(0,Math.ceil((coins-100)/100));
  }
  syncTreasureGearUnitValue(entity);
}
export function rebalancePrintedTreasure(state,targetGp){
  const treasures=(state.entities||[]).filter(e=>e.type==='treasure'&&!e.collected);
  const fixed=new Set(treasures.filter(e=>e.gearItem?.magic||applyPrintedEquipmentValue(e)));
  state.generation ||= {};state.generation.treasureTargetGp=targetGp;
  state.generation.treasureActualGp=treasures.reduce((n,e)=>n+Number(e.value||0),0);
  return Math.max(0,targetGp-state.generation.treasureActualGp);
}

// A floor treasure value prices the complete pile; ordinary inventory values price one unit.
export function syncTreasureGearUnitValue(entity){
  const item=entity?.gearItem;
  if(!item||item.magic)return;
  const units=Math.max(1,Number(item.totalUnits??item.quantity??1)||1);
  item.value=Math.max(0,Number(entity.value)||0)/units;
}

function buildEquipmentTreasure(state, rng, tableName) {
  const rules = getRulesData(state);
  const table = Array.isArray(rules?.[tableName]) && rules[tableName].length
    ? rules[tableName]
    : DEFAULT_RULES_DATA[tableName];
  const item = weightedPick(rng, table, () => 1);
  const isSingleTorch = /^torch\b/i.test(String(item?.name || ""));
  const quantity = isSingleTorch ? 1 : rollQuantity(rng, item.quantityDie);
  const displayName = quantity > 1 ? `${item.name} x${quantity}` : item.name;
  const slots = Math.max(1, Number(item.slots ?? 1) || 1);
  const value=roundTreasureValue((Number(item.costGp)||0)*(quantity>1&&item.stackSize?quantity/item.stackSize:1));
  return {
    kind: tableName === "weapons" ? "weapon" : "gear",
    name: displayName,
    value,
    slots,
    bonusSlots: 0,
    priceless: false,
    description: "Dungeon equipment.",
    searchDc: null,
    gearItem: {
      ...item,
      name: item.name,
      quantity,
      totalUnits: quantity,
      slots,
      value: value / quantity,
      lit: item.lit === true
    }
  };
}

function getTypedTreasureSlots(categoryKey) {
  if (categoryKey === "herbs" || categoryKey === "clothing" || categoryKey === "jewels" || categoryKey === "gems") {
    return 0;
  }
  if (categoryKey === "platemail") {
    return 3;
  }
  if (categoryKey === "chainmail") {
    return 2;
  }
  return 1;
}

function buildTypedTreasure(state, rng, category) {
  const level = clampLevel(state?.level);
  const noun = weightedPick(rng, category.nouns, (value, index) => getPositionWeight(index, category.nouns.length, level, NOUN_DISTANCE_WEIGHTS));
  const nounIndex = Math.max(0, category.nouns.indexOf(noun));
  const adjective = category.adjectives?.length
    ? weightedPick(rng, category.adjectives, (value, index) => getPositionWeight(index, category.adjectives.length, level, ADJECTIVE_DISTANCE_WEIGHTS))
    : "";
  const adjectiveIndex = adjective ? Math.max(0, category.adjectives.indexOf(adjective)) : -1;
  const value = getTypedTreasureValue(category, adjective, adjectiveIndex, noun, nounIndex);
  return {
    kind: category.key,
    valuation: {version:2,category:category.key,adjective,noun,quantity:1},
    name: buildName(rng, category, adjective, noun),
    value,
    slots: getTypedTreasureSlots(category.key),
    bonusSlots: 0,
    priceless: false,
    description: "",
    searchDc: null
  };
}

function buildCoinTreasure(state, rng) {
  const level = clampLevel(state?.level);
  const key = pickCoinDenomination(level, rng);
  const amount = key === "gold"
    ? Math.max(1, rng.nextInt(1, Math.max(2, level * 8)))
    : key === "silver"
      ? rng.nextInt(10, 80 + level * 35)
      : rng.nextInt(40, 180 + level * 60);
  const goldGp = key === "gold" ? amount : 0;
  const silverSp = key === "silver" ? amount : 0;
  const copperCp = key === "copper" ? amount : 0;
  const value = (goldGp * 100 + silverSp * 10 + copperCp) / 100;
  const dominant = key === "gold" ? "g.p." : key === "silver" ? "s.p." : "c.p.";
  return {
    kind: "coin-cache",
    name: `${dominant} pouch`,
    value,
    slots: Math.max(0, Math.ceil(Math.max(0, goldGp + silverSp + copperCp - 100) / 100)),
    bonusSlots: 0,
    priceless: false,
    description: `Coins: ${goldGp} gp, ${silverSp} sp, ${copperCp} cp.`,
    searchDc: null,
    coinBreakdown: { gold: goldGp, silver: silverSp, copper: copperCp }
  };
}

export function matchesTreasureTypeName(name, type) {
  const text = String(name || '').toLowerCase().replace(/\s+x\d+$/, '').trim();
  return (TREASURE_TYPES.find(category => category.key === type)?.nouns || [])
    .some(noun => text === noun || text.endsWith(' ' + noun));
}

export function treasureArmorBases(rules) {
  const kinds = { leather: ['leather armor', 11], chainmail: ['chainmail', 13], platemail: ['plate mail', 15], shield: ['shield', null] };
  return Object.entries(kinds).flatMap(([kind, [baseName, ac]]) => {
    const base = rules?.armor?.find(item => item.name.toLowerCase() === baseName) || { name: baseName, costGp: 10, slots: 1 };
    const names = TREASURE_TYPES.find(type => type.key === kind)?.nouns || [baseName];
    return names.map(name => ({ ...base, name, ...(ac ? { ac } : {}), type: kind === 'shield' ? 'shield' : 'armor', treasureKind: kind }));
  });
}

export function createTableTreasureDetails(state, rng, {maxValueGp=Infinity,maxSlots=Infinity}={}) {
  const categories=TREASURE_TYPES.filter(entry=>!entry.equipmentTable&&getTypedTreasureSlots(entry.key)<=maxSlots);
  for(let attempt=0;attempt<128;attempt++){
    const category=weightedPick(rng,categories,entry=>entry.weight),loot=buildTypedTreasure(state,rng,category);
    if(loot.value<=maxValueGp)return loot;
  }
  // Bounded fallback selects from real affordable table entries, never a fictitious rescaled price.
  const choices=[];
  for(const category of categories)for(const noun of category.nouns)for(const adjective of category.adjectives||['']){
    const value=getTypedTreasureValue(category,adjective,0,noun,0);
    if(value<=maxValueGp)choices.push({kind:category.key,name:buildName(rng,category,adjective,noun),value,
      slots:getTypedTreasureSlots(category.key),bonusSlots:0,priceless:false,description:'',searchDc:null,
      valuation:{version:2,category:category.key,adjective,noun,quantity:1}});
  }
  return choices.length?weightedPick(rng,choices,()=>1):null;
}

export function createCoinTreasureForValue(state,rng,valueGp){
  const copper=Math.max(1,Math.round(valueGp*100)),key=pickCoinDenomination(clampLevel(state?.level),rng);
  const gold=key==='gold'?Math.floor(copper/100):0;
  const remainder=copper-gold*100,silver=key!=='copper'?Math.floor(remainder/10):0;
  const coins={gold,silver,copper:remainder-silver*10},count=Object.values(coins).reduce((a,b)=>a+b,0);
  return {kind:'coin-cache',name:gold?'g.p. pouch':silver?'s.p. pouch':'c.p. pouch',value:copper/100,
    slots:Math.max(0,Math.ceil((count-100)/100)),bonusSlots:0,priceless:false,searchDc:null,
    description:`Coins: ${gold} gp, ${silver} sp, ${coins.copper} cp.`,coinBreakdown:coins};
}

export function createTreasureDetails(state, rng) {
  if (rng.nextFloat() < 0.18) {
    return buildCoinTreasure(state, rng);
  }
  const category = weightedPick(rng, TREASURE_TYPES, (entry) => entry.weight);
  if (category.equipmentTable) {
    return buildEquipmentTreasure(state, rng, category.equipmentTable);
  }
  return buildTypedTreasure(state, rng, category);
}

// Each distinct ordinary treasure name is one choice, without spawn/category weights.
// Quantity rolls are not separate choices; herb containers and named divine suffixes are.
export function unweightedTreasureNames(state) {
  const rules = getRulesData(state);
  const names = new Set(['g.p. pouch', 's.p. pouch', 'c.p. pouch']);
  for (const category of TREASURE_TYPES) {
    if (category.equipmentTable) {
      const table = rules?.[category.equipmentTable]?.length
        ? rules[category.equipmentTable] : DEFAULT_RULES_DATA[category.equipmentTable];
      for (const item of table) if (typeof item.name === 'string' && item.name.trim()) names.add(item.name);
      continue;
    }
    for (const noun of category.nouns) for (const adjective of category.adjectives?.length ? category.adjectives : ['']) {
      const base = adjective ? `${adjective} ${noun}` : noun;
      if (category.key === 'herbs') {
        for (const container of HERB_CONTAINERS) names.add(`a ${container} of ${base}`);
      } else if (SPECIAL_SUFFIX_ADJECTIVES.has(adjective)) {
        for (const deity of DIVINE_SUFFIXES) names.add(`${base} of ${deity}`);
      } else names.add(base);
    }
  }
  return [...names];
}

export function formatTreasureValue(valueGp) {
  return formatCoinLabelFromValue(valueGp);
}
