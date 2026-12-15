import type { Attack, KitBar } from "./starter-performance.js";
import type { Starter } from "./starters.js";

// Voicings for the two written tunes. Keep the ninth above the third and
// spread the low voices. Other chords still use the producer's voice leading.
type Edition = "broken-beat-v4" | "trap-v3";
const shapes: Record<Edition, Record<string, number[]>> = {
  "broken-beat-v4": {
    Ebmaj9: [51,55,58,62,65], Abmaj7: [51,56,60,67], Fm9: [53,56,63,67],
    Bb13: [50,56,60,67], Cm9: [51,58,62,67], Gm7: [55,58,62,65],
    Bb7sus4: [53,58,63,68], "Eb6/9": [51,58,60,65,67]
  },
  "trap-v3": {
    Gm7: [50,55,58,65], Ebmaj7: [51,58,62,67], "Bb/F": [53,58,62,65],
    D7: [50,54,60,69], Cm7: [48,55,58,63], D7sus4: [50,57,60,67], Gm: [50,55,58,62]
  }
};

export function grooveVoicing(id: Edition, symbol: string, fallback: number[]) {
  return Object.hasOwn(shapes[id], symbol) ? shapes[id][symbol]! : fallback;
}

type Slot = "open" | "pocket" | "turn" | "pickup" | "lift";
// Alternate two bars within the same five Beatbox8 slots. Pitch, duration
// and dynamics live in the instruments playing against these boolean steps.
const patterns: Record<Edition, Record<Slot, KitBar>> = {
  "broken-beat-v4": {
    open: [[0,10],[12],[2,6,11,14],[]],
    pocket: [[0,7,10],[4,12],[0,2,5,6,8,10,14,15],[]],
    turn: [[0,6,9],[4,12],[0,2,6,7,10,13],[14]],
    pickup: [[],[12],[6,10,13,15],[14]],
    lift: [[0,3,7,10],[4,12],[0,2,5,6,8,11,12,15],[14]]
  },
  "trap-v3": {
    open: [[],[],[10,14],[]],
    pocket: [[0,6,11],[8],[0,2,4,6,8,10,12,14],[]],
    turn: [[0,7,12],[8],[0,2,4,5,6,10,12,13,15],[14]],
    pickup: [[],[8],[4,6,10,12,13,14,15],[]],
    lift: [[0,3,6,11],[8],[0,2,4,6,7,8,10,12,13,14,15],[5]]
  }
};

type GrooveBar = { kit?: [Slot, KitBar]; bass: Attack[]; keys: Attack[] };

// Only dip the isolated closed hats. Return to the normal level before the
// next sixteenth, including when the next hit is the backbeat or a kick.
export function quietHats(id: Edition, slot: Slot) {
  if (slot === "open" || slot === "pickup") return [];
  const cells = id === "trap-v3"
    ? { pocket: [2,10], turn: [5,13], lift: [7,13] }
    : { pocket: [5,8], turn: [7,13], lift: [5,11] };
  return cells[slot];
}

type BarContext = {
  id: Edition; energy: Starter["arc"][number]; nextEnergy: Starter["arc"][number] | undefined;
  pocket: Starter["pocket"]; local: number; last: boolean; hasOpeningBell: boolean;
  root: number; next: number | undefined; chord: number[];
};

// Tick positions are relative to a 3840-tick bar. The first keys attack is
// the voicing, the others just its upper notes. Leave the next kick clear.
export function grooveBar({ id, energy, nextEnergy, pocket, local, last, hasOpeningBell, root, next, chord }: BarContext): GrooveBar {
  const trap = id === "trap-v3", odd = local % 2 === 1;
  const spare = pocket === "spare", lift = energy === "lift";
  const kit = (slot: Slot): [Slot, KitBar] => [slot, patterns[id][slot]];
  if (energy === "open" || energy === "close") {
    const enter = energy === "open" ? odd : local === 0;
    return {
      ...(enter ? { kit: kit("open") } : {}),
      bass: !enter ? [] : trap ? [[80,2130,.76]] : [[22,842,.79],[2420,818,.70]],
      keys: trap && hasOpeningBell && energy === "open" ? [[3072,574,.65]]
        : trap ? [[66,2610,.68]] : [[42,1430,.79],[2194,890,.58]]
    };
  }
  if (energy === "break") {
    return {
      ...(last && nextEnergy === "lift" ? { kit: kit("pickup") } : {}),
      bass: [],
      keys: last ? [[38,trap ? 2480 : 2930,.78]] : odd ? [[64,2920,.68]] : [[44,1710,.77],[2240,1000,.56]]
    };
  }
  const slot = odd ? "turn" : !spare && (lift || pocket === "driving") ? "lift" : "pocket";
  let bass: Attack[], keys: Attack[];
  if (trap) {
    // Let the first kick speak on its own. The second bar occupies the
    // space after the snare. Only the first reply of a phrase glides.
    bass = odd ? [[60,1510,.81],[1700,770,.66],[2910,690,.77]]
      : [[240,1030,.86],[1490,780,.74],[2670,940,.81]];
    if (odd && local === 1 && !last && !spare) {
      bass[2] = [2910,523,.78];
      bass.push([3330,355,.65,1]);
    }
    keys = odd ? [[505,1660,.62],[2980,332,.43]] : [[33,1290,.70],[2170,405,.49]];
  } else {
    // Answer the octave with a chord tone on the next pass. Check the
    // actual voicing so an altered chord never acquires a stray fifth.
    const rise = local % 4 === 2 && chord.some(pitch => (pitch - root) % 12 === 7) ? 7 : 12;
    bass = odd ? [[22,885,.82],[1464,356,.73],[2180,830,.85]]
      : [[21,803,.86],[1700,358,.67,0,rise],[2424,845,.82]];
    keys = odd ? [[536,1190,.72],[2700,497,.51]] : [[62,1350,.77],[1740,609,.55]];
    if (lift && !spare && !odd) keys.push([3132,343,.47]);
  }
  if (!odd && slot === "lift") {
    bass[0] = trap ? [240,409,.86] : [21,596,.86];
    bass.splice(1, 0, [747,291,.55]);
  }
  if (spare) {
    bass = [bass[0]!, bass[2]!];
    keys = keys.slice(0, 1);
  } else if (next !== undefined && Math.abs(next - root) > 1 && odd && !(last && nextEnergy === "break")) {
    const approach = next - root + (next > root ? -1 : 1);
    if (!trap) bass.push([3396,299,.58,0,approach]);
    else if (local % 4 === 3) {
      bass[2] = [2910,361,.75];
      bass.push([3390,297,.60,0,approach]);
    }
  }
  return { kit: kit(slot), bass, keys };
}
