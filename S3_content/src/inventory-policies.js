import {STARTING_ROOM_SHOP_ITEMS} from './shop-catalog.js';
export function isGemItem(item){
 return [item?.treasureKind,item?.kind,item?.type].some(value=>/^gems?$/i.test(String(value||'')))||/^gems?(?:\s*[x×]\s*\d+)?$/i.test(String(item?.name||'').trim());
}
export function protectedBackpackIndex(gear){return (gear||[]).findIndex(item=>/^backpack$/i.test(String(item?.name||'').trim()));}

// ShadowDarklings can export a stack total (four torches: cost 20, currency sp).
// Inventory prices are per unit. Keep quantities and all physical state intact.
const torchPrice = STARTING_ROOM_SHOP_ITEMS.find(item => item.id === 'torch');
export function correctOrdinaryTorchPrice(item) {
  if (!/^(?:torch|torches)(?:\s*[x×]\s*\d+)?$/i.test(String(item?.name || '').trim()) ||
      item.magic || item.magical || item.treasureItem || item.fireDamage || item.foolsGold ||
      item.worthlessLoot || item.corpseLoot || item.priceless) return false;
  const tags = Array.isArray(item.tags) ? item.tags : String(item.tags || '').split(',');
  if (tags.some(tag => /^magic(?:al| items?| gear| treasure)?$/i.test(String(tag).trim()))) return false;
  const price = { cost: torchPrice.cost, currency: torchPrice.currency, costGp: torchPrice.costCopper / 100 };
  if (Object.hasOwn(item, 'value')) price.value = price.costGp;
  const changed = Object.entries(price).some(([key,value]) => item[key] !== value);
  Object.assign(item, price);
  return changed;
}
