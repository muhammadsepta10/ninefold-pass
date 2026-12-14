// data.js - the tables the rules read: tiles, enemies (with the answers each one offers), gear,
// the nine regions, quests and the words of rumors and changes. No logic lives here.
//
// TACTICAL DESIGN IN ONE SCREEN (every ordinary fight offers several good answers):
//  Ram Goat   charges down a marked line; hits rock -> stunned. Answer: sidestep, shove it off a ledge, rope it, horn it, cloak decoy.
//  Wolves     flank from opposite sides; the pack flees when the leader (W) falls. Answer: choke point, brush, kill the leader, fire.
//  Slinger    keeps range and needs line of sight; its shot lands on a marked tile. Answer: break sight (boulder, brush), step off the mark.
//  Ice Wight  chills (slows) you; weak to fire. Answer: shove into a brazier, oil flask, light the brazier, crack ice under it.
//  Gloomling  swarm that will not step into light. Answer: lantern, lit braziers, hold the lit corridor.
//  Rockback   armored unless stunned; its slam is telegraphed, then it is winded. Answer: dodge the slam and strike, ice axe pierces, rope into rock.
//  Raider     spear reaches over its Shield Bearer. Answer: flank the shield, shove it into a chasm, rope the raider out.
(function (NP) {
  'use strict';

  NP.W = 64;
  NP.H = 26;
  NP.DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]];
  NP.DIRNAME = { '0,-1': 'north', '1,0': 'east', '0,1': 'south', '-1,0': 'west', '1,-1': 'north-east', '1,1': 'south-east', '-1,1': 'south-west', '-1,-1': 'north-west' };

  // Tiles. walk: can be stepped on. block: stops sight. pit: a fall is death. ice: slides. slow: costs 2 turns.
  NP.TILES = {
    '#': { n: 'rock wall', walk: false, block: true, fg: '#7c879d', bg: '#222a3b' },
    '.': { n: 'packed snow', walk: true, fg: '#556079', bg: '#0d121c' },
    ',': { n: 'deep snow (2 turns to cross)', walk: true, slow: true, fg: '#bcd7f5', bg: '#17202f' },
    '~': { n: 'ice (you slide without Crampons)', walk: true, ice: true, fg: '#63e0ff', bg: '#0e2a3a' },
    '%': { n: 'ice wall (needs Ice Axe)', walk: false, fg: '#a8f0ff', bg: '#134055' },
    ':': { n: 'chasm (a fall is death)', walk: false, pit: true, fg: '#d9569f', bg: '#000000' },
    '=': { n: 'narrow bridge (choke point)', walk: true, fg: '#e0a96d', bg: '#3b2a18' },
    'O': { n: 'boulder (blocks sight, stuns what hits it)', walk: false, block: true, fg: '#c3cad8', bg: '#2a3144' },
    '^': { n: 'brush (hides you; burns)', walk: true, hide: true, fg: '#53c06a', bg: '#10281a' },
    'Y': { n: 'brazier (light and fire)', walk: false, fg: '#ff9d3a', bg: '#2d1608' },
    'w': { n: 'freezing water', walk: false, water: true, fg: '#3b8be0', bg: '#0b2447' },
    'P': { n: 'anchor post (Rope ties here)', walk: false, fg: '#ffd166', bg: '#2a2210' },
    'A': { n: 'cairn (bump to read)', walk: false, fg: '#7fe3d4', bg: '#12302d' },
    'L': { n: 'landmark', walk: false, fg: '#ff7bd5', bg: '#33122b' },
    '$': { n: 'altar', walk: true, fg: '#ffe066', bg: '#33290a' },
    "'": { n: 'tracks', walk: true, fg: '#ff9c7a', bg: '#0d121c' },
    '>': { n: 'exit', walk: true, fg: '#ffe066', bg: '#33290a' },
  };
  for (let i = 1; i <= 9; i++) NP.TILES[String(i)] = { n: 'path to region ' + i, walk: true, exit: i, fg: '#14110a', bg: '#ffd447' };

  // Enemies. ans: the answers offered to the player (need = gear id, if = terrain that must be near).
  NP.ENEMY = {
    goat: { n: 'Ram Goat', ch: 'G', col: '#f4a261', hp: 8, dmg: 4, armor: 0, tip: 'Charges in a line. Hits rock = stunned.',
      ans: [{ t: 'Sidestep: it crashes, stunned' }, { t: 'Shove it off the ledge', if: 'pit' }, { t: 'Rope: yank it off its line', need: 'rope' }, { t: 'Horn: it bolts', need: 'horn' }, { t: 'Cloak decoy eats the charge', need: 'cloak' }] },
    wolf: { n: 'Wolf', ch: 'w', col: '#c7cde0', hp: 4, dmg: 2, armor: 0, tip: 'Flanks from opposite sides.',
      ans: [{ t: 'Fight in a corridor: 1 at a time' }, { t: 'Stand in brush: they lose you', if: 'hide' }, { t: 'Kill leader W: pack flees' }, { t: 'Oil flask: fire holds them off', need: 'oil' }] },
    wolfL: { n: 'Wolf Leader', ch: 'W', col: '#ffffff', hp: 6, dmg: 3, armor: 0, tip: 'If it falls the pack flees.',
      ans: [{ t: 'Kill it: the pack flees' }, { t: 'Rope: yank the leader to you', need: 'rope' }, { t: 'Stone: it flinches', need: 'stone' }] },
    sling: { n: 'Slinger', ch: 's', col: '#ffd166', hp: 4, dmg: 3, armor: 0, tip: 'Keeps range. Shot lands on the marked tile.',
      ans: [{ t: 'Step off the marked tile' }, { t: 'Break sight: boulder or brush', if: 'block' }, { t: 'Rope: yank it into melee', need: 'rope' }, { t: 'Stone: its aim flinches', need: 'stone' }] },
    wight: { n: 'Ice Wight', ch: 'I', col: '#8be9fd', hp: 7, dmg: 2, armor: 0, tip: 'Chill slows you. Weak to fire (x3).',
      ans: [{ t: 'Shove it into a brazier', if: 'Y' }, { t: 'Oil flask: fire does x3', need: 'oil' }, { t: 'Lantern flame: x3 fire damage', need: 'lantern' }, { t: 'Axe: crack the ice under it', need: 'axe', if: 'ice' }] },
    gloom: { n: 'Gloomling', ch: 'g', col: '#bd93f9', hp: 2, dmg: 1, armor: 0, tip: 'Swarm. Will not enter light.',
      ans: [{ t: 'Lantern: they cannot enter light', need: 'lantern' }, { t: 'Fight beside a lit brazier', if: 'Y' }, { t: 'Fall back into your light' }] },
    rock: { n: 'Rockback', ch: 'R', col: '#ff8f8f', hp: 14, dmg: 5, armor: 3, heavy: true, tip: 'Armored unless winded after its slam.',
      ans: [{ t: 'Step out of the slam, then strike' }, { t: 'Ice Axe pierces its armor', need: 'axe' }, { t: 'Lure foes beside it: slam hits all' }] },
    raider: { n: 'Raider', ch: 'r', col: '#ff6b6b', hp: 6, dmg: 3, armor: 0, tip: 'Spear reaches over the shield.',
      ans: [{ t: 'Flank: the shield faces front' }, { t: 'Rope: yank the raider out', need: 'rope' }, { t: 'Oil flask burns past the shield', need: 'oil' }] },
    shield: { n: 'Shield Bearer', ch: 'S', col: '#ff9f1c', hp: 8, dmg: 2, armor: 0, shield: true, tip: 'Blocks hits from the front. Bashes.',
      ans: [{ t: 'Hit it from the side or back' }, { t: 'Stones arc over the shield', need: 'stone' }, { t: 'Shove it off the ledge', if: 'pit' }, { t: 'Crampons: dig in vs its bash', need: 'crampons' }] },
    warden: { n: 'Relic Warden', ch: 'Q', col: '#ffe066', hp: 26, dmg: 6, armor: 4, heavy: true, boss: true, tip: 'Rams like a goat. Armor 4 until stunned.',
      ans: [{ t: 'Sidestep: it rams rock, stunned' }, { t: 'Shove stunned Warden off a ledge', if: 'pit' }, { t: 'Ice Axe pierces its armor', need: 'axe' }, { t: 'Cloak decoy: it rams the cloak', need: 'cloak' }] },
    heart: { n: 'Curse Heart', ch: 'H', col: '#ff4fa3', hp: 16, dmg: 3, armor: 0, still: true, boss: true, tip: 'Only hurts while 3 of 4 braziers burn.',
      ans: [{ t: 'Lantern: relight a brazier', need: 'lantern' }, { t: 'Stand by a lit brazier: no pulse' }, { t: 'Oil flask on the exposed Heart', need: 'oil' }] },
    beast: { n: 'The Beast', ch: 'B', col: '#ff3860', hp: 24, dmg: 6, armor: 0, boss: true, tip: 'Pounces to a marked tile. Winded on a miss.',
      ans: [{ t: 'Dodge the pounce, hit it winded' }, { t: 'Shove it off the ledge', if: 'pit' }, { t: 'Horn: a hurt Beast leaves', need: 'horn' }, { t: 'Oil fire keeps it back', need: 'oil' }] },
  };

  // Gear. key is the letter pressed in the gear menu.
  NP.GEAR = ['rope', 'crampons', 'lantern', 'axe', 'horn', 'cloak'];
  NP.GEARDEF = {
    rope: { n: 'Rope', k: 'r', col: '#e0a96d', use: 'Throw along a line: tie off to a post across a gap, or yank the first foe to you (it crashes if blocked).' },
    crampons: { n: 'Crampons', k: 'c', col: '#9fd4ff', use: 'Walk ice without sliding. Dig in 4 turns: no knockback, +1 damage.' },
    lantern: { n: 'Lantern', k: 'l', col: '#ffcf66', use: 'Sight in the mine, light that Gloomlings fear. Touch the flame to a brazier or brush beside you.' },
    axe: { n: 'Ice Axe', k: 'a', col: '#b5ecff', use: 'Strike a foe through armor (3). Breaks ice walls. Cracks ice into water.' },
    horn: { n: 'Horn', k: 'h', col: '#ffe9b0', use: 'Once per region: foes in sight flee 6 turns. A wounded Beast leaves the pass.' },
    cloak: { n: 'Fur Cloak', k: 'f', col: '#d9b38c', use: 'No cold in blizzards. Drop it as a decoy for 4 turns: foes go for the cloak.' },
  };

  // The nine regions. stamps: arena shapes. enc: foes in arena A, B, C (type, count).
  NP.REGIONS = [null,
    { name: 'Trailhead', stamps: ['snow', 'ruins', 'brush'], enc: [[], [['goat', 1]], [['sling', 1]]] },
    { name: 'Pine Switchbacks', stamps: ['brush', 'ledge', 'ruins'], enc: [[], [['wolf', 2], ['wolfL', 1]], [['sling', 1], ['goat', 1]]] },
    { name: "Shepherd's Hut", stamps: ['hut', 'snow', 'ruins'], enc: [[], [['goat', 1]], [['goat', 2]]] },
    { name: 'Rope Bridge Gorge', stamps: ['bridge', 'ledge', 'bridge'], enc: [[['sling', 1]], [['goat', 1], ['sling', 1]], [['shield', 1], ['raider', 1]]] },
    { name: 'Old Mine', stamps: ['hall', 'ruins', 'hall'], enc: [[['gloom', 3]], [['gloom', 3], ['rock', 1]], [['gloom', 3], ['sling', 1]]] },
    { name: 'Frozen Lake', stamps: ['ice', 'ice', 'ledge'], enc: [[['wight', 1]], [['wight', 2]], [['shield', 1], ['raider', 1]]] },
    { name: 'Avalanche Chute', stamps: ['ledge', 'ruins', 'ice'], enc: [[['goat', 1]], [['rock', 1], ['goat', 1]], [['wight', 1], ['shield', 1], ['raider', 1]]] },
    { name: "Hermit's Cairn", stamps: ['hut', 'brush', 'ledge'], enc: [[], [['shield', 1], ['raider', 1]], [['wolf', 2], ['wolfL', 1]]] },
    { name: 'Summit Saddle', stamps: ['ledge', 'ruins', 'ledge'], enc: [[['goat', 2]], [['rock', 1], ['wight', 1]], [['shield', 1], ['raider', 1]]] },
  ];

  NP.LANDMARKS = ['Split Pine', 'Blue Cairn', 'Iron Cross', 'Twin Boulders', 'Frozen Fall', 'Broken Sled', 'Antler Gate', 'Black Spire', 'Red Flag'];

  // Each seed picks one quest. sites: where it may be hidden. win: how it ends.
  NP.QUESTS = {
    relic: { name: 'Recover the Relic', short: 'RELIC', boss: 'warden', sites: [5, 8, 9], obj: 'the Sun Relic', trace: "the Warden's iron boot prints",
      goal: 'Beat the Relic Warden, take the Relic from the altar, carry it back to the Trailhead.' },
    curse: { name: 'Break the Curse', short: 'CURSE', boss: 'heart', sites: [5, 7, 8], obj: 'the Curse Heart', trace: 'ash-black footprints',
      goal: 'Light 3 of 4 braziers so the Curse Heart can be hurt, then destroy it.' },
    beast: { name: 'Drive Out the Beast', short: 'BEAST', boss: 'beast', sites: [7, 8, 9], obj: "the Beast's den", trace: 'huge claw marks',
      goal: 'Wound the Beast below 40% or horn it when hurt, or shove it off a ledge.' },
  };

  NP.CAIRN_TEXT = ['Scratched in the stone: "{obj} lies in the {region}, near the {lm}."', 'A cairn plate reads: "Seek {obj} - {region}, past the {lm}."'];
  NP.TRAVELER_TEXT = ['"{obj}? I saw it myself. The {region}, by the {lm}," says the {who}.', '"Everyone knows {obj} is in the {region}, near the {lm}," says the {who}.'];
  NP.WHO = ['wandering drover', 'tired shepherd', 'snow-blind trapper', 'pilgrim in a tattered cloak', 'young goat herder'];

  // Changes applied when you walk back into a region (banner text shown at once).
  NP.CHANGES = {
    snow: 'FRESH SNOW buries the tracks and drifts across the floor.',
    slideOpen: 'A ROCKSLIDE opened a way: boulders have tumbled aside.',
    slideShut: 'A ROCKSLIDE shut a path: new boulders block the way.',
    thaw: 'THE ICE THAWED: dark water now fills part of the floor.',
    freeze: 'A COLD SNAP glazed the snow with ice. Crampons or a long slide.',
    bridge: 'THE BRIDGE SNAPPED. Tie your Rope to the posts to cross.',
    raiders: 'RAIDERS HAVE MOVED IN while you were away.',
    lair: "THE BEAST'S LAIR HAS SHIFTED: fresh claw marks lead to another hollow.",
  };

  NP.CAUSE = { fall: 'plunged into a chasm', water: 'froze in the lake', cold: 'froze to death in the blizzard' };
})(window.NP = window.NP || {});
