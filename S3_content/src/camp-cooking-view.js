import {campCookingMessages,COOKING_REVEAL_MS} from './camp-cooking.js';
const views=new WeakMap();
// This view owns only its two text reveals. It never requests map drawing or changes the world.
export function renderCampCooking(host,rest,{clock=Date.now}={}){
  if(!host)return;
  const previous=views.get(host);if(previous?.timer)host.ownerDocument.defaultView.clearTimeout(previous.timer);
  const cooking=rest?.cooking,show=Boolean(cooking&&rest.phase!=='voting');
  host.hidden=!show;
  if(!show){host.replaceChildren();views.delete(host);return;}
  const now=clock(),identity=JSON.stringify([cooking.startedAt,cooking.cookId,cooking.cookName,cooking.dishes,cooking.mealType,cooking.result]);
  // Start the presentation when this client first shows it, including delayed multiplayer delivery.
  const startedAt=previous?.identity===identity?previous.startedAt:now;
  const messages=campCookingMessages({...cooking,startedAt},now),signature=JSON.stringify(messages);
  if(previous?.signature!==signature){
    const prefix=host.children.length<=messages.length&&[...host.children].every((line,index)=>line.textContent===messages[index]);
    if(!prefix)host.replaceChildren();
    for(const text of messages.slice(host.children.length)){const line=host.ownerDocument.createElement('p');line.textContent=text;host.append(line);}
  }
  const view={signature,identity,startedAt,timer:null};views.set(host,view);
  const next=[1,2].map(step=>startedAt+COOKING_REVEAL_MS*step).find(deadline=>deadline>now);
  if(next!=null)view.timer=host.ownerDocument.defaultView.setTimeout(()=>renderCampCooking(host,rest,{clock}),next-now);
}
