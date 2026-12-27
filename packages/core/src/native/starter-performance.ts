import type { NativeDocument, NativePart } from "./model.js";
import type { Starter } from "./starters.js";
import type { StarterFamilyId } from "./template-catalog.js";
import { starterMix } from "./starter-mix.js";
import { keysFilter, numericControl } from "./automation-values.js";
import { heisenbergCutoff, type SoundPalette } from "./resources.js";
import { studioBar } from "./studio-scores.js";
import { isStudioEdition } from "./template-catalog.js";
import { grooveBar, quietHats } from "./starter-grooves.js";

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

// Optional accompaniment for a foreground piano, pluck or arranged strings.
// Keep each style's first accent, existing rests and final cadence. Sustain
// the inner voices instead of filling the hook with repeated block chords.
export function accompanyHook(keys: NativePart, sections: NativeDocument["sections"], arc: Energy[], voicings: number[][], ticks: number) {
  // A held MIDI chord can still disappear on a stab patch. Keep the attack
  // and filter movement, but give the quiet section a sustaining instrument.
  const patch = keys.device.parameters;
  if (keys.device.type === "heisenberg" && (patch["envelopeMain.sustainFactor"] ?? 1) < .48)
    patch["envelopeMain.sustainFactor"] = .48;
  const bars = Map.groupBy(keys.notes, n => Math.floor(n.startTick / ticks));
  keys.notes = [];
  for (const [i, section] of sections.entries()) {
    const energy = arc[i]!;
    for (let bar = section.startBar; bar < section.endBar; bar++) {
      const notes = bars.get(bar);
      if (!notes?.length) continue;
      if (bar === voicings.length - 1) { keys.notes.push(...notes); continue; }
      const offset = bar * ticks, local = bar - section.startBar;
      const turn = bar === section.endBar - 1 || local % 4 === 3;
      const chord = voicings[bar]!;
      const start = notes[0]!.startTick - offset;
      // Leave the pickup clear. On alternate lifted bars the upper voices
      // answer after the long chord releases, ahead of the next downbeat.
      const answer = energy === "lift" && local % 2 === 0 && !turn && start < ticks / 3;
      const release = ticks - (answer ? 1350 : turn ? 790 : 330);
      const velocity = { open: .52, pocket: .50, break: .56, lift: .59, close: .43 }[energy];
      const duration = Math.min(ticks - start - 60, Math.max(190, release - start));
      if (duration < 1) { keys.notes.push(...notes); continue; }
      phrase(keys, offset, chord, [[start, duration, velocity * (local % 2 ? .90 : 1)]], 1, 12);
      if (answer) phrase(keys, offset, chord.slice(-2), [[ticks - 950, 405, .43]], 1, 16);
    }
  }
}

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

// When the rhythm section rests, let one familiar subdivision carry the pulse.
// A short instrument needs fresh attacks. Strings can connect on a single bow.
const breakKeys: Record<StarterFamilyId, Attack[]> = {
  "french-house-v1": [[0,360,.65],[484,312,.74],[1450,215,.55],[2160,170,.44],[2638,426,.72],[3355,258,.58]],
  "broken-beat-v1": [[68,1240,.72],[1690,720,.62],[2680,956,.68]],
  "chamber-waltz-v1": [[20,2640,.67]],
  "synthwave-v1": [[15,3630,.73]],
  "bossa-nova-v1": [[18,458,.70],[722,344,.57],[1692,488,.73],[2654,452,.55],[3340,312,.63]],
  "tidal-ambient-v1": [[0,3260,.52]],
  "two-step-v1": [[48,320,.68],[575,230,.52],[1540,385,.71],[2256,225,.54],[2982,260,.64],[3464,170,.48]],
  "dub-v1": [[512,264,.77],[1482,240,.55],[2424,355,.72],[3380,262,.49]],
  "trap-v1": [[0,790,.66],[1435,305,.49],[2184,475,.60],[3140,304,.50]]
};

// New downbeat, then answer the bass in the spaces between its attacks.
// Only the return gets these voicings. Follow the supplied chords and leave
// spare requests, the lead, and the player's own bass line alone.
const liftKeys: Record<StarterFamilyId, Attack[]> = {
  "french-house-v1": [[12,351,.76],[493,320,.65],[1458,276,.75],[2224,204,.48],[2640,430,.81],[3365,186,.60]],
  "broken-beat-v1": [[104,1072,.76],[1464,252,.48],[1980,876,.72],[3110,530,.62]],
  "chamber-waltz-v1": [[32,1234,.75],[1550,971,.64]],
  "synthwave-v1": [[96,1210,.81],[1490,276,.52],[2020,1520,.76]],
  "bossa-nova-v1": [[24,580,.72],[798,328,.61],[1668,568,.76],[2630,388,.56],[3340,366,.72]],
  "tidal-ambient-v1": [[42,3260,.67]],
  "two-step-v1": [[48,255,.71],[574,270,.77],[1514,222,.63],[2248,270,.78],[2988,178,.51],[3460,258,.69]],
  "dub-v1": [[479,263,.74],[1458,214,.64],[1716,95,.44],[2440,258,.80],[3358,149,.54]],
  "trap-v1": [[32,668,.64],[1758,255,.48],[2436,392,.57]]
};

// Ease the percussion back in with the old subdivision before the first
// backbeat. Keep the last sixteenth clear for the downbeat in straight time.
const pickups: Partial<Record<KitFamily, KitBar>> = {
  "french-house-v1": [[], [10, 12], [2, 6, 9], [14]],
  "two-step-v1": [[], [9, 15], [2, 6, 11, 13], []],
  "synthwave-v1": [[], [8, 12, 14], [0, 4, 6, 10], []],
  "trap-v1": [[], [8], [2, 6, 12, 13, 14], []]
};

export function arrangePerformance(p: Performance, palette: SoundPalette, developed = false) {
  const { family, input, ticks, bass, keys, lead, drums, voicings, bassLine } = p;
  const tide = family === "tidal-ambient-v1", waltz = family === "chamber-waltz-v1", bossa = family === "bossa-nova-v1";
  const spacious = tide || waltz, reply = replies[family];
  const mix = starterMix(input.id);
  const kit = tide || waltz ? undefined : kits[family];
  if (kit && drums) Object.assign(drums.device.parameters, kit.parameters);
  if (drums && input.id === "broken-beat-v4") Object.assign(drums.device.parameters, {
    "bassdrum.gain": .96, "bassdrum.decay": .34, "snaredrum.tone": .47, "snaredrum.snappy": .73
  });
  if (drums && input.id === "trap-v3") Object.assign(drums.device.parameters, {
    "bassdrum.gain": .98, "bassdrum.decay": .18, "snaredrum.snappy": .74
  });
  if (drums && isStudioEdition(input.id)) {
    Object.assign(drums.device.parameters, { "closedHihat.gain": input.id === "liquid-v1" ? .43 : .53,
      "openHihat.gain": .42, "bassdrum.gain": .94 });
  }
  if (drums && mix?.snare !== undefined) drums.device.parameters["snaredrum.gain"] = mix.snare;
  const cutoff: NativePart["automation"][number]["points"] = [], leadGain: typeof cutoff = [], drumGain: typeof cutoff = [];
  const hatDips: typeof drumGain = [];
  for (const [i, section] of p.sections.entries()) {
    const energy = input.arc[i]!, start = section.startBar * ticks, end = section.endBar * ticks;
    const bridge = mix && energy === "break";
    const lifted = mix && energy === "lift" && input.pocket !== "spare";
    const pullBack = bridge && (family === "trap-v1" || family === "french-house-v1" || family === "dub-v1");
    const level = bridge ? (pullBack ? .69 : .81) : mix && energy === "pocket" ? .87 : levels[energy];
    const late = end - ticks / 2;
    const tone = bridge ? [pullBack ? .33 : .46, .71] as const : filters[energy];
    const melody = bridge ? [.81, .91] as const : expression[energy];
    for (const [points, values] of [[cutoff, tone], [leadGain, melody]] as const) {
      points.push({ tick: start, value: values[0], interpolation: "linear" }, { tick: late, value: values[1], interpolation: "linear" });
    }
    if (drums) drumGain.push({ tick: start, value: bridge ? .58 : level, interpolation: "step" },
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
      if (isStudioEdition(input.id)) {
        const line = studioBar(input.id, local, energy, last, input.pocket === "spare", developed);
        if (line.kit) placeKit(p, line.slot, line.kit, bar);
        if (input.bassLine !== "authored") phrase(bass, offset, root, line.bass, level);
        for (const [index, attack] of line.keys.entries()) {
          const pitches = developed && index > 0 ? chord.slice(-2) : chord;
          phrase(keys, offset, pitches, [attack], level, input.id === "soul-v1" ? 21 : 9);
        }
        continue;
      }
      if (input.id === "broken-beat-v4" || input.id === "trap-v3") {
        const line = grooveBar({ id: input.id, energy, nextEnergy: input.arc[i+1], pocket: input.pocket,
          local, last, hasOpeningBell: !!lead && bar === 0, root: root[0]!, next, chord });
        if (line.kit) {
          placeKit(p, line.kit[0], line.kit[1], bar);
          if (input.pocket !== "spare") for (const cell of quietHats(input.id, line.kit[0])) {
            const tick = offset + 240 * cell;
            hatDips.push({ tick: tick - 24, value: level * .53, interpolation: "step" },
              { tick: tick + 212, value: level, interpolation: "step" });
          }
        }
        if (input.bassLine !== "authored") phrase(bass, offset, root, line.bass, level);
        for (const [j, attack] of line.keys.entries())
          phrase(keys, offset, j === 0 ? chord : chord.slice(-2), [attack], level, family === "trap-v1" ? 10 : 17);
        continue;
      }
      if (kit && p.kit) {
        if (energy === "break") {
          if (last && input.arc[i+1] === "lift") {
            const fill = mix && !spacious ? pickups[family] : undefined;
            placeKit(p, "pickup", fill ?? kit.pickup, bar);
          }
        }
        else if (energy === "open" || energy === "close") {
          if ((local > 0 && energy === "open") || (local === 0 && energy === "close")) placeKit(p, "open", p.kit.open, bar);
        } else if (local % 4 === 3 || (last && local > 0)) placeKit(p, "turn", kit.turn, bar);
        else if (lifted && family === "trap-v1") {
          // The regular snare on three anchors the hat double and the late kick.
          placeKit(p, "lift", [[0,7,11],[8],[0,2,3,4,6,9,10,12,13,15],[14]], bar);
        } else placeKit(p, energy, p.kit[energy], bar);
      }
      if (bridge) {
        const spread = tide ? 164 : reply.spread;
        for (const [j, attack] of breakKeys[family].entries()) {
          if (j && ((input.pocket === "spare" && j % 2) || (last && attack[0] >= ticks - 720))) continue;
          // Full harmony on the accent, upper voices between. Leave the end
          // of the last measure open for the drum pickup and returning bass.
          const pitches = j === 0 ? chord : j % 2 ? chord.slice(2) : chord.slice(1);
          phrase(keys, offset, pitches, [attack], level * (odd && j === 0 ? .9 : 1), spread);
        }
        continue;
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
        // Let the three bell notes speak before the first answer. The next
        // measure still introduces the low line and the two hat taps.
        if (input.id === "trap-v2" && lead && bar === 0 && energy === "open") {
          phrase(keys, offset, chord, [[3110, 310, .56]], level, reply.spread);
          continue;
        }
        const attacks: Attack[] = mix && !spacious ? breakKeys[family].filter(([tick], j) =>
          (input.pocket !== "spare" || j % 2 === 0) && (odd ? j !== 1 : tick < ticks - 600))
          : spacious ? [[waltz ? 160 : 230, waltz ? 1910 : 2550, .70]]
          : bossa ? [[252,320,.65],[1942,410,.56]] : [[480,430,.67],[2440,310,.51]];
        phrase(keys, offset, local === 0 && energy === "open" ? chord.slice(1) : chord, attacks, level, reply.spread);
        if (input.bassLine !== "authored" && (odd || energy === "close")) phrase(bass, offset, root, [[0,spacious ? ticks-550 : 805,.77]], level);
        continue;
      }
      const turn = last || local % 4 === 3;
      const release = turn && !spacious ? ticks - 720 : ticks;
      const bassFigure = odd ? reply.bass : p.bassFigure;
      const keyFigure = odd ? reply.keys : lifted ? liftKeys[family] : p.keysFigure;
      for (const [j, attack] of bassFigure.entries()) {
        if (input.bassLine === "authored" || attack[0] >= release || (input.pocket === "spare" && j % 2 === 1)) continue;
        // Lean on the returning downbeat, then make the second bar lighter.
        phrase(bass, offset, root, [attack], lifted ? (odd ? .92 : j === 0 ? 1.10 : 1) : level);
      }
      const intoRest = mix && last && input.arc[i+1] === "break";
      if (!intoRest && input.bassLine !== "authored" && next !== undefined && !spacious && input.pocket !== "spare" && (turn || (odd && input.pocket === "driving"))) {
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
  if (palette === "studio") {
    // Open a dark chord around 370 Hz, then leave room for the lift near
    // 3.4 kHz. Interpolation happens on Heisenberg's logarithmic lane.
    for (const point of cutoff) {
      const hz = 370 * (3400 / 370) ** ((point.value - .30) / .64);
      point.value = keysFilter.toAutomationValue(heisenbergCutoff(hz));
    }
  }
  keys.automation.push({ id: "timbre-arc", target: "device.filter.cutoffFrequencyHz", points: cutoff });
  if (lead) {
    leadGain.push({ tick: end, value: spacious ? .28 : .48, interpolation: "linear" });
    lead.automation.push({ id: "phrase-expression", target: "device.gain", points: leadGain });
  }
  // Longer custom forms may exceed the lane budget. Keep the whole section
  // arc in that case rather than applying accents only to the first bars.
  if (hatDips.length && drumGain.length + hatDips.length <= 128) {
    drumGain.push(...hatDips);
    drumGain.sort((a,b) => a.tick - b.tick);
  }
  if (drums) drums.automation.push({ id: "kit-accents", target: "device.gain", points: drumGain });
  // Keep softer attacks distinct without turning a half-level accent into
  // an 18 dB dip. Only convert the contours authored in this performance.
  if (palette === "studio") {
    for (const [part, points] of [[lead, leadGain], [drums, drumGain]] as const) {
      if (!part) continue;
      const gain = numericControl(part.device.type, "gain");
      for (const point of points) point.value = gain.toAutomationValue(point.value ** 1.5);
    }
  }
}
