export const NPC_DEITIES=Object.freeze({
 Lawful:Object.freeze(['Saint Terragnis','Saint Terragnis','Madeera the Covenant']),
 Neutral:Object.freeze(['Gede','Ord']),Chaotic:Object.freeze(['Memnon','Shune the Vile','Ramlaat'])
});
const deityAlignment=name=>Object.entries(NPC_DEITIES).find(([,names])=>names.includes(name))?.[0]||null;
function seededRandom(value){let hash=2166136261;for(const ch of value)hash=Math.imul(hash^ch.charCodeAt(0),16777619);return ()=>{hash=(hash+0x6D2B79F5)|0;let n=Math.imul(hash^hash>>>15,1|hash);n^=n+Math.imul(n^n>>>7,61|n);return ((n^n>>>14)>>>0)/4294967296;};}
const pick=(items,random)=>items[Math.min(items.length-1,Math.floor(Math.max(0,random())*items.length))];
export function assignNpcFaith(monster,{seed='',random}={}){
 const name=String(monster?.waterBaseName||monster?.name||'').replace(/^sea /i,'').toLowerCase();
 if(!['acolyte','priest','druid'].includes(name))return monster;
 if(monster.faithAssignmentVersion===1&&deityAlignment(monster.deity)&&(name!=='druid'||deityAlignment(monster.deity)==='Neutral'))return monster;
 const draw=random||seededRandom(JSON.stringify([seed,monster.id,monster.name,monster.x,monster.y]));
 const existing=deityAlignment(monster.deity),alignment=name==='druid'?'Neutral':existing||pick(['Chaotic','Chaotic','Chaotic','Chaotic','Neutral','Neutral','Lawful'],draw);
 const deity=existing===alignment?monster.deity:pick(name==='druid'?['Gede','Gede','Gede','Ord']:NPC_DEITIES[alignment],draw);
 monster.alignment=alignment;monster.AL=alignment[0];if(Object.hasOwn(monster,'**AL**'))monster['**AL**']=alignment[0];
 monster.deity=deity;monster.faithAssignmentVersion=1;return monster;
}
export function initializeNpcFaith(state){for(const monster of state.entities||[])if(monster.type==='monster')assignNpcFaith(monster,{seed:state.seed});return state;}
