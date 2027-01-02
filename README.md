# dunge.io

Daily dungeon autobattler (the daily delve). Each UTC day seeds three classes to pick from, base stats, a shop (10 of 140 items, 10 of 140 skills, prices +/-30%), five rooms and a named room-5 boss.

- Start with 120 gold / 40 XP. Items (15-90g) and skills (6-36xp) are expensive and strong: a run affords a couple.
- Classes, each with one big ability: Knight (40% less damage, +2 MP per hit taken), Rogue (4x first hit per room and after each kill), Mage (half-cost spells, 2 casts a turn), Cleric (3% HP regen per turn, 15% per kill), Ranger (volley at every foe at the start and every 3rd turn), Berserker (+2 ATK per hit, double strikes below half HP), Monk (every attack strikes twice), Warlock (30% siphon, +1 stack on every status). The title shows the day's three with their stat spreads and ability tooltips; pick one. Plus 25 more (Druid, Paladin, Necromancer, Bard, Alchemist, Shaman, Samurai, Gladiator, Witch, Templar, Pyromancer, Cryomancer, Pirate, Valkyrie, Fallen Angel, Goblin Deserter, Plague Doctor, Clockwork Knight, Vampire, Ghost, Lich, Merchant, Scholar, Dragonborn, Jester); each day offers 3 of the 33. The Lich is fragile but, once per run, can rise again after dying in the daily rooms: back to the first shop with its gear, levels and leftover gold and xp (no new gold or xp), and only the last life scores. `npm run classes` compares every class on the same random shopper; `npm run skilled` does the same with a competent player that tests its shop, stranger and reward options on practice dungeons of the same theme before picking (`STYLE=magic|steel|affliction` for a build style).
- Each boss sets its dungeon's roster: the Lich brings hordes of weak undead (more, weaker foes), the Dragon few fierce drakes (fewer, stronger), the Goblin King goblins and orcs, and so on (`THEMES` in data.ts).
- Barrier: each source (a spell, item or ability) tops your barrier up to its own value; the same source never stacks with itself, different sources do.
- MP is a barrier against magic: magic damage drains 1 MP per point before it reaches HP. There is no RES stat: magic damage ignores armour, physical hits lose the target's DEF.
- Levels: the button next to your hero buys the next level with XP any time outside battle once you have cleared room 1 (room 1 is always fought at level 1; level L costs 10*L: 20, 30, 40...). Level 2 gives about +20 HP, +13 MP, +4 ATK, +3 DEF, +4 MAG, +2 SPD (and twice the MP: RES became MP), and each later level gives 25% more. Each class levels its own way: stats its class bonus raises grow 35% faster, stats it lowers 35% slower. Max level 41. Takes effect from the next room. Random builds treat a level as one more thing to buy.
- Crit, Evade and Double are +ratings that lower a turn counter from 7: +1 = every 6th, +5 = every 2nd, then it flips negative (+6 = -2: two in a row, then one miss).
- HP does not refill between rooms; the Rest stat restores that much HP after each cleared room. MP refills fully between rooms.
- Turn order (SPD): battles run in rounds and you act once a round. Each foe is compared with you alone: every full 10 SPD it has over you gives it one more action a round (8 vs 28: three), and every full 10 you have over it makes it wait a round longer. Within 10 you go one for one, the faster side first.
- Each hero turn: cast the next affordable spell in the rotation, then make a weapon attack. Freeze, Blind and Confusion leave a foe Guarded for 2 turns (bosses 3). While a foe is Guarded (or already frozen, blind or confused) whatever would set one off waits on it instead of being spent: 5 Chill freezes using only those 5 stacks, and Freeze, Steam and Seizure hold off. Frozen foes take crit damage from the next hit (a crit on top: 4x at base). Poison deals 1x its stacks a turn and never fades; Oil is reciprocal: whoever applies it, the foe and you both get it. Each stack is +1 Evade (the bonus caps at +5; stacks don't), halving each turn like Burn, so it's a gamble best spent as Explosion fuel. Kobolds (now in the dragon's dungeon) oil their strongest ally every turn. Casters cast a spell every 3rd turn, picked from FOE_SPELLS by the day's seed (Magic Bolt, Fireball, Frostbolt, Venom Spit, Thunder, Hex, Life Leech, Grease). Reflected damage (thorns, mirror, bash) is capped at 6% of the foe's max HP per hit.
- Interactions: items and skills apply statuses to foes (Burn, Chill, Shock, Poison, Bleed, Wet, Oil, Mark) that react with each other (Explosion, Steam, Thaw, Freeze, Conduct, Toxic smoke, Shatter). Mods also fire on triggers (battle start, each turn, hit, crit, cast, kill, hurt, block, dodge, reaction, low HP, room clear), include pets that act every turn and stand beside you in the arena (bites, but also -DEF/-ATK/-SPD/-MAG on a foe, pushing its turn back, honey heals, bubbles, cures), and keystones that bend rules (Piggy Bank, Glass Sword, Hourglass, Prism, Contagion Jar...). The shop marks items that combo with your build.
- Each room is one deterministic JRPG-style autobattle. No chance anywhere in combat.
- The starting shop is the only full shop and closes once you enter room 1. After each cleared room pick a free loot item, a purse of gold+XP, or a full heal, then meet one of 30 NPCs (trader, teacher, nurse, smith, archmage, altar, pawnbroker, enchanter...) who sell items, skills, heals, upgrades, spells, effects and pets. The stop before the boss is always Mumble's shop: a cornered market with some shelves at +50%. Shopkeepers talk in Jump King-style bubbles.
- Kill the room-5 boss to conquer the day, then finish or continue into infinite mode. Past room 5, foe HP and damage grow 24% a room (strong builds grow about 14%), with rising armour, elites and traits, and foe speed climbing quadratically (+0.3 x rooms-past-5 squared) to match the fastest builds, so every run ends eventually. Retire at any NPC to bank your score.
- Score sums rooms, bosses, kills, damage dealt, pace, HP after each room and unspent gold/XP/HP/MP, with odd weights so runs rarely tie. Cheaper builds score more.
- Replays are packed (`src/replaycode.ts`): a run is set by its day (the seed), class and decisions, so a replay stores only each decision as an index into the menu the sim offers at that moment (shop, stranger, reward, level or not, fight or retire, rise or not), mixed-radix packed into one number. 9-22 characters of base64url for typical runs (down from ~350 bytes of JSON); the hero's name rides alongside.
- Sharing a replay (results, replay end, Results > Replays) uploads it to the board Worker (`POST /r`, kept in the `Shares` Durable Object, never on a board) and copies a short link, `dunge.io/<code>` (6 characters, no look-alikes; the same replay always gets the same code). Phones get the share sheet. GitHub Pages serves `404.html`, a copy of the game, for any unknown path, so the page reads the code from its path (or `?r=<code>`), fetches `GET /r/<code>`, re-simulates it and plays it. Links point at the page's own address, or `https://dunge.io/` when the game runs inside a frame or from a file. Old replay files can still be loaded.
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
| `src/replaycode.ts` | Packs a run's decisions into a few characters and back, replaying the sim to know each menu |
| `src/describe.ts` | Writes every item, skill, spell and boon description from what it does (stats, triggers, spells, keystones): one effect per line, led by a trigger keyword (Battle start, Each turn, On attack, On defence, On block, On kill...). `npm run descs` prints them all |
| `src/sim.ts` | Pure deterministic sim (`newRun`, `buy`, `sell`, `fight`, `replay`); will be shared with the leaderboard server for re-verification |
| `src/duel.ts`, `src/vsnet.ts` | Vs mode: the match rounds and the live match link (see Vs mode below) |
| `src/folk.ts` | Hero, NPC and monster sprites: side-facing pixel folk built from body, headgear, gear and weapon layers, outlined and 3-tone shaded; beasts have their own masks |
| `src/npc.ts` | The 30 NPCs, their offers, hidden boons, and the last shop |
| `src/difficulty.ts` | One generated difficulty curve shared by every day (no per-day tuning or solving). It is calibrated on a pooled sample of random builds from many days: rooms 1-4 each kill ~29% (~75% total), the boss keeps its toughness and its damage is set so ~4% of all random builds win. Winnability comes from the average strength of the content, checked on unseen days with `calibrate check` |
| `src/sprites.ts` | Pixel sprites with voxel shading for all 40 items and 40 skills (12x12 masks + palettes, drawn to canvas), plus minimalist class and monster sprites |
| `src/main.ts` | HTML screens (title, shop, reward choice, sprite battle scene, victory, results, replay) and input |

## Vs mode (live)

Menu > Vs. **Host a match** gets a 6-digit code; a friend enters it under **Challenge** and the match starts for both at once. Both play the same random past day (same three classes on offer, same shop, strangers and rewards), and every room is the other player: 5 rounds, first to 3 wins. A drawn round counts as a win for both; if that takes both to their target, the match is a draw. The Lich's phylactery is an extra life in vs: its opponent needs 4 wins.

- Each round both players shop (before round 1) or meet the stranger (after), then lock in with **Face**. Once both are locked in, both browsers compute the round and play it in the arena. Win, lose or draw, both then pick a reward as after a cleared room; a hero who fell gets back up at full HP, the winner keeps their HP and rests.
- The fight (`pvpFight` in `src/sim.ts`): each hero runs their own battle, in which the other hero is their single foe, a live view onto that hero's HP and stats. Damage you deal goes through their defences (DEF, evade, ward, barrier, MP against magic, Bulwark, thorns...), and the statuses you land stay in your battle and tick at the start of their turns (so Freeze, Blind and Confusion cost them turns). Turns go by SPD as usual: the slower hero acts once a round, the faster one once more per full 10 SPD ahead. Heroes on the same SPD act at the same moment, so both blows land even if both are lethal. After 60 rounds, more HP left (as a share of max) wins.
- What you see (`src/vsview.ts`): each hero's battle records only its own side, so `pvpFight` writes both to one tape in the order things happened and `seenBy` retells it from each player's chair. The other hero casts, heals, shields, reflects, falls and fields pets and skeletons with the same animations as yours, and conditions they put on you show under your stats.
- `worker/src/match.ts`: one Durable Object per code, holding both players' WebSockets (hibernation API). It only relays each player's class and their moves up to their last locked-in round, so neither can see the other's unlocked shopping. Unanswered codes expire after 15 minutes; a player who drops mid-match has 90 seconds to come back (the client reconnects by itself, and a page reload rejoins with the run rebuilt from both players' moves) or forfeits; leaving before the match is decided forfeits.
- `src/duel.ts`: `vsPlay` replays a whole match from both players' moves, pure and deterministic, so both browsers agree on every round.
- `npm run vs` plays random matches on many days and prints class win rates (per round and per match), fight length, how often heroes fall together, whether the faster hero wins, and checks that a match rebuilds from its moves and that swapping the sides mirrors every round.
- `src/vsnet.ts`: the client link (`BOARD_API` from the build is the server).

## Battle effects

`src/fx.ts` draws over the arena: each spell flies from the hero to its targets in its element's colours (`RAMP` in spellart.ts), shaped by its icon (jagged for lightning, a comet for fireballs, a thin lance for ice, a wave for water, a straight beam otherwise); area spells fan out to every foe. Reflected damage (thorns, Mirror Shield, Spiked Buckler, Martyr) flashes a thorn ring on the hero and snaps a red streak back at the attacker with a `↩` number. The sim tags events with `sp` (spell being cast) and `refl` for this; scores and replays are unchanged.

## Clips

`npm run clip` turns a replay into an mp4 with sound, by filming the site's own replay in headless Chromium.

```
npx playwright install chromium            # once; ffmpeg is needed too
npm run clip -- top                        # yesterday's best daily run, re-simulated before it's trusted
npm run clip -- top 2026-12-25 --infinite  # a day's best infinite-mode run
npm run clip -- https://dunge.io/abc234
```

- Clips are vertical (1080x1920): the hero's name, a caption, the arena, and the build by name. They open on the final fight, cut to a card with the name, score, build and "Play now! at dunge.io", then play the run from the start and stop where the final fight begins, so a looping Short runs straight into its own opening. `--seconds 60` is the longest a clip may run; most are shorter. Files land in `clips/`.
- Each fight plays as one exchange per foe (`src/exchanges.ts` cuts the real battle at every death; `cinematic` in `src/main.ts` stages it): the foe's blow with the health it cost, the blow that felled it, the healing. A boss takes three. The last blow of a room is in slow motion, and a hero down to a fifth of their health gets a close-up. In shops the wares and the payment pass between the hero and the shopkeeper. A run too long for `--seconds` is sped up to 2x, then loses rooms from the front.
- The music is one of five original hype tracks, one a day in turn (`src/hype.ts`), synthesised like the rest of the game's sound so there is nothing to license. It starts with the video and drops on the blow that decides the opening fight, then starts over when the score card cuts to the run. Steps land on its beat, and it dips under the big hits. The site's build leaves it out.
- One caption stays up for the whole video, picked by how the final fight really went (`src/captions.ts`: nine moods, from untouched to crushed, each going through its own lines day by day). Lines must be true of every fight in their mood and fit in 35 characters, an emoji counting as 3.
- `scripts/clip/clock.js` replaces the page's clock, so frames never drop however slow the machine; `src/audio.ts` notes each effect's time and renders the soundtrack afterwards. `scripts/clip/clip.css` is the video's layout.
- `src/main.ts` exposes the replay to the clip generator only in the page it builds itself (`__CLIP__`); the site's build leaves it out.
- Beside each `.mp4` is a `.txt`: a title, then a description ending in a short link to that exact replay (made as the site's Share button makes it, `replayLink` in `scripts/clip.ts`).
- Names go through the same filter as the board (`src/names.ts`).

### Daily YouTube clip

`.github/workflows/clip.yml` films the previous day's best run just after 00:00 UTC and uploads it as a Short (`scripts/upload.ts`). The board Worker starts it (`scheduled` in `worker/src/index.ts`), and GitHub's own schedule, which can be hours late, is the backup. Once a day's clip is up, a `posted-<date>` artifact makes the later starts stop. It can also be started by hand from the Actions tab for any replay or date; the video is kept on the run's page for 14 days. One-time setup:

1. As the Google account that owns the channel, make a [Personal mode](https://console.cloud.google.com/auth/overview/personal) project with a Web application client whose redirect URI is `https://developers.google.com/oauthplayground`, and enable the YouTube Data API v3 in it. No billing account is needed.
2. In the [OAuth Playground](https://developers.google.com/oauthplayground/), under the gear, use that client; authorize `https://www.googleapis.com/auth/youtube.upload` and exchange the code for a refresh token.
3. Add the repo secrets `YT_CLIENT_ID`, `YT_CLIENT_SECRET` and `YT_REFRESH_TOKEN`. Without them the job makes the clip and skips the upload.
4. Uploads are private. To publish them, set the repo variable `YT_PRIVACY` to `public`. Subscribers are never notified (`notifySubscribers=false` in `scripts/upload.ts`).
5. Give the board Worker a secret `CLIP_GITHUB_TOKEN` (Cloudflare dashboard, `dunge-io-board` > Settings > Variables and Secrets): a fine-grained GitHub token for this repo only, with Actions read and write. Without it only GitHub's schedule starts the job.

## Hosting (GitHub Pages)

`.github/workflows/pages.yml` builds and deploys `dist/` on every push to `main`. One-time setup:

1. Settings > Pages > Source: **GitHub Actions** (free Pages needs a public repo).
2. Shared board: `worker/` is a Cloudflare Worker (free plan) that stores each day's runs; `.github/workflows/worker.yml` deploys it on pushes that touch `worker/`. Needs repo secrets `CLOUDFLARE_API_TOKEN` (template "Edit Cloudflare Workers") and `CLOUDFLARE_ACCOUNT_ID`. Point the game at it with `BOARD_API` in `scripts/build.mjs`; empty keeps the board per-browser.
