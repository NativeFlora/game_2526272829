# dunge.io

Daily dungeon autobattler (the daily delve). Each UTC day seeds three classes to pick from, base stats, a shop (10 of 140 items, 10 of 140 skills, prices +/-30%), five rooms and a named room-5 boss.

- Start with 120 gold / 40 XP. Items (15-90g) and skills (6-36xp) are expensive and strong: a run affords a couple.
- Classes, each with one big ability: Knight (40% less damage, +2 MP per hit taken), Rogue (4x first hit per room and after each kill), Mage (half-cost spells, 2 casts a turn), Cleric (3% HP regen per turn, 15% per kill), Ranger (volley at every foe at the start and every 3rd turn), Berserker (+2 ATK per hit, double strikes below half HP), Monk (every attack strikes twice), Warlock (30% siphon, +1 stack on every status). The title shows the day's three with their stat spreads and ability tooltips; pick one. Plus 25 more (Druid, Paladin, Necromancer, Bard, Alchemist, Shaman, Samurai, Gladiator, Witch, Templar, Pyromancer, Cryomancer, Pirate, Valkyrie, Fallen Angel, Goblin Deserter, Plague Doctor, Clockwork Knight, Vampire, Ghost, Lich, Merchant, Scholar, Dragonborn, Jester); each day offers 3 of the 33. The Lich is fragile but, once per run, can rise again after dying in the daily rooms: back to the first shop with its gear, levels and leftover gold and xp (no new gold or xp), and only the last life scores. `npm run classes` compares every class on the same random shopper; `npm run skilled` does the same with a competent player that tests its shop, stranger and reward options on practice dungeons of the same theme before picking (`STYLE=magic|steel|affliction` for a build style).
- Each boss sets its dungeon's roster: the Lich brings hordes of weak undead (more, weaker foes), the Dragon few fierce drakes (fewer, stronger), the Goblin King goblins and orcs, and so on (`THEMES` in data.ts).
- Barrier: each source (a spell, item or ability) tops your barrier up to its own value; the same source never stacks with itself, different sources do.
- MP is a barrier against magic: magic damage drains 2 MP per point before it reaches HP. Heroes have no RES (foes still do); every RES bonus became 2 MP.
- Levels: the button next to your hero buys the next level with XP any time outside battle once you have cleared room 1 (room 1 is always fought at level 1; level L costs 10*L: 20, 30, 40...). Level 2 gives about +20 HP, +13 MP, +4 ATK, +3 DEF, +4 MAG, +2 SPD (and twice the MP: RES became MP), and each later level gives 25% more. Each class levels its own way: stats its class bonus raises grow 35% faster, stats it lowers 35% slower. Max level 41. Takes effect from the next room. Random builds treat a level as one more thing to buy.
- Crit, Evade and Double are +ratings that lower a turn counter from 7: +1 = every 6th, +5 = every 2nd, then it flips negative (+6 = -2: two in a row, then one miss).
- HP does not refill between rooms; the Rest stat restores that much HP after each cleared room. MP refills fully between rooms.
- Turn order (SPD): battles run in rounds and you act once a round. Each foe is compared with you alone: every full 10 SPD it has over you gives it one more action a round (8 vs 28: three), and every full 10 you have over it makes it wait a round longer. Within 10 you go one for one, the faster side first.
- Each hero turn: cast the next affordable spell in the rotation, then make a weapon attack. Freeze/Blind leave a foe immune to both for 2 turns (bosses 3). Reflected damage (thorns, mirror, bash) is capped at 6% of the foe's max HP per hit.
- Interactions: items and skills apply statuses to foes (Burn, Chill, Shock, Poison, Bleed, Wet, Oil, Mark) that react with each other (Explosion, Steam, Thaw, Freeze, Conduct, Toxic smoke, Shatter). Mods also fire on triggers (battle start, each turn, hit, crit, cast, kill, hurt, block, dodge, reaction, low HP, room clear), include pets that act every turn (bites, but also -DEF/-ATK/-SPD/-RES on a foe, pushing its turn back, honey heals, bubbles, cures), and keystones that bend rules (Piggy Bank, Glass Sword, Hourglass, Prism, Contagion Jar...). The shop marks items that combo with your build.
- Each room is one deterministic JRPG-style autobattle. No chance anywhere in combat.
- The starting shop is the only full shop and closes once you enter room 1. After each cleared room pick a free loot item, a purse of gold+XP, or a full heal, then meet one of 30 NPCs (trader, teacher, nurse, smith, archmage, altar, pawnbroker, enchanter...) who sell items, skills, heals, upgrades, spells, effects and pets. The stop before the boss is always Mumble's shop: a cornered market with some shelves at +50%. Shopkeepers talk in Jump King-style bubbles.
- Kill the room-5 boss to conquer the day, then finish or continue into infinite mode. Past room 5, foe HP and damage grow 24% a room (strong builds grow about 14%), with rising armour, elites and traits, and foe speed climbing quadratically (+0.3 x rooms-past-5 squared) to match the fastest builds, so every run ends eventually. Retire at any NPC to bank your score.
- Score sums rooms, bosses, kills, damage dealt, pace, HP after each room and unspent gold/XP/HP/MP, with odd weights so runs rarely tie. Cheaper builds score more.
- Daily board: as a Claude artifact it stores each player's ranked run in the artifact db (`runs/<uid>`); on GitHub Pages it uses the board Worker in `worker/` (one Durable Object per day, see Hosting). Either way every entry is re-simulated before it is shown. "Watch top run" replays the leader's purchases, fights and choices.

Look: cute and vibrant. Voxel-shaded loot sprites, chibi heroes and monsters, candy-coloured torchlit dungeon.

```
npm i
npm run build      # dist/index.html, single self-contained page
npm run typecheck
npm run balance    # held-out random builds: deaths per room, boss kill rate, replay determinism
npm run calibrate -- 2026-12-01 2027-05-31   # retune the one shared difficulty curve on those days
npm run calibrate -- check 2027-06-01 2027-07-30   # share of unseen days with a winning line (measures only)
```

`?date=YYYY-MM-DD` plays any day. The wooden header beam shows the live score, a Tooltips on/off switch, Daily and Random. Hovering an item lights up the things you carry that combo with it. "Random delve" on the title starts an unranked run on a random past day.

| File | Role |
| --- | --- |
| `src/rng.ts` | Seeded RNG, UTC date |
| `src/data.ts` | Classes, original 40+40 items/skills, spells, statuses, reactions, monsters, scoring weights |
| `src/content.ts` | The 100 + 100 interacting items/skills and new spells |
| `src/synergy.ts` | Which mods combo (shared statuses, reactions, keystones) |
| `src/shapes.ts`, `src/chibi.ts` | Pixel masks for new items/skills and chibi characters |
| `src/sim.ts` | Pure deterministic sim (`newRun`, `buy`, `sell`, `fight`, `replay`); will be shared with the leaderboard server for re-verification |
| `src/duel.ts`, `src/vsnet.ts` | Vs mode: the duel and the live match link (see Vs mode below) |
| `src/folk.ts` | Hero, NPC and monster sprites: side-facing pixel folk built from body, headgear, gear and weapon layers, outlined and 3-tone shaded; beasts have their own masks |
| `src/npc.ts` | The 30 NPCs, their offers, hidden boons, and the last shop |
| `src/difficulty.ts` | One generated difficulty curve shared by every day (no per-day tuning or solving). It is calibrated on a pooled sample of random builds from many days: rooms 1-4 each kill ~29% (~75% total), the boss keeps its toughness and its damage is set so ~4% of all random builds win. Winnability comes from the average strength of the content, checked on unseen days with `calibrate check` |
| `src/sprites.ts` | Pixel sprites with voxel shading for all 40 items and 40 skills (12x12 masks + palettes, drawn to canvas), plus minimalist class and monster sprites |
| `src/main.ts` | HTML screens (title, shop, reward choice, sprite battle scene, victory, results, replay) and input |

## Vs mode (live)

Menu > Vs. **Host a match** gets a 6-digit code; a friend enters it under **Challenge** and the match starts for both at once. Both play the same random past day (same three classes on offer, same shop, rooms, strangers and rewards), each sees the other's progress live, and after room 4 they duel each other instead of the boss.

- `worker/src/match.ts`: one Durable Object per code, holding both players' WebSockets (hibernation API). It only relays class, progress and build. Unanswered codes expire after 15 minutes; a player who drops mid-match has 90 seconds to come back (the client reconnects by itself, and a page reload rejoins with the run rebuilt from its moves) or forfeits; leaving before the duel forfeits.
- `src/duel.ts`: the duel, pure and deterministic, so both browsers compute the same result from the two builds. Each hero, with its whole kit, fights the other hero's *champion*: one foe with their HP (plus half their MP's worth against a magic attacker), DEF and SPD, a blow as strong as their build's measured damage per turn (spells, DoTs and reactions included), and HP scaled by their measured toughness (evade, barrier, healing). `DUEL_PACE` (5) stretches the fight to ~13 rounds so it isn't decided by who moves first. Win your bout while they lose theirs; both win: faster kill, then more HP left; both lose: who lasted longer, then more damage. Dying in rooms 1-4 loses unless the other falls too (further room wins).
- `npm run vs` pairs random builds that reach the duel on many days and prints class win rates, verdict mix and a sides-swapped symmetry check.
- `src/vsnet.ts`: the client link (`BOARD_API` from the build is the server).

## Battle effects

`src/fx.ts` draws over the arena: each spell flies from the hero to its targets in its element's colours (`RAMP` in spellart.ts), shaped by its icon (jagged for lightning, a comet for fireballs, a thin lance for ice, a wave for water, a straight beam otherwise); area spells fan out to every foe. Reflected damage (thorns, Mirror Shield, Spiked Buckler, Martyr) flashes a thorn ring on the hero and snaps a red streak back at the attacker with a `↩` number. The sim tags events with `sp` (spell being cast) and `refl` for this; scores and replays are unchanged.

## Hosting (GitHub Pages)

`.github/workflows/pages.yml` builds and deploys `dist/` on every push to `main`. One-time setup:

1. Settings > Pages > Source: **GitHub Actions** (free Pages needs a public repo).
2. Shared board: `worker/` is a Cloudflare Worker (free plan) that stores each day's runs; `.github/workflows/worker.yml` deploys it on pushes that touch `worker/`. Needs repo secrets `CLOUDFLARE_API_TOKEN` (template "Edit Cloudflare Workers") and `CLOUDFLARE_ACCOUNT_ID`. Point the game at it with `BOARD_API` in `scripts/build.mjs`; empty keeps the board per-browser.
