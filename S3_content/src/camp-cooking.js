import data from './camp-cooking-data.js';
import {abilityScoreModifier} from './characters.js';
import {rollCheck} from './interactions.js';
import {originalAncestry} from './supernatural-traits.js';

export const COOKING_REVEAL_MS=1000;
const choose=(items,random)=>items[Math.min(items.length-1,Math.floor(Math.max(0,random())*items.length))];
export function cookingRollMode(character){
  const form=character?.transformationEffects?.find(effect=>effect.spell==='alter self'&&effect.rounds>0&&effect.originalAncestry);
  const ancestry=String(form?.originalAncestry||originalAncestry(character)||character?.raw?.ancestry||'').toLowerCase().replace(/[-_]/g,' ').replace(/\bhalforc\b/g,'half orc');
  return {doubleRoll:/\bhalfling\b/.test(ancestry),disadvantage:/\b(?:dwarf|orc|goblin)\b/.test(ancestry)};
}
export const cookingMealTier=total=>total<=5?'poor':total<=9?'plain':total<=14?'rustic':total<=17?'choice':'feast';
export const cookingResultTier=total=>total<=5?'failures':total<=12?'filling':total<=17?'delicious':'exquisite';
function distinctDishes(table,count,random){
  const available=[...table],chosen=[];
  while(chosen.length<count&&available.length){const value=choose(available,random);chosen.push(value);available.splice(available.indexOf(value),1);}
  return chosen;
}
export function cookingMeal(total,random=Math.random){
  const tier=cookingMealTier(total);
  if(tier==='feast')return distinctDishes(data.rich,2+Math.floor(Math.min(1-Number.EPSILON,random())*3),random);
  if(tier==='choice')return random()<.5?distinctDishes(data.rustic,2+Math.floor(Math.min(1-Number.EPSILON,random())*3),random):[choose(data.rich,random)];
  return [choose(data[tier],random)];
}
export function createCampCooking(party,{now=Date.now(),random=Math.random,check=rollCheck}={}){
  if(!party.length)return null;
  const cook=choose(party,random),mode=cookingRollMode(cook),modifier=cook.stats?abilityScoreModifier(cook.stats.WIS):Number(cook.W||0);
  // Independent checks, with the same ancestry mode; totals determine flavor only.
  const mealCheck=check(modifier,mode),resultCheck=check(modifier,mode);
  const dishes=cookingMeal(mealCheck.total,random),resultTier=cookingResultTier(resultCheck.total);
  return {version:1,startedAt:now,cookId:cook.id,cookName:cook.name,mealCheck,resultCheck,dishes,
    mealType:choose(mode.doubleRoll?data.halflingMealTypes:data.mealTypes,random),
    result:resultTier==='failures'?choose(data.failures,random):data.results[resultTier]};
}
function mealList(dishes){
  return dishes.length<3?dishes.join(' and '):dishes.slice(0,-1).join(', ')+', and '+dishes.at(-1);
}
export function campCookingMessages(cooking,now=Date.now()){
  if(!cooking)return [];
  const elapsed=Math.max(0,now-cooking.startedAt),messages=[`It's ${cooking.cookName}'s turn to cook.`];
  if(elapsed>=COOKING_REVEAL_MS)messages.push(`They make ${mealList(cooking.dishes)} for ${cooking.mealType}.`);
  if(elapsed>=COOKING_REVEAL_MS*2)messages.push(cooking.result);
  return messages;
}
