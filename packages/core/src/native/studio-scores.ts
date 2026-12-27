import type { Reference } from "./starter-references.js";
import { studioTemplates, type StudioId } from "./template-catalog.js";
import type { Attack, KitBar } from "./starter-performance.js";

// Each tune has its own rhythm section. The same figures follow the producer's
// chord changes when used as a starter without the written melody.
type Figure = { kick: number[]; snare: number[]; hat: number[]; open: number[]; bass: Attack[]; keys: Attack[] };
const figures: Record<StudioId, [Figure, Figure]> = {
  "soul-v1": [
    { kick: [0,7,10], snare: [4,12], hat: [0,2,5,8,10,13], open: [14],
      bass: [[0,1040,.93],[1690,410,.63,1],[2420,930,.83]], keys: [[65,1180,.84],[1740,370,.56],[2980,625,.72]] },
    { kick: [0,6,11], snare: [4,12], hat: [0,3,6,8,10,12,15], open: [],
      bass: [[32,970,.85],[1460,860,.76],[2660,380,.78,0,7],[3410,315,.57]], keys: [[302,780,.72],[1490,1120,.79],[3150,290,.51]] }
  ],
  "liquid-v1": [
    { kick: [0,10], snare: [4,12], hat: [0,2,4,6,8,11,12,14,15], open: [10],
      bass: [[0,2050,.89],[2400,1200,.77]], keys: [[0,3270,.76]] },
    { kick: [0,7,10], snare: [4,9,12], hat: [0,2,3,4,6,8,10,12,15], open: [14],
      bass: [[0,1410,.89],[1680,410,.62,1],[2400,1290,.8]], keys: [[455,2790,.69]] }
  ],
  "drill-v1": [
    { kick: [0,9,14], snare: [8], hat: [0,3,6,9,12,13,15], open: [7],
      bass: [[0,1390,.88],[2160,850,.8],[3360,385,.68,1]], keys: [[465,1170,.71],[2420,680,.61]] },
    { kick: [0,6,11], snare: [10], hat: [0,3,6,8,9,12,15], open: [4],
      bass: [[0,750,.83],[1440,760,.82],[2640,770,.82],[3310,420,.66,1]], keys: [[0,1760,.74],[2870,690,.63]] }
  ],
  "afro-v1": [
    { kick: [0,4,8,12], snare: [3,6,14], hat: [0,3,5,8,11,13,15], open: [2,10],
      bass: [[465,545,.88],[1455,395,.72],[2160,430,.86],[3120,520,.71]], keys: [[735,305,.71],[1705,315,.58],[2890,345,.72]] },
    { kick: [0,4,8,12], snare: [3,10,14], hat: [0,3,5,9,12,15], open: [6,14],
      bass: [[480,395,.87],[1210,485,.72,1],[2160,540,.84],[3330,410,.65]], keys: [[480,290,.66],[1925,330,.69],[2650,285,.58]] }
  ],
  "score-v1": [
    { kick: [], snare: [], hat: [], open: [], bass: [[0,1500,.87],[1920,1520,.77]], keys: [[0,3540,.77]] },
    { kick: [], snare: [], hat: [], open: [], bass: [[0,2300,.84],[2640,960,.63,1]], keys: [[165,3350,.74]] }
  ]
};

// Leave different amounts of air for each hook. A cell is a sixteenth.
// No pitched note from the written theme belongs in a user's custom backing.
const pickups: Partial<Record<StudioId, KitBar>> = {
  "soul-v1": [[], [4,12], [2,7,10,13], [14]],
  "liquid-v1": [[0,10], [8,12,14], [2,6,9,11,13], []],
  "drill-v1": [[], [10], [0,3,6,12,13,14], []],
  "afro-v1": [[0,4,8], [3,6,10], [5,9,11], [2,14]]
};
const turns: Partial<Record<StudioId, KitBar>> = {
  "soul-v1": [[0,6,11], [4,12], [0,3,6,8,10,13], []],
  "liquid-v1": [[0,7,10], [4,9,12,14], [0,2,5,6,8,11,13,15], []],
  "drill-v1": [[0,6,11], [10], [0,3,6,8,12,14,15], [4]],
  "afro-v1": [[0,4,8,12], [3,6,10,13], [0,5,9,11], [2,14]]
};

export function studioBar(id: StudioId, local: number, energy: Reference["sections"][number][2], last: boolean, spare: boolean, developed: boolean):
    { kit: KitBar | null | undefined; slot: string; bass: Attack[]; keys: Attack[] } {
  const parity = local % 2;
  const f = figures[id][parity]!;
  const quiet = energy === "break" || energy === "open" || energy === "close";
  const turn = last || local % 4 === 3;
  const lift = energy === "lift" && !spare;
  const kit: KitBar = [f.kick, f.snare, f.hat, f.open];
  let slot = (lift ? "lift" : "pocket") + String(parity);
  if (quiet) {
    slot = last ? "pickup" : "open";
    kit.splice(0, 4, ...(last ? [[], [10,12,15], [6,8,11,14], []] : [[], [], [2,10], []]));
  } else if (turn) {
    slot = "turn";
    kit[0] = f.kick.filter(t => t < 12);
    kit[1] = [...new Set([...f.snare, 14, 15])];
    kit[2] = f.hat.filter(t => t < 13);
    slot += String(parity);
  } else if (lift) kit[2] = [...new Set([...f.hat, 1, 7, 11, 15])].filter(t => !f.open.includes(t)).sort((a,b) => a-b);
  const bass: Attack[] = energy === "break" || (energy === "open" && !local) ? []
    : quiet ? [[0, 2070, .74]] : spare ? f.bass.slice(0,1) : f.bass;
  const keys: Attack[] = quiet ? [[0, 3400, .7]] : f.keys;
  if (developed) {
    if (quiet && last) return { kit: pickups[id], slot: "pickup", bass, keys: [[0,2120,.71]] };
    if (energy === "break" && id === "liquid-v1" && local > 0 && !spare)
      return { kit: [[0],[8],[2,6,10,14],[]], slot: "half", bass, keys };
    if (!quiet && turn) return { kit: turns[id], slot: "turn", bass,
      keys: keys.filter(([tick]) => tick < 2600) };
    if (energy === "break" && (id === "soul-v1" || id === "afro-v1") && !spare) {
      return { kit: null, slot, bass, keys: f.keys.slice(0, 2) };
    }
  }
  return { kit: !last && (energy === "break" || (quiet && !local)) ? null : kit, slot, bass, keys };
}

// Pitches here are original, with onset and length in beats. A reply comes in
// on the breath at the end of each call. The return rewrites the cadence.
type Line = [number, number, number, number][];
type Theme = { chords: string[]; opening: string; reply: string; patch: string; call: Line; lift: Line; answer: Line; bridge: number[]; ending: number };
const themes: Record<StudioId,Theme> = {
  "soul-v1": {
    chords: ["Abmaj9","Gm7","Fm9","Ebmaj7","Abmaj9","G7","Cm9","Bb13"], opening: "Late arrival", reply: "Soft brass", patch: "low-brass",
    call: [[.56,.39,72,.65],[1.03,.27,75,.53],[1.39,1.42,79,.88],[3.12,.58,77,.65],[4.09,1.36,74,.76],[5.76,.38,70,.53]],
    lift: [[.08,.63,79,.81],[.82,.36,82,.65],[1.27,1.41,84,.86],[3.08,.73,79,.69],[4.04,.65,77,.78],[4.8,.41,74,.59],[5.35,.68,70,.63]],
    answer: [[6.04,.48,62,.57],[6.6,.38,65,.68],[7.12,.73,67,.72]], bridge: [65,67,70,65], ending: 72
  },
  "liquid-v1": {
    chords: ["Em9","Cmaj7","Gmaj7","Dadd9"], opening: "Wake", reply: "Bright wire", patch: "wire",
    call: [[0,1.34,71,.83],[1.5,.85,74,.65],[2.5,1.4,78,.87],[4,1.66,76,.78],[5.75,.42,71,.56]],
    lift: [[0,.83,76,.84],[1,.37,78,.6],[1.5,1.3,79,.91],[3,.8,83,.73],[4,1.92,79,.87]],
    answer: [[6,.41,67,.66],[6.5,.28,71,.5],[7,.68,76,.7]], bridge: [71,67,66,69], ending: 76
  },
  "drill-v1": {
    chords: ["Cm","Dbmaj7","Cm","Abmaj7"], opening: "Street lights", reply: "Ghost keys", patch: "smoke-tines",
    call: [[0,.52,79,.86],[.75,.21,75,.64],[1.5,1.12,72,.76],[3.75,.18,79,.4],[4,.88,80,.81],[5.5,.39,73,.63]],
    lift: [[0,.42,84,.87],[.75,.19,79,.61],[1.5,.48,75,.73],[2.25,.46,72,.6],[3.5,.21,75,.58],[4,1.1,73,.83]],
    answer: [[6.25,.38,68,.63],[7,.45,65,.57],[7.75,.2,60,.53]], bridge: [67,65,63,60], ending: 72
  },
  "afro-v1": {
    chords: ["Am7","G6","Em7","G6"], opening: "Shadow", reply: "Second mallet", patch: "reed-pulse",
    call: [[.5,.3,76,.78],[1.25,.31,72,.61],[2,.46,69,.86],[3.5,.33,72,.57],[4.25,.47,71,.76],[5,.4,67,.68]],
    lift: [[.5,.32,79,.85],[1.25,.3,76,.61],[2,.41,72,.78],[2.75,.48,76,.72],[3.5,.31,74,.71],[4.25,.51,71,.87],[5,.25,74,.57]],
    answer: [[5.75,.28,62,.62],[6.5,.42,64,.75],[7.25,.28,67,.57]], bridge: [64,62,64,67], ending: 69
  },
  "score-v1": {
    chords: ["Dmadd9","Bbmaj7","F","Csus4"], opening: "The bank", reply: "Glass clock", patch: "frost",
    call: [[0,2.51,65,.84],[2.75,1.12,69,.65],[4,1.95,70,.78]],
    lift: [[0,1.73,69,.87],[2,1.6,76,.75],[4,1.88,74,.82]],
    answer: [[.5,.38,69,.46],[1.5,.39,74,.58],[2.5,.39,76,.53],[3.5,.37,69,.45],[4.5,.37,65,.58],[5.5,.37,69,.55],[6.5,.37,74,.73],[7.5,.37,77,.64]],
    bridge: [65,65,69,67], ending: 74
  }
};

export const studioReferences: Reference<StudioId>[] = studioTemplates.map(t => {
  const theme = themes[t.id], length = (t.bars - 8) / 2, rest = 4 + length, lift = rest + 4;
  const cycle = (start: number) => Array.from({ length: Math.ceil(length/4) }, (_,i) => start + 4*i);
  const at = [...cycle(4), ...cycle(lift)];
  const bridgeNotes = (start: number): Line => Array.from({length: 4}, (_,i) =>
    [4*i,3.87,theme.bridge[(start+i)%4]!,.59 + i*.07]);
  const keys: Record<StudioId, string> = { "soul-v1": "Eb major", "liquid-v1": "E minor",
    "drill-v1": "C phrygian", "afro-v1": "A minor", "score-v1": "D minor" };
  return { id: t.id, projectKey: keys[t.id], title: t.title, direction: t.description, bpm: t.bpm, beats: 4,
    chords: theme.chords, landing: theme.chords[0]!,
    sections: [[theme.opening,4,"open","Introduce the chord color and a fragment of the hook."],
      ["First statement",length,"pocket","Let the bass finish the ends of the phrases."],
      ["Suspension",4,"break","Hold a moving inner voice as the bass drops out."],
      ["Answer",length-2,"lift","Bring the theme back in a higher register over a second line."],
      ["Home",2,"close","Thin to the opening idea and resolve."]],
    countervoice: { name: theme.reply, recipe: theme.patch },
    sustain: { name: "Inner line", recipe: "silk-pad", gain: .30 },
    statements: [
      { id:"call", name:"Opening call", bars:2, at:[0,...cycle(4)], events:theme.call },
      { id:"reply", part:"answer", name:theme.reply, bars:2, at, events:theme.answer },
      { id:"held", part:"sustain", name:"Suspension", bars:4, at:[rest], events:bridgeNotes(rest) },
      { id:"rise", part:"sustain", name:"Under the return", bars:4, at:[lift], events:bridgeNotes(lift) },
      { id:"return", parent:"call", name:"Upper answer", bars:2, at:cycle(lift), events:theme.lift },
      { id:"resolution", name:"Last word", bars:1, at:[t.bars-1], events:[[0,3.3,theme.ending,.73]] }
    ]
  };
});
