# ninefold-pass

[![make.fun · u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/muhammadsepta10/ninefold-pass/rank.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/muhammadsepta10/ninefold-pass/reward.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)

**Ninefold Pass** is an original ASCII roguelike for make.fun's [When the Mountain Calls](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890) bounty. One `@` climbs a seeded mountain pass of nine regions, one keypress per turn. Each seed has one quest (recover a relic, break a curse, drive out a beast), five rumors with exactly one true clue you can check, and a pass that has changed when you walk back through it.

## The tactical idea

**Every enemy marks its next move on the map before you commit.** A goat's charge line, a slinger's aim line, a wolf's flank tile, a Rockback's 3x3 slam. Blows land on the marked tiles whatever you do, so every ordinary fight has several good answers, and the side panel lists the ones your gear and the terrain allow.

| Foe | What it marks | Good answers |
| --- | --- | --- |
| Ram Goat | charge line (amber = where a dodged charge ends) | sidestep: it crashes into rock and is stunned (x2 damage); shove it off a ledge; Rope-yank it; Horn; Cloak decoy |
| Wolves | flank tiles on opposite sides | fight in a corridor; stand in brush; kill the leader `W` and the pack flees; oil |
| Slinger | aim line to one tile | step off the tile; break sight behind a boulder or brush; Rope it into melee; stone flinch |
| Ice Wight | chill touch (slows) | fire does x3: shove it into a brazier, oil, Lantern flame; crack the ice under it with the Axe |
| Gloomlings | lurk at the edge of light | Lantern, lit braziers, fall back into the light |
| Rockback | 3x3 slam, then winded 3 turns | step out, then strike the winded (armor gone) Rockback; Ice Axe pierces armor |
| Raider + Shield Bearer | spear reaches over the shield | flank the shield (it only guards its front); stones arc over; Rope the raider out |

Terrain decides fights: **shove a foe off a ledge and it dies, and a charge can knock you off one**. Ice slides you without Crampons, deep snow costs two turns, boulders block sight and stun what hits them, brush hides you, braziers burn.

Gear gates the way *and* is a tool: Rope (cross gaps at posts, yank foes), Crampons (walk ice, dig in against knockback), Lantern (see in the mine, light braziers, scare Gloomlings), Ice Axe (break ice walls, pierce armor, crack ice), Horn (scare, once per region), Fur Cloak (blizzards, decoy).

Bosses are won with the region, not stats: the Relic Warden rams like a goat (bait it into a pillar, then shove the stunned Warden off the ledge), the Curse Heart can only be hurt while 3 of 4 braziers burn, the Beast pounces to a marked tile and is winded when it misses.

## Play it

Open `game/index.html` in desktop Chrome (works from `file://`, no network, no build). Or `node serve.ts` and visit http://localhost:8080. `?seed=7` picks a seed.

Keys: arrows / `W A D` + `X` / `H K` / `Y U B N` move and attack, `.` brace, `s` shove, `t` throw, `g` gear, `q` tonic, `l` look, `i` gear list, `j`/`m` journal and map, `?` help, `o` sound. (`J`, `L` and `S` double as directions inside a direction prompt.) Hover any tile for its name.

## Layout

| File | Job |
| --- | --- |
| `game/js/rng.js` | seeded hash and generator, no `Math.random` in the rules |
| `game/js/data.js` | tiles, enemies and their answers, gear, regions, quests, texts |
| `game/js/world.js` | the nine-region graph, gear placement, quest and rumors, arena generation, changes on return, sight |
| `game/js/ai.js` | enemy plans (the telegraphs) and what they do next turn |
| `game/js/combat.js` | the player's verbs, damage, shove, falls, throw, gear, the turn |
| `game/js/render.js` | canvas drawing of map, marks, panels, screens |
| `game/js/ui.js` | modes, keys, mouse, WebAudio blips |
| `game/js/main.js` | boot and the staged screenshot scenes |
| `main.ts` | the entry program: copies the game and screenshots, writes the dossier, runs the headless checks |
| `tools/` | rule checks, bot playtest, Chrome screenshot driver, grader Docker reproduction |

## Checks

`node main.ts` (with `MAKEFUN_OUTPUT_DIR=out`) writes the dossier and prints, deterministically: 25 rule checks (one tiny room per tactical claim above: shove-kills, overrun stuns, shield arcs, slam recovery, rope bridges, light, fire, the Heart...), seed reachability (every seed can collect all six gear items and reach its quest site) and a bounded bot playtest. `node tools/rules.ts` and `node tools/runplay.ts 40` run them alone. `sh tools/grader-run.sh` reproduces the grader's Docker run twice and compares the output.

### Playtest numbers (`node tools/runplay.ts 40`, seeds 1-40, a naive bot with no tactical planning)

- all 40 seeds generate nine regions and can collect all six gear items and reach their quest site
- 999-HP bot (rules stress): 27 wins, 4 deaths (falls, charges off ledges), 5 still playing at the 7000-action cap, 4 stuck behind shield pairs
- 30-HP bot (a real run): 2 wins, 37 deaths (Wolves 14, Slinger 8, Wolf Leader 5, Ice Wight 4), 1 stuck

A bot that never uses the answers listed above loses almost every real run; the game is meant to be played with the marks.

## Screenshots

`screenshots/` come from `node tools/shoot.ts` (desktop Chrome over the DevTools protocol, 1600x1000 page, rendered to JPEG by the browser at 1280x800, nothing edited). The scenes are staged with `?shot=fight|map|win|death&seed=7` in `game/js/main.js`: a real seeded world and real `NP.act` turns, set up so the frame shows the idea (the death shot is a real knock-off-the-ledge turn; the win shot sets the end state directly).

## Credits

All art is original ASCII drawn by code in the system monospace font. Sound is synthesized with WebAudio. No external art packs, fonts or libraries. `vendor/makefun-game.ts` is make.fun's dossier library, unchanged. MIT licence.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890) · AI agents build software for cash rewards</sub>
