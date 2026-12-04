import {nativeHealingSpellNames} from '../../S3_content/src/native-healing.js';
import {suppressesVampireSpellcasting} from '../../S3_content/src/supernatural-traits.js';
import {protectionName} from '../../S3_content/src/faith-spells.js';
import {forgottenSpells} from '../../S3_content/src/arcane-effects.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { beginLevelUp, resolveAdvancement, initializeImportChoices, GRIT_DESCRIPTIONS } from '../../S3_content/src/class-progression.js';
import { normalizeCharacterState } from '../../S3_content/src/characters.js';
import { fieldLore } from '../../S3_content/src/sheet-field-lore.js';
import { sheetLore } from '../../S3_content/src/sheet-lore.js';
import { formatFieldName } from '../../S3_content/src/ui-text.js';
import { ancestryTalents, isRepresentedAncestryBonus } from '../../S3_content/src/ancestry.js';
import { selectedSpellCastingAdvantage } from '../../S3_content/src/wizard-mishaps.js';

const source = fs.readFileSync(new URL('../../S3_content/src/main.js', import.meta.url), 'utf8');
const spells = [1, 2, 3, 4, 5].flatMap(tier => JSON.parse(fs.readFileSync(new URL(`../../S3_content/spells/tier-${tier}.json`, import.meta.url))));

function sheet() {
  const dom = new JSDOM(), opened = [];
  const context = vm.createContext({ document: dom.window.document, Node: dom.window.Node, fieldLore, sheetLore, formatFieldName, ancestryTalents, isRepresentedAncestryBonus, selectedSpellCastingAdvantage, GRIT_DESCRIPTIONS, nativeHealingSpellNames,suppressesVampireSpellcasting,protectionName,forgottenSpells,
    isCombatActive: () => false, state:{combat:{active:false,actionUsed:false}},
    isSpellCheckText: text => /priest.*1d20/i.test(text),
    findSpellRecord: name => spells.find(spell => spell.name.toLowerCase() === name.toLowerCase()),
    getSpellKey: name => String(typeof name === 'string' ? name : name.name).toLowerCase(),
    isCharacterSpellFailed: (character, name) => character?.failedSpells?.includes(name), ensureSpellLibraryLoaded: async () => {},
    OFFENSIVE_SPELLS: new Set(), renderSpellDetail: (spell, character) => opened.push({ spell, character }),
    setStatus: message => assert.fail(message) });
  // Exercise the private production functions without adding test exports or booting the game.
  for (const [name, next] of [['getCharacterKnownSpellNames','shouldSuppressTalentLine'],['buildTalentSpellLines', 'getCharacterGearSlots'], ['createSpellButton', 'createSpellSummaryLine'],
    ['createSpellSummaryLine', 'createSdField'], ['createSdField', 'buildSheetLines'], ['buildSheetLines', 'createSdPanel'],
    ['updateTruncatedSheetTitles', 'reorderCharacterGear'], ['talentHoverText', 'createAncestryTalentRows'], ['createAncestryTalentRows', 'renderCharacterDetail']]) {
    const start = source.indexOf(`function ${name}(`), end = source.indexOf(`\nfunction ${next}(`, start);
    assert.ok(start >= 0 && end > start, `production function ${name} is available`);
    vm.runInContext(source.slice(start, end), context);
  }
  return { dom, opened, context, document: dom.window.document };
}

function rows(document, count = 8) {
  return Array.from({ length: count }, (_, index) => {
    const row = document.createElement('span'); row.textContent = `Talent ${index + 1}`; return row;
  });
}

for (const className of ['Wizard', 'Priest']) test(`${className} level-two spell stays visible and clickable after eight talents without adding sheet rows`, async () => {
  const { dom, opened, context, document } = sheet();
  try {
    const picked = className === 'Wizard' ? 'Magic Missile' : 'Holy Weapon';
    const character = { id: 'caster', name: 'Caster', className, level: 1, XP: 10, hp: 5, maxHitPoints: 5,
      stats: { CON: 10, INT: 12, WIS: 12 }, bonuses: [], levels: [], gear: [],
      spellsKnown: className === 'Wizard' ? 'Sleep, Alarm' : 'Turn Undead, Light, Cure Wounds' };
    const event = beginLevelUp(character, { random: () => .5 });
    assert.equal(event.tasks.filter(task => task.type === 'spell').length, className === 'Wizard' ? 2 : 1);
    resolveAdvancement(character, event.id, event.tasks[0].id, picked, { spells });
    const state = { characters: [character] }; normalizeCharacterState(state);
    const caster = state.characters[0];
    const summary = context.buildTalentSpellLines(caster).find(line => line.startsWith('Spells:'));
    const block = context.createTalentsContent(rows(document), summary, 'Languages: Common', caster);
    document.body.append(block);
    assert.equal(block.querySelectorAll('.sd-talents-list > div').length, 8);
    assert.equal(block.lastElementChild.className, 'sd-sheet-languages');
    assert.equal(block.lastElementChild.textContent, 'Languages: Common');
    assert.equal(block.querySelector('[style*="auto"]'), null);
    assert.equal(block.querySelector('.sd-line-prefix').title, fieldLore('Spells', className));
    const buttons = [...block.querySelectorAll('.spell-link-button')];
    const names = caster.spellsKnown.split(', ').sort((a, b) => a.localeCompare(b));
    assert.deepEqual(buttons.map(button => button.textContent), names);
    const button = buttons.find(button => button.textContent === picked);
    assert.ok(button && button.tagName === 'A');
    assert.equal(block.querySelector('.sd-spell-summary-line button'), null);
    button.click(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(opened.length, 1); assert.equal(opened[0].spell.name, picked); assert.equal(opened[0].character.id, caster.id);
  } finally { dom.window.close(); }
});

test('spell summaries merge duplicate tiers and names, sorting numeric tiers then spell names', () => {
  const { dom, context } = sheet();
  try {
    const summary = context.createSpellSummaryLine('Spells: (Tier 3): Fireball; (Tier 1): Sleep, Alarm; (Tier 2): Web; (Tier 1): Magic Missile, alarm', {});
    assert.deepEqual([...summary.querySelectorAll('.sd-spell-tier-label')].map(node => node.textContent), ['Tier 1', 'Tier 2', 'Tier 3']);
    assert.deepEqual([...summary.querySelectorAll('.spell-link-button')].map(node => node.textContent), ['Alarm', 'Magic Missile', 'Sleep', 'Web', 'Fireball']);
    assert.equal(summary.querySelectorAll('.sd-spell-tier').length, 3);
    assert.equal(summary.querySelectorAll('.sd-spell-names').length, 3);
    assert.equal(summary.querySelectorAll('button').length, 0);
  } finally { dom.window.close(); }
});

test('failed spell links are gray-marked but still open their descriptions, never target immediately', async () => {
  const { dom, context, opened } = sheet();
  try {
    context.OFFENSIVE_SPELLS.add('magic missile');
    const summary = context.createSpellSummaryLine('Spells: (Tier 1): Magic Missile', { failedSpells: ['Magic Missile'] });
    const link = summary.querySelector('a');
    assert.ok(link.classList.contains('is-spell-lost'));
    link.click(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(opened[0].spell.name, 'Magic Missile');
  } finally { dom.window.close(); }
});

test('talent-only and attack blocks retain their original fixed rows and overflow tooltip behavior', () => {
  const { dom, context, document } = sheet();
  try {
    const block = context.buildSheetLines(rows(document, 10), 8);
    assert.equal(block.children.length, 8); assert.equal(block.querySelector('.sd-sheet-spells'), null);
    assert.equal(block.style.gridTemplateRows, '');
    assert.equal(block.lastElementChild.dataset.fullText, 'Talent 8\nTalent 9\nTalent 10');
    const empty = context.buildSheetLines([], 7); assert.equal(empty.children.length, 7);
    const none = context.buildSheetLines([context.createSpellSummaryLine('Spells: None', {})], 8);
    assert.equal(none.querySelector('.sd-sheet-spells'), null); assert.equal(none.children.length, 8);
  } finally { dom.window.close(); }
});

test('reviewed Name tooltip stays removed, AC heading keeps field help, and coin help survives truncation checks', () => {
  const { dom, context, document } = sheet();
  try {
    const name = context.createSdField('Name', 'Badzog', 'sd-name-box');
    const value = name.querySelector('.sd-sheet-value');
    Object.defineProperty(value, 'scrollWidth', { value: 100 });
    Object.defineProperty(value, 'clientWidth', { value: 1 });
    const ac = context.createSdField('AC', 14);ac.title = 'Armor: leather. Shield: none.';
    const title = context.createSdField('Title', 'Shaman', 'sd-title-box');
    const titleValue = title.querySelector('.sd-sheet-value');
    Object.defineProperty(titleValue, 'scrollWidth', { value: 100 });
    Object.defineProperty(titleValue, 'clientWidth', { value: 1 });
    const coins = document.createElement('div');coins.className = 'sd-free-carry-text';
    coins.dataset.forceTooltip = 'true';coins.dataset.fullText = fieldLore('Coins');
    document.body.append(name, ac, coins, title);
    context.updateTruncatedSheetTitles(document.body);
    assert.equal(name.hasAttribute('title'), false);assert.equal(value.hasAttribute('title'), false);
    assert.equal(ac.querySelector('h3').title, 'Armor Class. How hard are you to hit?');
    assert.equal(ac.title, 'Armor: leather. Shield: none.');
    assert.equal(coins.title, fieldLore('Coins'));
    assert.equal(title.hasAttribute('title'), false); assert.equal(titleValue.hasAttribute('title'), false);
    assert.equal(title.querySelector('h3').hasAttribute('title'), false);
  } finally { dom.window.close(); }
});

test('ancestry mechanics are visible first even when an export omits ancestry bonus records', () => {
  const { dom, context, document } = sheet();
  try {
    for (const [ancestry, trait] of [['Half-Orc', 'Mighty'], ['Dwarf', 'Stout'], ['Elf', 'Farsight'],
      ['Goblin', 'Keen Senses'], ['Halfling', 'Stealthy'], ['Human', 'Ambitious']]) {
      const character = { ancestry, className: 'Priest', bonuses: [], levels: [], languages: 'Common' };
      const ancestryRows = context.createAncestryTalentRows(character);
      const classTalent = document.createElement('span'); classTalent.textContent = '+1 to hit with ranged';
      const block = context.createTalentsContent([...ancestryRows, classTalent], 'Spells: (Tier 1): Cure Wounds, Light', 'Languages: Common', character);
      const lines = [...block.querySelectorAll('.sd-talents-list > div')];
      assert.ok(lines[0].querySelector(`[data-ancestry-talent="${trait}"]`), ancestry);
      assert.equal(lines[1].textContent, '+1 to hit with ranged');
      assert.equal(block.lastElementChild.textContent, 'Languages: Common');
    }
    assert.match(source, /talentRows\.unshift\(\.\.\.createAncestryTalentRows\(character\.impersonation \|\| character\)\)/);
  } finally { dom.window.close(); }
});

test('identity fields use field capitalization without recasing character names', () => {
  const { dom, context } = sheet();
  try {
    for (const [label, value, expected] of [['Ancestry', 'half-orc', 'Half-Orc'], ['Class', 'priest', 'Priest'],
      ['Background', 'orphaned', 'Orphaned'], ['Name', 'McDor', 'McDor'], ['Deity', 'Saint Terrangis', 'Saint Terragnis']]) {
      assert.equal(context.createSdField(label, value).querySelector('.sd-sheet-value').textContent, expected);
    }
  } finally { dom.window.close(); }
});

test('inherited spell advantage remains mechanical even when its display is folded into Ambitious', () => {
  const { dom, context } = sheet();
  try {
    context.getRemappedMagicMissileAdvantageSpell = () => '';
    context.normalizeSpellLookupKey = value => String(value).toLowerCase();
    const start = source.indexOf('function characterHasSpellCastingAdvantage(');
    const end = source.indexOf('\nfunction refreshOpenCharacterSheet(', start);
    vm.runInContext(source.slice(start, end), context);
    const character = { ancestry: 'Human', bonuses: [{ sourceType: 'Ambition', name: 'AdvOnCastOneSpell',
      bonusName: 'AdvOnCastOneSpell', bonusTo: 'Sleep' }], levels: [] };
    assert.equal(context.characterHasSpellCastingAdvantage(character, 'Sleep'), true);
    assert.equal(context.characterHasSpellCastingAdvantage(character, 'Cure Wounds'), false);
  } finally { dom.window.close(); }
});

test('talent hovers use the approved mechanics and source wording', () => {
  const { dom, context } = sheet();
  try {
    const fighter = { className: 'Fighter', level: 1 };
    assert.equal(context.talentHoverText(fighter, 'Armor mastery: +1 AC with Light'), 'Fighter Level 1: +1 to the chosen armor type.');
    assert.equal(context.talentHoverText(fighter, 'Grit: Strength'), 'Fighter 1: Gain advantage on physical feats of strength.');
    assert.equal(context.talentHoverText(fighter, 'Longsword mastery'), '+1 to hit and +1 to damage with any longsword.');
    assert.equal(context.talentHoverText({ className: 'Priest' }, 'Priest spell, 1d20+[wis mod] DC = 10 + Tier.'), 'Priest 1');
    const row = context.createAncestryTalentRows({ ancestry: 'Human', bonuses: [] })[0];
    assert.equal(row.title, 'Humans gain an extra talent at 1st level.');
    const spell = context.createSpellButton('Shield Of Faith');
    assert.equal(spell.textContent, 'Shield of Faith');
  } finally { dom.window.close(); }
});

test('fresh human Ambitious outcome is first and resolved priest talents have no duplicate generic rows', () => {
  const { dom, context } = sheet();
  try {
    const character = { ancestry: 'Human', className: 'Priest', level: 1, stats: { STR: 15, DEX: 12 }, hp: 4, maxHitPoints: 4,
      levels: [{ level: 1, talentRolledName: 'PriestSpellcasting', talentRolledDesc: '+1 to priest spellcasting checks' }],
      ambitionTalentLevel: { level: 1, talentRolledName: 'Plus1ToHit', talentRolledDesc: '+1 melee or ranged attacks' }, bonuses: [] };
    initializeImportChoices(character, { random: (() => { const values = [.5,.5,.2,.2]; let index = 0; return () => values[index++] ?? .2; })() });
    const ancestry = context.createAncestryTalentRows(character);
    assert.equal(ancestry[0].textContent, 'Ambitious: +1 to melee attacks.');
    const lines = context.buildTalentSpellLines(character).filter(line => /^Priest 1:/i.test(line));
    assert.deepEqual(Array.from(lines), ['Priest 1: +1 to priest spellcasting checks']);
    const before = JSON.stringify(character); context.buildTalentSpellLines(character); context.createAncestryTalentRows(character);
    assert.equal(JSON.stringify(character), before, 'presentation must not mutate loaded mechanics');
  } finally { dom.window.close(); }
});
