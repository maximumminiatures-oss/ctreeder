# ctreeder.com working instructions

This is `maximumminiatures-oss/ctreeder`, the personal repository for the live
site. Read `docs/DIGITALOCEAN_DEPLOYMENT.md` before production work.

- Local checkout: `C:\SD_game\ShadowSpawner\.source`.
- The server retains `/opt/SD-Dungeon-Generator` for path compatibility, but its
  origin is `https://github.com/maximumminiatures-oss/ctreeder.git`.
- Current portfolio source: `portfolio/`. The older `S3_content/portfolio/`
  must not replace it. Game frontend and tables: `S3_content/`, at `/site/`.
- Keep database contents, saved games, environment secrets, TLS keys, and
  backups outside Git. Never print or upload production `.env` or dumps.
- Preserve Compose project `sd-dungeon-generator` and existing named volumes.
  Changing the project name can attach empty volumes. Never use `down -v` on
  production.
- Native nginx owns ports 80/443. Do not start the Compose nginx service on the
  host or replace the native configuration with the local Docker template.
- Push ctreeder.com work to this personal repository. Group-repository links
  in historical documents are provenance, not deployment targets. Do not use
  legacy AWS deployment scripts for ctreeder.com.
- Preserve unrelated working-tree changes. A Git push alone does not deploy.

## Rules clarification - mandatory for every agent

The user is the authority on Shadowdark interpretation and ShadowSpawner's
intended gameplay. When a rulebook passage, user instruction, interaction between
rules, or intended behavior is unclear, ask the user a specific clarifying
question before implementing the dependent behavior. Do not guess, infer a
convenient rule, or optimize gameplay for efficiency. Continue only independent
work while awaiting the answer. Apply this requirement to delegated agents too.

Performance optimizations may improve computation, rendering, transport, and
loading, but must preserve the world's rules, physical quantities, costs,
constraints, and intentional inconvenience. Never silently exchange physical
coin denominations for equal monetary value. The user's reported example is
700 copper coins occupying six gear slots, not automatically becoming seven
gold coins. Clarify any unresolved coin-payment/exchange or capacity edge cases
before changing those mechanics. A green test suite does not authorize a rule
interpretation; ambiguous expected results must be confirmed with the user.


## UI conventions

Do not use the `JBlack` display font for new interface text unless requested.
Default to `"Times New Roman", Georgia, serif`, matching the GEAR heading.

Read `docs/STYLE_AND_CONSISTENCY.md` before editing player-facing copy or sheet
presentation. Field values use title case (`Warhammer`, one word); messages use
sentence case and lowercase common nouns while preserving proper names and spell
names. Ancestry must appear first in Talents with its mechanics intact. Approved
tooltip prose is narrative, never permission to delete or replace ancestry rules.
Use the supplied rulebook PDF and project decisions before Chicago-style fallback.

Ancestry integration lives in `S3_content/src/ancestry.js`. Keep it connected to
attack synthesis, spellcasting, progression, and ancestry-first sheet rows.
Never deduplicate ancestry against a class talent just because their text/effect
matches. Import-choice resets may replace class selections, not Ancestry/Ambition
bonuses. Imported HP/stat totals already include their starting bonuses; do not
add them again while rendering or normalizing. Run `ancestry.test.mjs` and
`ancestry-runtime.test.mjs` when changing these paths or character-sheet copy.

Background history is assigned once by `backgrounds.js` and saved in
`backgroundDetails`; never reroll it while rendering, normalizing, or loading.
Noble culture/title weights and exact capitalization are user-authored data in
`data/noble-titles.json`. Keep these decorations separate from the class `title`
field and preserve all ancestry/combat mechanics. Legacy Minstrel maps to
Entertainer. Title field hover descriptions are deliberately disabled.
These October 21 background decisions supersede the older Title/Orphan/Minstrel
entries in `Hover Text Review.txt`; do not restore obsolete copy from that file.

For character changes, read `docs/ANCESTRY_REGRESSION_REVIEW.md` and identify the
existing contracts that must stay unchanged. Test import -> normalize -> equip
-> save/load -> render, not just a new button or isolated function. Copy-only
tasks must not change mechanical data. Ask before making an unrequested rule
change; do not solve limited field space by suppressing a talent or bonus.

## Verification

Compact mini-sheet commands inherit their sheet background and body font, with
hover/focus borders only. Weapon arithmetic lives in rich hovers; never remove
ancestry, mastery, or class effects to shorten the row. AC hovers use the same
calculation as AC, without revealing unidentified magic bonuses. Roll History
stays expanded and uses structured `rollCard` metadata while preserving legacy
text and private audiences. Keep compact-presentation and roll-cards tests.

Lighting uses `checkCombatLighting` for local and authoritative commands: no
check outside combat, action plus DC 12 check in combat. Steal starts uncommitted;
only a valid target click rolls/spends the action. Escape before commitment is
free, never a refund for a completed roll. Party theft preserves inventory/raw
mirrors and enchantments; never normalize heroes as native monsters. Run
compact-actions-runtime and thievery-targets tests when changing these paths.

The Buy popup uses one shared catalog in `S3_content/src/shop-catalog.js` for
both UI tabs and authoritative `buy_gear` commands. Keep its legacy supply IDs
stable and do not add a second item list. Core prices, quantities and slots
come from printed rulebook pages 35-37. Coins and gems are deliberately omitted;
both mithral armor variants are included at four times cost and one fewer slot.
Purchases stay in the current tab, use personal coins before Party Assets, and
must not spend XP. Run `shop-catalog.test.mjs` and `shop-runtime.test.mjs`.

Run checks appropriate to the change: `pytest -q --ignore=tests/e2e` for backend
tests and `npm test` for runtime tests. Database fixtures recreate tables, so
tests must use an isolated database and never production. Preview at `/site/`.
Before deployment, verify a protected backup and retain a rollback image.
Afterward, check the changed functionality and service health.

Monster animations may yield while sheet normalization replaces party objects.
Resolve combat participants by stable ID at the attack boundary, not by retained
object identity. Keep `monster-turn-lifecycle.test.mjs`: it verifies real Luck
capture and advancement to the next character after animated pirate/beastman
hits and misses. Do not remove the rebinding or loosen Luck identity validation.

## Local test party

Monster companion labels normalize through `monster-terms.js` (C/L/N expand to
full alignment names; Leather becomes Leather Armor). Preserve stats and item
metadata. `ensureMonsterGear` in `companions.js` is the shared current inventory
for recruitment, stealing, and death loot. An explicit empty inventory must stay
empty; never regenerate stolen gear from the stat block. Native monster attack
totals must not become intrinsic weapon bonuses when loot transfers to a hero.
Run `monster-gear.test.mjs` and `local-test-party.test.mjs` for these boundaries.

Use `http://127.0.0.1:5057/site/?test-party=three` for local gameplay testing
with Shrigark (Goblin Thief), Badzog (Half-Orc Wizard), and Ad (Halfling Fighter).
Their original user-provided exports are stored outside this repository at
`C:\SD_game\.dev\fixtures\shadowspawner\three-characters.json`.
The preview script alone serves this fixture; production has no fixture route.
The opt-in URL loads a fresh party after generation, never into a shared room
or over an existing party. Do not alter the originals to grant test equipment
or spells; make temporary derived copies for specialized tests.

Append `&background-test=one` to preview an orphan raised by an oni, a noble with
a deliberately long decorated name, and an Entertainer. This only changes the
loopback derived fixture, never the original character JSON.

For the current magic-spell work, append `&magic-test=one` to the local test-party
URL. This loopback-only opt-in gives Badzog Detect Magic, Feather Fall and sample
magic gear from a fresh derived copy; the original exports remain unchanged.

For utility-spell testing, append `&utility-test=one` instead. This grants Badzog
Alarm, Floating Disc, Mage Armor, Hold Portal and Sleep, three party rations, a lantern and oil in a
derived copy.

For Tier 2 Wizard testing, append `&tier-two-test=one` instead. Badzog receives
the implemented Tier 2 list at level 4; the derived party receives 60 HP and one
Luck Token each. This loopback-only fixture does not change the original exports.

For Tier 2 priest testing, append `&priest-test=two` instead. The derived Badzog
becomes a level-four priest with the six implemented Tier 2 spells, Light,
Cure Wounds, Holy Weapon, a mace, and a holy symbol. Original character HP and
the stored source exports remain unchanged.

For Tier 3 wizard blast testing, append `&tier-three-test=one` instead. The
derived Badzog receives Fireball, Lightning Bolt, Dispel Magic, Illusion, Web, Silence, Light, and Mage Armor at level five;
the derived party has 80 HP and one Luck Token each. Never change the originals.
`tier-three-spells.js` owns the blast geometry and damage. Fireball's two
initial-critical choices are 8d6 or 13-by-13; Lightning Bolt's are 6d6 or 24
squares. A bolt always extends its full length unless blocked, even when aimed
at a nearby square. Walls/closed doors stop both spells; underpass routes stay
separate. Keep fire treasure/Web hooks, resistance, and authoritative commands
covered when extending these spells. Focus checks never offer critical choices.

Dispel Magic uses `magic-effect-registry.js` to catalog live effects and remove
only the selected source/target. Keep multi-target creature effects independent;
board areas end as a whole. Bless tokens need explicit provenance; ancestry
invisibility and other innate abilities are not dispellable spells. Permanent
magic uses `magic-suppression.js` for ten rounds, retaining mundane equipment
properties and independent mundane locks. Suppressed potions can be wasted;
suppressed wands cannot cast; scroll items are immune (their effects are not).
Preserve original names, raw/save mirrors, expiry, and consumed-item state.
Detect Magic reads this same catalog. Generic `spellEffects` records support
future monster spells, but do not imply that description-only monster spells
are automated. Run the dispel, registry, suppression, feature-suppression, and
wizard-tier-one tests when extending these contracts.

Spell template art is visual only; never derive affected cells or spell rules
from PNG transparency. `spell-template-art.js` maps standard 6x6 Web/Silence and
7x7 Fireball/Magic Circle footprints to the supplied art. Larger critical areas
deliberately retain geometric previews until their artwork strategy is approved.
Web/Silence art is below tokens and fog; Fireball art is a translucent targeting
preview clipped to the actual affected known cells and removed on release/cancel.
Magic Circle uses fixed, source-owned Focus areas managed by `magic-circle.js`.
Preserve the artist's existing `mqgic-circle.png` filename.
Run `spell-template-art`, `tier-three-ui`, `area-spells`, and renderer tests.

Illusion owns one or two independent projections under one DC13 INT Focus in
`illusion.js`. Initial criticals allow two independent choices, including
duplicates; later Focus twenties never add projections. Successful attacks,
physical monster contact, or successful WIS inspection dismiss only that
projection, without corpses, loot, dying, regeneration or real damage. Creature
projections use party slots but never supplies, watches, gear actions or XP.
Behemoth artwork is centered on its 3x3 footprint; floor/pit areas use top-left
bounds. Floor cover supplies source-tagged stealth only inside; leaving rolls
normal DEX stealth (thief advantage). False pits only affect grounded monster
navigation, never real floor topology. Keep routes, fog and real pit/trap effects
independent. Run all `illusion*.test.mjs` tests when changing these contracts.

In multiplayer, other players see the apparent illusion creature/floor/pit, not
casting or Focus feedback identifying it as Illusion. Caster-only feedback uses
`privateCharacterId`; retain that audience through history, activity, Luck, room
polls and command receipts. Host status is not an exception to caster ownership.
Do not hide the apparent artwork or add player morale rolls. All party characters,
including recruited monsters, are excluded from both ordinary and Illusion morale.
This is presentation privacy within the existing shared-state model, not an
anti-cheat guarantee against inspecting mechanical client snapshots.

Tier 2 priest mechanics belong in `priest-tier-two.js`: DC 12 WIS checks,
source-tracked blindness/deafness, initial-casting critical choices only, and
ordinary Focus failure ending the effect without losing the spell. A Focus
natural one still requires priest penance and successful rest. Cleansing Weapon
and Smite deal radiant damage, never fire; keep radiant bonus dice separate from
elemental resistance and fire-trigger hooks, including Luck replay.

Zone of Truth only targets a language-sharing monster outside combat. One
question is available after initial targeting and after each successful round
of Focus, not after damage/distraction checks. Closing questions preserves
Focus and must not block movement or other actions. Divination reads current
uncollected treasure and living monsters; Augury is a health-adjusted encounter
heuristic with stated limitations, not a simulated promise of safety.

`stealth-awareness.js` owns thief proximity checks: geometry-aware circular
six-square entry restriction, three-square outside-combat reveal, and deaf-only
nearby observers granting success. Deaf observers do not trigger either
restriction. Ordinary stealth changes must not delete invisibility. Run the
priest-tier-two, priest-tier-two-runtime, divination, stealth-awareness,
stealth-awareness-runtime, and blindness-support tests when changing these contracts.

Append `&initial-choices=one` to test the fresh-import spell/mastery/Grit pickers
with the same local fixture, without contacting ShadowDarklings. This flag also
uses a derived copy and never changes the original fixture or production imports.

For higher-mishap previews, append `&mishap-test=shred` or `&mishap-test=balance`
to the loopback-only three-character URL. Shred grows naturally on the ten-second
exploration clock; Balance opens the sacrifice picker on the derived wizard.

Append `&pit-test=one` to the loopback three-character URL for a small pit/rescue
test room. It gives the derived party 40 HP, rope, a trapped ally, an adjacent
monster and an undiscovered pit trap. The original fixture is unchanged.

Append `&underpass-test=one` for two independent crossing routes, connected by
stairs and an upper loop. Badzog starts below; Shrigark starts above. Lower
tokens use 50% opacity. Route IDs are saved and used by authoritative movement,
visibility, targeting and occupancy; do not flatten their coordinates.

November 8 Tier 3 utility rules are recorded in `docs/SPELL_COVERAGE.md`.
`wizard-tier-three-utility.js` dispatches Animate Dead, Fly, Gaseous Form, Magic
Circle, Protection From Energy, and Speak With Dead. Fabricate and Sending have
`implementationStatus: unfinished`; exclude these from all advancement choices
and reject casting rather than reporting a generic success. Tier 3 is not yet
complete. Keep critical choices initial-only, source-owned Focus cleanup,
route-aware targeting, typed damage, and actual authoritative-command tests.

Animated undead have their own turns immediately after the caster, even if the
caster is asleep, dying, dead, or removed. This November 9 decision supersedes
the earlier shared-turn resource snapshots; do not restore that old behavior.
Keep caster ownership on the server, including reassignment of the caster;
temporary summons cannot be imported or saved independently. Grave-dust expiry
must drop every carried item without creating extra equipment. Animation takes
only gear still left with the corpse, never its catalog's generated starting gear.
Skeletons equip as fighters; naked skeletons have AC 10, Claw +1 for one damage.
Zombies cannot equip. Both keep their caster's color and cannot wake, stealth,
pick locks, or search. Floating Disc retains its existing shared caster action.

Gaseous Form prevents direct targeting, not area effects; those halve damage.
Do not replace it with incorporeal movement through solid walls. Web immunity,
ordinary closed-door gaps, tinted cloud artwork, sensing without emitting light,
and falling on flight expiry/dispel must remain connected. Magic Circle traps
matching creatures on either side of its fixed boundary and uses broad tags,
not humanoid/species guesses. Damage tags and treasure-element tables are
separate concepts; expanding damage types must not change random item weights.

Use `?test-party=three&tier-three-utility-test=one` for a loopback-only derived
level-five wizard fixture with these spells and adjacent humanoid corpses. Its
80 HP and Luck Tokens are test-only; original exports remain unchanged.

Detect Thoughts shares the authored weighted vocabulary in `dead-dialogue.js`
with Speak With Dead. Each of its first three insight messages has a 50% chance
to use one of the six unrelated-thought patterns instead. This is dialogue, not
a delay or cancellation of round-two bonuses or the once-per-casting Luck Token.
Damage/distraction Focus checks do not generate extra thoughts. Keep the shared
weights, dynamic plurals, and `detect-thoughts-dialogue` regression tests.

November 9 party-system revisions: only future fresh ShadowDarklings imports
roll native ShadowSpawner talents (including the human Ambitious extra roll).
Use the canonical class schema and original rolled stats, not imported talent
descriptions as mechanical rules. Existing saved/loaded characters must not be
rerolled or mechanically migrated. Ambitious displays its actual result first
with the human explanation in its hover; do not duplicate that result below.
Spellcasting advantage is scoped to the exact chosen spell, never all spells.

`monster-attacks.js` preserves attack counts; `monster-ai.js` owns Intelligence
priorities and cover planning. A multiattack shares one movement budget and only
repositions between attacks when no adjacent conscious target remains. Preserve
blind remembered-square behavior, route separation, and stable-ID Luck capture.
Monster HP, attacks and damage are read-only text, not disabled manual controls.

`dungeon-descent.js` owns bidirectional floor travel. Inactive `dungeonFloors`
snapshots contain exact board state and fog with run-length-encoded `tileRuns`,
never recursive history or copies of the party. Root state holds the active
floor and travelling party/timers. Revisited floors are restored, not regenerated;
newly visited floors must have safe arrivals. Multiplayer travel requires group
consensus and keeps each member's private fog in server-owned per-floor memories.
Do not replace these with one shared explored map or clear floor history on save.
Shopping is level-one-only; sanctuary rest remains valid at later start rooms.
Arrival wandering checks run per room with at most forty living floor monsters.
The two-hundred-feature cleanup removes oldest disposable remains, never doors,
stairs, traps, treasure or dropped equipment. Keep floor-history, descent,
connectivity and group-action runtime tests when changing these paths.
New downstairs use the farthest viable room with safe space for the party beside
the stair. Before imports, reserve sixteen arrivals; later generation knows the
actual party size. Do not relocate a previously visited stair. Floor-local Focus
target/area IDs must never bind to reused IDs on another floor. Keep carried
party effects and creature-illusion Focus links intact without transporting fixed
floor/pit illusions. Travel preparation and rendering failures must restore the
previous state, clocks, rule tables, history and view rather than half-commit.


## Local unused-asset archive - never publish
The user requested unused assets and Clip Studio masters be kept at
C:\SD_game\ShadowSpawner\unused-assets (outside this Git checkout).
Never add, copy, upload, or deploy that folder during future pushes/releases.
docs/runtime-assets-inventory.json records original paths, hashes, references,
and archive locations. Keep dynamic asset families and authored gameplay data
intact. Restore an individual archived image only when implementing an explicit
feature that uses it, updating the inventory and validating its actual loader.
Do not place the archive inside S3_content or a deployment/build context.

## Water and shared autosave contracts (November 19, 2026)

Water habitat lists are user-authored in `S3_content/data/water-habitats.json`.
Regenerate its browser copy with `node scripts/build-water-habitats.mjs`; never
infer flooded-level eligibility from swim speed alone. Authored water may exceed
its target; only completely flooded high-water rooms restrict encounters.
Ceiling movement is committed only on successful movement from a wall. Queries
must stay read-only. Free drops and expiry use the same landing/shunt rules.
Keep movement already spent independent of a changing movement budget.
Physical and elemental damage components must remain separate: Fire Dragon rend
is physical, Fire Elemental touch is fire. Water never extinguishes held torches.
Conjured creatures start without loot. Their bodies expire; real acquired items
remain. Animate Dead's pre-existing physical corpse inventory is not conjured.
Shared autosaves count only successful host-commanded steps. Restore creates a
new room and remaps ownership/private exploration; never rewind or leave the
source room as a side effect. Room metadata is server-authored, not client input.

Water artwork uses the original explicit water-c/water-nn/water-nw asset IDs and
native edge offsets. Grow center regions before assigning edges/corners; omit
shore edges against basic walls. Generated paint rectangles cannot overlap other
water or authored water art. Legacy artwork repair must not change the saved
water mask or exploration. During water animation, pass freshly computed light
polygons to rendering in the same frame; never reuse them across changed visual
positions. Preserve proper party names in Detect Thoughts, with ordinary monster
labels remaining lowercase.

Exact light geometry may be reused across visibility passes only when the numeric
origin, radius and ordered blocking segments are identical. The memo is bounded
per world (32 entries; 512 KiB estimated storage), independent of permanent fog.
Never cache viewer permission, creature visibility, stealth, exploration updates,
or encounter checks as a substitute for recomputing them after each actual move.
Use computeLightPolygon(...,{cache:false}) as the exact comparison path for any
changes to blockers. Keep source, door, pillar, wall, route and eviction tests.


Generated ordinary equipment treasure stores a whole-pile GP value on the floor,
and a per-unit value in gear. Keep these synchronized whenever generation or
magic allocation changes a pile price. Repair legacy generated bundles on pickup;
never reprice dropped equipment from its floor entity value or reprice magic.
Do not alter quantity, physical coins, floor budget or sale XP as part of a value
bookkeeping fix. Keep the pickup/save/drop/repick/sale conservation regression.
Character-card fingerprints exclude movement coordinates in both the current
character and its normalized raw mirror; keep room/route context and all sheet
mechanics in the fingerprint. Exploration-completion caches key exact required
geometry and immutable partial coverage. Bounds may reject completion, never
certify it: matching extents still require exact polygon difference, including
small interior holes. Preserve the former ray arithmetic as an exact test oracle.

The vendored polygon clipper has finite predecessor/successor traversal guards.
Consumed-neighbor cycles were reproduced from a real organic-map merge and
otherwise hang synchronously forever. Keep the 44-vertex cycle fixture and its
bounded-child regression. A failed merge must retain exact original pieces;
never erase fog memory, round boundaries or claim full coverage on failure.

Exact-piece compaction indexes immutable polygons and reuses their orientation
and structural signatures. Never mutate rings in place: replace partial shapes.
This avoids reserializing all old contour coordinates on every water frame.

A 512-point compaction-budget experiment was rejected: it sped up movement but
quadrupled retained fog data at 100 moves, worsening save/transport stability.
Do not restore that tradeoff without resolving permanent exploration semantics
and validating payload size. Normal exact compaction is still attempted; only
actual geometry failures retain exact pieces.

The clipper also indexes coincident-endpoint consumption candidates for degree
16 and above, retaining original outer/inner candidate order and conditions.
`consume()` does not mutate endpoint event-list identities. Keep the dense-fan
and shared-corner golden cases; changing event ordering can change geometry.


## Confirmed exploration and treasure policies (November 19, 2026)
Permanent exploration uses actual world/grid positions, including logical viewers
for unattended lights. Cosmetic movement positions affect current light only.
Never promote visual-only visible cells or door sides into permanent memory.
Organic completion excludes opaque artwork just like inner walls. Native alpha=0
contours are generated by scripts/build-organic-exploration.py (Pillow + Node),
with artwork-edge and declared walkable-center reachability. Rebuild data when
organic images change; preserve exact mask, pose and tiny-unseen-gap tests.
Starting floor wealth includes all recoverable monster equipment, special gold,
and generated caches. Minimum is 4000 GP times level, expected mean 4400 GP times
level, maximum 6000 GP times level. At least 80% of GP value comes from named
treasure-table results, coins or magic. Approximately 90% of GP value is challenged
by a real carried inventory, trap, search concealment, or verified secret-only room.
Table-result values may rescale; ordinary equipment keeps printed prices and magic
prices remain fixed. Preserve physical coin denominations and quantities on transfer.
Generated monster rewards exist at generation and transfer through stealing/charm/
death, never regenerate on death. Runtime wandering rewards and old saves are separate.
Never refill spent floors or rerun the generation allocator when loading a save.

Confirmed magic valuation (November 20): starting-wealth budgets count the highest
possible sale value. An unidentified 80 GP potion that can sell for 100 GP counts
as 100 GP; a more valuable item may be identified first. Already identified items
use their current sale value. Use highestMagicSaleValue for both allocation and
audit; preserve item prices, identification, quantities and existing sale mechanics.


## Versioned delivery (November 20, 2026)
Read docs/FRONTEND_DELIVERY.md before publishing frontend changes. Build from a
stable reviewed checkout, verify all snapshot hashes, smoke the direct release
URL, then activate. .frontend-build is generated and excluded from Git/Docker.
Never prune old releases/art groups automatically or overwrite immutable URLs.
Do not publish unused-assets or private state. Keep API/session caching private.
Delivery changes must not alter rules, physical currency or JSON game data.
The production delivery-only rollout wrapped the existing 4330375 game; it did
not publish the large local gameplay batch. Do not confuse those source states.

Nginx delivery regression: exact `/site/` uses root + try_files, not a file alias
on a trailing-slash URI. The latter passed nginx -t but produced HTTP 500 from
index.htmlindex.html concatenation. Validate the exact entry on a loopback canary
and public browser smoke; testing only a direct frozen snapshot is insufficient.

## Lossless private exploration hotfix (November 20, 2026)
private-visibility.js/private_visibility.py compress only private room I/O. Keep
wire/decoded limits synchronized (1 MiB / 5 MiB) and retain all schema/complexity
checks. Never round, discard or simplify exploration to fit transport. Legacy
clients remain raw; encoded responses require explicit negotiation. Preserve
private write ordering, floor guards, canonical persistence and guest isolation.
The narrow publication checkout is in the audit artifacts release-source worktree;
the broad gameplay workspace is intentionally not reset/stashed/replaced. Its
local main branch may remain behind the published hotfix while changes are dirty.

## Complete publication authorized after the hotfix
The user subsequently requested all pending work be pushed and published. The
full release includes the formerly local gameplay, renderer, water, autosave
and treasure changes. Earlier narrow-release notes describe dd030e4 and its
predecessor only. Private files and the unused-asset archive remain excluded.


## Printed spell reference copy (November 30, 2026)
The user explicitly requires the full displayed spell entry, including Duration
and Range, to match the PDF even when implemented rules differ. Keep prose and
`rulebook` presentation metadata in spells/tier-*.json faithful to the reviewed
PDF. Never rewrite them into house-rule or implementation instructions.
Top-level operational fields and spell handlers remain independent. Use
scripts/sync_spell_descriptions.py and the source fingerprint manifest; preserve
IDs, eligibility, casting, criticals, targeting, Focus, duration and damage rules
when editing copy. See docs/SPELL_COVERAGE.md for source and aliases.

## Deployment storage maintenance (November 30, 2026)

The user requires storage checks and cleanup as part of every live-site update.
The server is the DigitalOcean Droplet `ctr-portfolio-sd` at 157.230.143.58,
hosting both ctreeder.com and ShadowSpawner. Check filesystem free space before
and after deployment; inspect Docker build cache, images and logs separately.
Run `bash scripts/maintain_host_storage.sh --clean-build-cache` after a successful
deployment. It removes only unused build cache and retains a 1 GB cache target.
Keep all running containers, tagged rollback images, database/Redis volumes,
production secrets, protected backups and immutable frontend releases untouched.
Never use system/image/volume prune as a substitute. If disk remains >=85% or
free space is below 4 GiB, report the remaining consumers and arrange verified
off-host archival before deleting any rollback image or backup. Cache is
regenerable; private data and rollback history are not cache.
Do not upload database dumps, saves, credentials or unreviewed historical images
to the public GitHub repository or public registries. Review image contents and
choose registry visibility before introducing off-host image storage.
