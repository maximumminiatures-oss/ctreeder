/** Spell-reference popup presentation. Rules and commands are explicit services.
 * No world mutation, visibility, persistence or rules-module imports belong here.
 */
export function renderSpellDetailView(spell, character, options, services) {
  const { scrollIndex = null, readOnly = false, returnToSpellList = false } = options;
  const {
    document, ui, state, getCurrentCharacter,
    getActiveCharacter, getSpellKey, isCharacterSpellFailed, spellLockRemaining,
    canControlCharacter, isCombatActive, restInProgress, performPenance,
    canReceiveHealing, canTouchCharacter, getSpellCastingDc, isCharacterAbleToAct,
    isMagicSuppressed, performMagicGearAction, performSpellCast, appendDamageAwareText,
    characterHasSpellCastingAdvantage, wizardCastingMode,
  } = services;
  ui.spellDetailModal.dataset.returnToSpellList = String(returnToSpellList);
  ui.spellDetailModal.classList.toggle('is-advancement-preview', readOnly);
  const currentCharacter = getCurrentCharacter(character) || getActiveCharacter(state);
  const previousTarget = ui.spellDetailModal.dataset.characterId === currentCharacter?.id && ui.spellDetailModal.dataset.spellKey === getSpellKey(spell)
    ? ui.spellDetailBody.querySelector('select')?.value : null;
  ui.spellDetailModal.dataset.characterId = currentCharacter?.id || '';
  ui.spellDetailModal.dataset.spellKey = getSpellKey(spell);
  const fromScroll = Number.isInteger(scrollIndex);
  const failed = !fromScroll && isCharacterSpellFailed(currentCharacter, spell);
  // Printed reference copy is independent of operational duration/range and effects.
  const printed = spell.rulebook || spell;
  ui.spellDetailTitle.textContent = printed.name.toUpperCase();
  ui.spellDetailTitle.classList.toggle("is-spell-lost", failed);
  ui.spellDetailMeta.textContent = `Tier ${printed.tier}, ${printed.classes.join(", ")}${spell.implementationStatus === 'unfinished' ? ' | Unfinished' : ''}`;
  ui.spellDetailDuration.textContent = printed.duration || "Unknown";
  ui.spellDetailRange.textContent = printed.range || "Unknown";
  ui.spellDetailBody.innerHTML = "";
  const lockRemaining = spellLockRemaining(currentCharacter, getSpellKey(spell));
  if (lockRemaining > 0) {
    const note = document.createElement('p');
    note.textContent = `Mind wound: ${Math.ceil(lockRemaining / (60 * 60 * 1000))} in-game hours remain. A successful rest is also required.`;
    ui.spellDetailBody.append(note);
  }

  if (!readOnly && failed && currentCharacter?.spellPenance?.[getSpellKey(spell)]) {
    const penance = document.createElement('button');
    penance.type = 'button';
    penance.textContent = currentCharacter.spellPenance[getSpellKey(spell)].paid ? 'Penance Paid; Rest Required' : 'Sacrifice 5 Gold';
    penance.disabled = currentCharacter.spellPenance[getSpellKey(spell)].paid || !canControlCharacter(currentCharacter) || isCombatActive() || restInProgress(state);
    penance.addEventListener('click', () => performPenance(currentCharacter, getSpellKey(spell)));
    ui.spellDetailBody.append(penance);
  }

  if (!readOnly && !failed && currentCharacter) {
    const castActions = document.createElement("div");
    castActions.className = "spell-detail-actions";
    let targetPicker = null;
    if (['cure wounds','healing touch'].includes(getSpellKey(spell))) {
      const label = document.createElement('label');
      label.textContent = 'Heal: ';
      targetPicker = document.createElement('select');
      targetPicker.setAttribute('aria-label', spell.name+' target');
      const targets = [...state.characters,...(getSpellKey(spell)==='healing touch'?state.entities.filter(entity=>entity.type==='monster'):[])].filter(target => canReceiveHealing(target) && canTouchCharacter(state, currentCharacter, target));
      for (const target of targets) {
        const option = document.createElement('option');
        option.value = target.id;
        option.textContent = `${target.name}${target.id === currentCharacter.id ? ' (self)' : ''}: ${target.hp}/${target.maxHitPoints??target.maxHp} HP`;
        targetPicker.append(option);
      }
      if (targets.some(target => target.id === previousTarget)) targetPicker.value = previousTarget;
      label.append(targetPicker);
      castActions.append(label);
    }
    const castButton = document.createElement("button");
    castButton.type = "button";
    castButton.className = "spell-cast-button";
    const wand = fromScroll && currentCharacter.gear[scrollIndex]?.magic?.kind === 'wand';
    castButton.textContent = fromScroll ? wand ? 'Use Wand' : 'Read Scroll' : 'Cast';
    castButton.title = `Cast ${spell.name} against DC ${getSpellCastingDc(spell)}`;
    castButton.disabled = !canControlCharacter(currentCharacter) || !isCharacterAbleToAct(currentCharacter) || Boolean(currentCharacter.pendingSpell) ||
      (wand && (currentCharacter.gear[scrollIndex]?.magic?.disabledUntilRest || isMagicSuppressed(currentCharacter.gear[scrollIndex]))) ||
      (getSpellKey(spell) === 'feather fall' && !currentCharacter.pendingFall) ||
      (isCombatActive() && state.combat.actionUsed) || (targetPicker && !targetPicker.options.length);
    castButton.addEventListener("click", () => fromScroll ? performMagicGearAction(wand ? 'read_wand' : 'read_scroll', currentCharacter, scrollIndex, targetPicker?.value) : performSpellCast(currentCharacter, spell, targetPicker?.value));
    castActions.append(castButton);
    ui.spellDetailBody.append(castActions);
  }

  spell.paragraphs.forEach((paragraph) => {
    const item = document.createElement("p");
    item.className = "spell-reference-paragraph";
    if (readOnly || getSpellKey(spell) === 'magic missile') item.textContent = paragraph;
    else appendDamageAwareText(item, paragraph, {
      references: (spell.damage || []).filter((reference) => paragraph.includes(reference.expression) || reference.context.includes(reference.expression)),
      preferDeathLabel: true,
      sourceLabel: spell.name
    });
    ui.spellDetailBody.append(item);
  });
  if (currentCharacter && characterHasSpellCastingAdvantage(currentCharacter, spell)) {
    const advantageNote = document.createElement("p");
    advantageNote.className = "spell-advantage-note";
    advantageNote.textContent = wizardCastingMode(currentCharacter, Number(spell.tier), true).doubleRoll
      ? 'You have advantage on casting this spell.' : 'Advantage and mishap disadvantage cancel: roll normally.';
    ui.spellDetailBody.append(advantageNote);
  }
  ui.spellDetailModal.hidden = false;
}
