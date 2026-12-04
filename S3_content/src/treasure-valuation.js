// Generation prices, in GP. These describe mundane table objects, not catalog magic.
// Sizes estimate material content; workmanship is independent of material rarity.
export const JEWEL_SIZES=Object.freeze({buckle:.8,brooch:1.2,spittoon:20,flagon:10,scabbard:8,mask:5,flask:4,dentures:2,'prosthetic hand':12,torc:5,choker:3,candlestick:6,earrings:1,'cloak pin':.6,goblet:8,bracelet:3,necklace:5,gavel:4,reliquary:10,orb:8,ring:.5,diadem:8,tiara:12,amulet:2,crown:20});
export const GEM_BASES=Object.freeze({quartz:10,topaz:25,garnet:50,opal:100,'fire opal':200,sapphire:500,ruby:750,emerald:1000,diamond:1000});
const MATERIALS=Object.freeze({lead:.03,wooden:.02,copper:.1,pewter:.15,tin:.12,bronze:.2,nickel:.3,silver:1,gold:10});
const QUALITY=Object.freeze({'beggar\'s':.1,broken:.05,counterfeit:.1,fake:.1,rotten:.01,moldy:.05,bitter:.5,old:.5,mildewy:.1,rusty:.2,dented:.5,bent:.5,chipped:.5,costume:.25,cursed:.5,threadbare:.2,stained:.5,dirty:.5,tattered:.2,worn:.5,torn:.25,'out of tune':.5,tarnished:.8,student:.5,rustic:.75,polished:1.25,fancy:2,fine:2,antique:3,ancient:3,ornate:3,masterwork:5,exquisite:8,inlaid:10,ceremonial:15,royal:30,holy:50,ritual:3,magic:50,enchanted:5,'fire forged':3,embroidered:4,silk:5,fur:3,'rain-proof':1.5,dried:.8,powdered:.8,crushed:.8,fragrant:1.5,aromatic:2,resonant:2,pristine:3});
const GEM_QUALITY=Object.freeze({dull:.1,flawed:.2,chipped:.25,rough:.4,cloudy:.2,polished:.8,shiny:1,bright:1,sparkling:1.5,brilliant:2,flawless:3,enchanted:5,holy:6,radiant:10});
const HERBS=Object.freeze({salt:.1,parsley:.1,oregano:.15,basil:.15,rosemary:.2,thyme:.2,mint:.2,dill:.2,pepper:1,'bay laurel':.3,lavender:.5,turmeric:1,paprika:1,cloves:2,cardamom:3,nutmeg:3,cinnamon:3,ginger:2,vanilla:5,saffron:10});
const CLOTHING=Object.freeze({neckerchief:.2,bandana:.2,handkerchief:.1,underwear:.3,socks:.2,apron:.5,skirt:1,mask:.5,tunic:1,cape:2,cloak:2,hat:.5,bra:.3,turban:.5,bonnet:.3,breeches:1,robe:2,costume:3,lingerie:2,boots:2,dress:3,gown:5});
const INSTRUMENTS=Object.freeze({lute:10,flute:2,drum:3,horn:5,trumpet:8,harp:30,'hurdy-gurdy':40,fife:1,bagpipes:15,tambourine:2,'pan flute':3,viol:20,recorder:1,ocarina:1,lyre:10,accordion:30,maraca:1,marimba:20,castanets:1,gong:20,cymbal:10,bianzhong:100,'gamelan gong':30,'bonang gong':20,'kempul gong':25});
const BASES=Object.freeze({leather:10,shield:10,chainmail:60,platemail:130,dagger:1});
const EQUIPMENT_SIZES=Object.freeze({'turtle shell':.5,buckler:.5,'round shield':1,'kite shield':1.5,'tower shield':2,shiv:.25,spike:.25,knife:.5,cleaver:.75,dirk:1,stiletto:1,kukri:1.5,cutlass:3,tanto:1.5,kris:2,wakizashi:4,padded:.5,hide:.75,'hardened cloth':.75,'studded leather':1.5,'hardened leather':1.5,'bone armor':1,'wooden armor':.75,'chain shirt':.75,'scale mail':1,breastplate:1,ringmail:.75,hauberk:1.25,lamellar:.75,splint:.75,'plate mail':1,'full plate':1.5,'half plate':.75,cuirass:.6,brigandine:.6,'banded mail':.8,'gothic plate':2,'royal plate':3});
const key=value=>String(value||'').toLowerCase().trim();
const cents=value=>Math.max(.01,Math.round(value*100)/100);
export function tableTreasureValue(category,adjective,noun,{quantity=1,craftsmanship=1,size=1}={}){
 const kind=key(category),adj=key(adjective),object=key(noun),quality=QUALITY[adj]??1;
 let unit;
 if(kind==='jewels'){
  const mass=JEWEL_SIZES[object]??1;
  // A set stone has its own value; its setting does not multiply the stone's value.
  unit=Object.hasOwn(GEM_BASES,adj)?mass*10+GEM_BASES[adj]:mass*(MATERIALS[adj]??1)*quality;
 }else if(kind==='gems')unit=(GEM_BASES[object]??10)*(GEM_QUALITY[adj]??1);
 else if(kind==='herbs')unit=(HERBS[object]??.2)*quality;
 else if(kind==='clothing')unit=(CLOTHING[object]??1)*quality;
 else if(kind==='instrument')unit=(INSTRUMENTS[object]??10)*quality;
 else {
  const material={copper:.5,bronze:.75,iron:1,steel:1.25,silver:10,obsidian:2}[adj]??1;
  unit=(BASES[kind]??1)*(EQUIPMENT_SIZES[object]??1)*material*quality;
 }
 return cents(unit*Math.max(0,Number(quantity)||0)*Math.max(0,Number(craftsmanship)||0)*Math.max(0,Number(size)||0));
}
