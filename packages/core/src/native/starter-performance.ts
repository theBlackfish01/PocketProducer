import type { NativeDocument, NativePart } from "./model.js";
import type { Starter } from "./starters.js";
import type { StarterFamilyId } from "./template-catalog.js";

// Quarter = 960 ticks. Pitched players can push or lag the grid. The four kit
// lanes are kick, snare, closed hat and open hat on exact sixteenth cells.
export type Attack = readonly [tick: number, duration: number, velocity: number, octave?: number, interval?: number];
export type KitBar = [number[], number[], number[], number[]];

export function phrase(part: NativePart, offset: number, pitches: number[], attacks: readonly Attack[], level: number, spread = 0) {
  for (const [tick, duration, velocity, octave = 0, interval = 0] of attacks) for (const [i, pitch] of pitches.entries()) {
    part.notes.push({
      id: `n-${offset + tick}-${i}`, startTick: offset + tick + i * spread, durationTicks: duration,
      pitch: pitch + octave * 12 + interval, velocity: Math.min(1, velocity * level * (i === 0 ? 1 : .94))
    });
  }
}

type Energy = Starter["arc"][number];
type Performance = {
  family: StarterFamilyId; input: Starter; sections: NativeDocument["sections"]; ticks: number;
  bass: NativePart; keys: NativePart; lead: NativePart | undefined; drums: NativePart | undefined;
  motifs: NativeDocument["motifs"]; bassLine: number[]; voicings: number[][];
  bassFigure: readonly Attack[]; keysFigure: readonly Attack[]; kit: Record<Energy, KitBar> | null;
};
// The second bar of a phrase is written against the first. A dance bass can
// interrupt the chord player, a waltz leans into beat two, and the ambient
// chord has time to bloom without a new attack on every beat.
const replies: Record<StarterFamilyId, { bass: Attack[]; keys: Attack[]; spread: number }> = {
  // The pickup overlaps the octave by 100 ticks. The 808 glides on this
  // reply; the gaps between the other notes give each one a fresh attack.
  "trap-v1": { bass: [[0,1570,.88],[2400,820,.76],[3120,460,.69,1]], keys: [[470,680,.60],[2680,280,.51]], spread: 9 },
  "two-step-v1": { bass: [[320,180,.53],[580,640,.80],[1940,405,.78,1],[2670,330,.68,0,7]], keys: [[284,115,.51],[1540,155,.70],[2250,250,.57],[3460,130,.65]], spread: 6 },
  "dub-v1": { bass: [[0,870,.81],[1180,440,.60,0,7],[1900,1090,.85]], keys: [[513,140,.64],[1478,120,.48],[2416,245,.74]], spread: 11 },
  "french-house-v1": { bass: [[240,345,.87],[972,190,.62,1],[1456,380,.72],[2160,440,.90],[2890,180,.64,0,7]], keys: [[490,168,.67],[1192,115,.45],[1690,270,.75],[2880,200,.62]], spread: 7 },
  "broken-beat-v1": { bass: [[0,920,.83],[1270,230,.55],[2128,590,.76,0,7],[2940,240,.59]], keys: [[600,490,.53],[1696,940,.72],[3156,250,.48]], spread: 22 },
  "chamber-waltz-v1": { bass: [[0,1380,.75],[1870,780,.53,0,7]], keys: [[180,670,.58],[1072,515,.67],[2052,520,.54]], spread: 34 },
  "synthwave-v1": { bass: [[0,620,.83],[960,265,.62],[1440,330,.70,0,7],[1920,350,.81],[2400,270,.59],[2880,475,.73,1]], keys: [[85,2300,.74],[2730,700,.51]], spread: 29 },
  "bossa-nova-v1": { bass: [[8,770,.77],[1504,196,.47,0,7],[1936,720,.70,0,7],[3112,270,.48]], keys: [[248,200,.54],[978,365,.72],[1924,255,.57],[2640,408,.72],[3590,140,.49]], spread: 16 },
  "tidal-ambient-v1": { bass: [[340,2790,.60]], keys: [[360,2300,.66]], spread: 208 }
};
type KitFamily = Exclude<StarterFamilyId, "chamber-waltz-v1" | "tidal-ambient-v1">;
const kits: Record<KitFamily, { turn: KitBar; pickup: KitBar; parameters: Record<string, number> }> = {
  "trap-v1": {
    turn: [[0,6],[8],[2,10,13,14,15],[]], pickup: [[],[8],[13,15],[]],
    parameters: { "bassdrum.tone": .43, "bassdrum.decay": .20, "snaredrum.snappy": .81, "snaredrum.tone": .45, "openHihat.decay": .14 }
  },
  "two-step-v1": {
    turn: [[0,6,11],[4,12],[2,7,10,15],[14]], pickup: [[],[9,12,15],[6,11],[]],
    parameters: { "bassdrum.decay": .22, "snaredrum.snappy": .77, "openHihat.decay": .19 }
  },
  "dub-v1": {
    turn: [[8],[8,15],[2,6,14],[]], pickup: [[],[8,11,14],[6],[]],
    parameters: { "bassdrum.decay": .50, "snaredrum.tone": .76, "snaredrum.snappy": .23, "openHihat.decay": .29 }
  },
  "french-house-v1": {
    turn: [[0,4,8],[4,12],[2,6,9,15],[10]], pickup: [[],[10,12,13],[6,14],[]],
    parameters: { "bassdrum.tone": .48, "bassdrum.decay": .34, "snaredrum.tone": .53, "snaredrum.snappy": .72, "openHihat.decay": .20 }
  },
  "broken-beat-v1": {
    turn: [[0,5,10],[4,13],[2,7,11,15],[]], pickup: [[],[7,11,14],[2,13],[]],
    parameters: { "bassdrum.tone": .32, "bassdrum.decay": .43, "snaredrum.tone": .38, "snaredrum.snappy": .46, "openHihat.decay": .23 }
  },
  "synthwave-v1": {
    turn: [[0,8,11],[4,12],[0,2,6,10],[14]], pickup: [[],[8,10,12,13,14],[4],[]],
    parameters: { "bassdrum.tone": .38, "bassdrum.decay": .55, "snaredrum.tone": .62, "snaredrum.snappy": .81, "openHihat.decay": .37 }
  },
  "bossa-nova-v1": {
    turn: [[0,8,14],[1,6,10],[2,6,10,14],[]], pickup: [[],[3,9,14],[6,12],[]],
    parameters: { "bassdrum.tone": .44, "bassdrum.decay": .20, "snaredrum.tone": .78, "snaredrum.snappy": .12, "snaredrum.gain": .54, "openHihat.decay": .13 }
  }
};
function placeKit(p: Performance, slot: string, cells: KitBar, bar: number) {
  if (!p.drums) return;
  const id = "kit-" + slot;
  if (!p.motifs.some(m => m.id === id)) {
    const notes = cells.flatMap((lane, i) => lane.filter((_, j) => p.input.pocket !== "spare" || i < 2 || (i === 2 && j % 2 === 0)).map(cell => ({
      id: `d-${i}-${cell}`, pitch: [36,38,42,46][i]!, startTick: cell * 240, durationTicks: 240, velocity: 1
    })));
    p.motifs.push({ id, partId: p.drums.id, name: "Kit · " + slot, lengthTicks: p.ticks, notes });
  }
  const previous = p.drums.placements.at(-1), startTick = bar * p.ticks;
  if (previous?.motifId === id && previous.repeats < 64 && previous.startTick + previous.repeats * p.ticks === startTick) previous.repeats++;
  else p.drums.placements.push({ id: `kit-at-${bar}`, motifId: id, startTick, repeats: 1, transpose: 0 });
}

const levels: Record<Energy, number> = { open: .72, pocket: .91, break: .63, lift: 1, close: .78 };
// A pair gives the arrival and the late-section value. Keeping the crest near
// the end of the phrase makes the rush into the return and the release audible.
const filters: Record<Energy, [number, number]> = { open: [.30,.58], pocket: [.60,.73], break: [.29,.48], lift: [.83,.94], close: [.66,.37] };
const expression: Record<Energy, [number, number]> = { open: [.68,.85], pocket: [.87,.94], break: [.56,.75], lift: [.94,1], close: [.84,.62] };

export function arrangePerformance(p: Performance) {
  const { family, input, ticks, bass, keys, lead, drums, voicings, bassLine } = p;
  const tide = family === "tidal-ambient-v1", waltz = family === "chamber-waltz-v1", bossa = family === "bossa-nova-v1";
  const spacious = tide || waltz, reply = replies[family];
  const kit = tide || waltz ? undefined : kits[family];
  if (kit && drums) Object.assign(drums.device.parameters, kit.parameters);
  const cutoff: NativePart["automation"][number]["points"] = [], leadGain: typeof cutoff = [], drumGain: typeof cutoff = [];
  for (const [i, section] of p.sections.entries()) {
    const energy = input.arc[i]!, level = levels[energy], start = section.startBar * ticks, end = section.endBar * ticks;
    const late = end - ticks / 2;
    for (const [points, values] of [[cutoff, filters[energy]], [leadGain, expression[energy]]] as const) {
      points.push({ tick: start, value: values[0], interpolation: "linear" }, { tick: late, value: values[1], interpolation: "linear" });
    }
    if (drums) drumGain.push({ tick: start, value: level, interpolation: "step" },
      { tick: late, value: energy === "break" ? .76 : level * .87, interpolation: "step" });
    for (let bar = section.startBar; bar < section.endBar; bar++) {
      const offset = bar * ticks, local = bar - section.startBar, odd = local % 2 === 1;
      const last = bar === section.endBar - 1, final = bar === voicings.length - 1;
      const chord = voicings[bar]!, root = [bassLine[bar]!], next = bassLine[bar + 1];
      if (final) {
        const roll = tide ? 205 : waltz ? 55 : bossa ? 14 : 0;
        phrase(keys, offset, chord, [[0, ticks - roll * (chord.length - 1) - (spacious ? 96 : 320), .69]], 1, roll);
        if (input.bassLine !== "authored") phrase(bass, offset, root, [[0, ticks - (spacious ? 150 : 580), .73]], 1);
        continue;
      }
      if (kit && p.kit) {
        if (energy === "break") { if (last && input.arc[i+1] === "lift") placeKit(p, "pickup", kit.pickup, bar); }
        else if (energy === "open" || energy === "close") {
          if ((local > 0 && energy === "open") || (local === 0 && energy === "close")) placeKit(p, "open", p.kit.open, bar);
        } else if (local % 4 === 3 || (last && local > 0)) placeKit(p, "turn", kit.turn, bar);
        else placeKit(p, energy, p.kit[energy], bar);
      }
      if (energy === "break") {
        // The first empty measure in the ambient break is intentional. The
        // high signal enters after the underlying chord has had time to decay.
        if (!(tide && (local === 0 || local === 2))) {
          const startTick = waltz ? 420 : tide ? 600 : 960;
          phrase(keys, offset, chord.slice(1), [[startTick, ticks - startTick - (last && !spacious ? 1050 : 610), .63]], level, tide ? 150 : 12);
        }
        continue;
      }
      if (energy === "open" || energy === "close") {
        const attacks: Attack[] = spacious ? [[waltz ? 160 : 230, waltz ? 1910 : 2550, .70]]
          : bossa ? [[252,320,.65],[1942,410,.56]] : [[480,430,.67],[2440,310,.51]];
        phrase(keys, offset, local === 0 && energy === "open" ? chord.slice(1) : chord, attacks, level, reply.spread);
        if (input.bassLine !== "authored" && (odd || energy === "close")) phrase(bass, offset, root, [[0,spacious ? ticks-550 : 805,.77]], level);
        continue;
      }
      const turn = last || local % 4 === 3;
      const release = turn && !spacious ? ticks - 720 : ticks;
      const bassFigure = odd ? reply.bass : p.bassFigure;
      const keyFigure = odd ? reply.keys : p.keysFigure;
      for (const [j, attack] of bassFigure.entries()) {
        if (input.bassLine === "authored" || attack[0] >= release || (input.pocket === "spare" && j % 2 === 1)) continue;
        phrase(bass, offset, root, [attack], level);
      }
      if (input.bassLine !== "authored" && next !== undefined && !spacious && input.pocket !== "spare" && (turn || (odd && input.pocket === "driving"))) {
        // Approach the next harmony by a semitone, leaving room before the downbeat.
        const from = root[0]! < next ? next - 1 : next + 1;
        phrase(bass, offset, [from], [[ticks - 360,210,.56]], level);
      }
      for (const [j, attack] of keyFigure.entries()) {
        if (attack[0] >= release) continue;
        const pitches = j % 2 === 1 && !spacious ? chord.slice(1) : chord;
        // A soft strum and a shorter answer let the melody come through.
        phrase(keys, offset, pitches, [attack], level * (turn ? .92 : 1), tide && !odd ? 152 : reply.spread);
      }
    }
  }
  const end = voicings.length * ticks;
  cutoff.push({ tick: end, value: .30, interpolation: "linear" });
  keys.automation.push({ id: "timbre-arc", target: "device.filter.cutoffFrequencyHz", points: cutoff });
  if (lead) {
    leadGain.push({ tick: end, value: spacious ? .28 : .48, interpolation: "linear" });
    lead.automation.push({ id: "phrase-expression", target: "device.gain", points: leadGain });
  }
  if (drums) drums.automation.push({ id: "kit-accents", target: "device.gain", points: drumGain });
}
