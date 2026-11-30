import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const library = JSON.parse(fs.readFileSync(new URL('../../S3_content/spells/tier-2.json', import.meta.url), 'utf8'));
const priestSpells = ['augury', 'bless', 'blind-deafen', 'cleansing-weapon', 'smite', 'zone-of-truth'];
const spell = slug => library.find(entry => entry.slug === slug);

test('six priest entries retain metadata and consistent description paragraphs', () => {
  for (const slug of priestSpells) {
    const entry = spell(slug);
    assert.ok(entry, slug);
    assert.equal(entry.tier, 2);
    assert.ok(entry.classes.includes('priest'));
    assert.equal(entry.description, entry.paragraphs.join('\n\n'));
  }
});

// Operational critical choices and Focus behavior are exercised in priest-tier-two.test.mjs.
// This file checks only the printed reference shown to the player.
test('Blind/Deafen reference describes the lost sense without custom critical rules', () => {
  assert.match(spell('blind-deafen').description, /disadvantage on tasks requiring the lost sense/);
  assert.equal(spell('blind-deafen').rulebook.range, 'Near');
});

test('Zone of Truth reference describes truthful speech', () => {
  assert.match(spell('zone-of-truth').description, /It can’t utter a deliberate lie while within range/);
  assert.equal(spell('zone-of-truth').rulebook.duration, 'Focus');
});

test('Augury, Bless and weapon spell references preserve the printed text', () => {
  assert.match(spell('augury').description, /Ask the GM one question about a specific course of action/);
  assert.match(spell('bless').description, /gains a luck token/);
  assert.match(spell('smite').description, /1d6 damage/);
  assert.match(spell('cleansing-weapon').description, /1d4 damage \(1d6 vs\. undead\)/);
});
