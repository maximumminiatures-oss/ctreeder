export const isStupefied=actor=>['stupefied','stupified','beguile','hypnotize'].some(key=>Boolean(actor?.conditions?.[key]));
export const wizardSpellcastingBlocked=isStupefied;
export const canUseLanguages=actor=>!isStupefied(actor)&&!actor?.conditions?.bugBrain;
export function assertWizardSpellcasting(actor){
 if(wizardSpellcastingBlocked(actor))throw Error('Stupefied creatures cannot cast wizard spells.');
}
export function syncAfflictionIntelligence(actor){
 const collapsed=isStupefied(actor)||Boolean(actor?.conditions?.bugBrain);
 if(collapsed){
  actor.conditions||={};actor.conditions.intelligenceBaseline||={...(actor.stats?{score:actor.stats.INT}:{}),...(actor.I!=null?{modifier:actor.I}:{})};
  if(actor.stats)actor.stats.INT=1;else actor.I=-4;
 }else if(actor?.conditions?.intelligenceBaseline){
  const baseline=actor.conditions.intelligenceBaseline;
  if(actor.stats&&baseline.score!=null)actor.stats.INT=baseline.score;
  if(baseline.modifier!=null)actor.I=baseline.modifier;
  delete actor.conditions.intelligenceBaseline;
 }
}
