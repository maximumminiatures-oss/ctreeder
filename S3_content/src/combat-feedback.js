// Presentation only: use the same selected total, target and damage as Roll History.
export function compactAttackText(entry) {
  const card = entry?.rollCard;
  const chosen = card?.results?.find(result => result.bold);
  if (!['Attack', 'Spellcasting'].includes(card?.type) || !Number.isFinite(chosen?.value) ||
      !Number.isFinite(card.targetAC) || !card.targetName || !['Hit', 'Miss', 'Critical!', 'Fumble!'].includes(card.outcome)) return '';
  const actor = card.actorName || entry.actorName;
  if (!actor) return '';
  const hit = ['Hit', 'Critical!'].includes(card.outcome);
  const damage = Number.isFinite(card.damage?.value) ? `: ${card.damage.value} damage` : '';
  return `${actor} attacks: ${chosen.value} vs. ${card.targetName.replace(/^the /i, '')} AC ${card.targetAC}, ${hit ? `hits${damage}` : 'misses'}.`;
}

export function combatMessagePosition(panel, anchor, height) {
  const above = anchor.top - panel.top >= panel.height * .8;
  return { left: Math.max(8, anchor.left - panel.left),
    top: Math.max(8, Math.min(panel.height - height - 8, above ? anchor.top - panel.top - height - 8 : anchor.bottom - panel.top + 8)) };
}

export function createCombatFeedback(document) {
  let initialized = false, context = null;
  const seen = new Set(), active = new Set();
  const view = document.defaultView;
  function show(entry) {
    const anchor = document.getElementById('turn-card-layer');
    if (!anchor || anchor.hidden || !anchor.parentElement) return;
    const text = compactAttackText(entry);
    if (!text) return;
    const panel = anchor.parentElement;
    const node = document.createElement('div');
    node.className = 'combat-roll-message'; node.setAttribute('role', 'status'); node.textContent = text;
    const identity = anchor.querySelector('.character-mini-identity, h3') || anchor;
    const font = view.getComputedStyle(identity);
    node.style.fontFamily = font.fontFamily;
    node.style.fontSize = `${(parseFloat(font.fontSize) || 16) * 1.75}px`;
    node.style.maxWidth = `${Math.max(100, panel.clientWidth - 24)}px`;
    panel.append(node); active.add(node);
    const position = () => {
      const bounds = panel.getBoundingClientRect(), box = anchor.getBoundingClientRect();
      const pos = combatMessagePosition(bounds, box, node.offsetHeight);
      node.style.left = `${Math.min(pos.left, Math.max(8, bounds.width - node.offsetWidth - 8))}px`;
      const earlier = [...active].slice(0,[...active].indexOf(node)).reduce((height,item)=>height+item.offsetHeight+4,0);
      const above = box.top - bounds.top >= bounds.height * .8;
      node.style.top = `${Math.max(8,Math.min(bounds.height-node.offsetHeight-8,pos.top+(above?-earlier:earlier)))}px`;
    };
    // New multiattacks share a compact stack, without obscuring earlier results.
    position();
    const moving = view.setInterval(position, 100);
    view.setTimeout(() => {
      node.classList.add('is-fading');
      view.setTimeout(() => { view.clearInterval(moving); active.delete(node); node.remove(); }, 400);
    }, 3000);
  }
  return {
    sync(entries, { active: combatActive, context: nextContext }) {
      const changed = context !== nextContext; context = nextContext;
      const fresh = initialized && !changed ? entries.filter(entry => entry.rollEventId && !seen.has(entry.rollEventId)) : [];
      for (const entry of entries) if (entry.rollEventId) seen.add(entry.rollEventId);
      while (seen.size > 256) seen.delete(seen.values().next().value);
      initialized = true;
      if (!combatActive || changed) return;
      for (const entry of fresh.reverse()) if (Date.now() - entry.createdAt < 15000) show(entry);
    }
  };
}
