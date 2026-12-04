import {isSlowWaterTile} from './water-terrain.js';

// Only a dropped item is immersed. A creature holding its light above water is not.
export function immerseDroppedLight(state,item,tile){
  if(!item||!isSlowWaterTile(state,tile.x,tile.y))return item;
  const name=String(item.name||'').trim().toLowerCase();
  if(/^torch(?:es)?(?:\s*x?\s*\d+)?$/.test(name)){
    Object.assign(item,{name:'Ruined Torch',lit:false,equipped:false,covered:false,value:0,cost:0,costGp:0});
    delete item.lightSource;delete item.lightRadius;
  }else if(/^lantern(?:\s*x?\s*\d+)?$/.test(name))item.lit=false;
  return item;
}
