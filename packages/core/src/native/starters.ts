import { z } from "zod";
import { NativeCorrectableError } from "./errors.js";
import { bassRootLine, parseChordSymbol, voiceProgression } from "./harmony.js";
import { nativeDocumentSchema, type NativeDocument, type NativePart } from "./model.js";
import { recipePatch, type SoundPalette } from "./resources.js";
import type { NativeBrief } from "./brief.js";
import { arrangementTemplateIds, arrangementTemplates, backingEdition, originalArrangementTemplates, isStudioEdition, studioTemplates, starterFamilyId, type StarterFamilyId } from "./template-catalog.js";
import { accompanyHook, arrangePerformance, phrase, type Attack, type KitBar } from "./starter-performance.js";
import { isCharacterEffect, starterMix, starterPalette, voiceEnsemble } from "./starter-mix.js";
import { grooveVoicing } from "./starter-grooves.js";
import { phraseVoicing } from "./phrase-editions.js";

// These version IDs describe musical content. Keep the old definition when publishing a new version.
export const starterSchema = z.object({
  id: z.enum(arrangementTemplateIds),
  chords: z.array(z.string().min(1).max(16)).min(1).max(16).describe("One chord symbol per bar"),
  arc: z.array(z.enum(["open", "pocket", "break", "lift", "close"])).min(1).max(24).describe("One per section. lift restores the groove, close thins it."),
  landing: z.string().min(1).max(16).describe("Final-bar chord"),
  pocket: z.enum(["spare", "signature", "driving"]).default("signature"),
  supportKeys: z.boolean().optional().describe("Quiet held chords behind a featured hook, piano or strings"),
  bassLine: z.enum(["starter", "authored"]).optional().describe("authored leaves bass empty for your patterns"),
  lead: z.boolean().default(true).describe("Use part 'lead' for your motifs. Set false for no lead or your own part.")
}).strict();
export type Starter = z.infer<typeof starterSchema>;
type Energy = Starter["arc"][number];
type Structure = { bars: number; sections: NativeDocument["sections"]; tempoBpm?: number | undefined };
const bad = (reason: string) => new NativeCorrectableError("SYMBOLIC_EDIT_INVALID", reason, "Adjust the initial scene or omit starter and compose freely.");

// Discovery only. An exact interpreted meter or incompatible ensemble takes priority.
export function starterSuggestions(direction: string, brief: Pick<NativeBrief, "roles" | "meter"> | null): string[] {
  if (/\b(unmetered|unaccompanied|a cappella|solo (piano|guitar|violin|cello|voice) piece|piano alone)\b/i.test(direction)
      || /^\s*(?:a |an )?solo\b/i.test(direction)) return [];
  const role = (kind: "absent" | "required", name: string) =>
    brief?.roles.some(r => r.kind === kind && r.role === name && !r.section && !r.reduceDensity);
  if (role("absent", "bass") || role("absent", "harmony")) return [];
  const styles = [
    ["drill-v1", /\bdrill\b/i, "staggered backbeat, sliding bass and glass bells"],
    ["liquid-v1", /\b(dnb|drum (?:and|&) bass|liquid funk|drum.?n.?bass)\b/i, "fast rolling breaks and a sustained bass"],
    ["afro-v1", /\bafro[- ]?house\b/i, "interlocked syncopated bass and mallets"],
    ["score-v1", /\b(cinematic electronic|film score|orchestral synth)\b/i, "slow bowed chords with a repeating pulse"],
    ["soul-v1", /\b(r&b|rnb|neo[- ]?soul|soul ballad)\b/i, "late tines and a plucked bass"],

    ["trap-v1", /\b(trap|hoodtrap|phonk|808s?)\b/i, "half-time kit, sustained 808 and occasional legato slides"],
    ["two-step-v1", /\b(uk garage|2[- ]step|two[- ]step)\b/i, "skipping sub bass with swung chord replies"],
    ["dub-v1", /\b(dub reggae|one[- ]drop|dub)\b/i, "one-drop drums and offbeat chords"],
    ["french-house-v1", /\b(french[- ]house|synth[- ]?disco|disco|filter(ed)? house|octave bass)\b/i, "clipped chord stabs and octave bass between kick hits"],
    ["broken-beat-v1", /\b(broken[- ]beat|late rhodes|behind[- ]the[- ]beat)\b/i, "late keys and syncopated bass with space for an answer"],
    ["chamber-waltz-v1", /\b(waltz|in three|three[- ]beat)\b/i, "drumless sustained strings and a glass voice in three"],
    ["synthwave-v1", /\b(synthwave|outrun|retrowave)\b/i, "pulsing eighth-note bass and sustained synth chords"],
    ["bossa-nova-v1", /\b(bossa(?: nova)?)\b/i, "anticipated plucked chords and a lilting bass"],
    ["tidal-ambient-v1", /\b(ambient|soundscape|drone)\b/i, "a drumless four-beat bed with slowly unfolding chords"]
  ] as const;
  const style = "(?:" + styles.map(([, pattern]) => pattern.source).join("|") + ")";
  const excluded = new RegExp("\\b(?:no|not|without|avoid|omit|exclude|(?:do not|don't) (?:use|include))\\s+(?:any |the )?" + style +
    "(?:(?:\\s*,\\s*(?:(?:or|and)\\s+)?|\\s+(?:or|and)\\s+)(?:any |the )?" + style + ")*", "gi");
  const requested = direction.replace(excluded, " ");
  return styles.filter(([id, pattern]) => {
    const instrument = palette[starterFamilyId(id)];
    const beats = instrument.beats;
    return pattern.test(requested) && (!brief?.meter || (brief.meter.numerator === beats && brief.meter.denominator === 4)) &&
      !(instrument.kit ? role("absent", "drums") : role("required", "drums"));
  }).slice(0, 2).map(([id, , reason]) => arrangementTemplates.find(t =>
    isStudioEdition(id) ? t.previousId === id : t.foundationId === id)!.id + " (" + reason + ")");
}

function voice(patches: SoundPalette, id: string, name: string, role: NativePart["role"], recipeId: string, gain: number, pan: number): NativePart {
  const recipe = recipePatch(recipeId, patches);
  return nativeDocumentSchema.shape.parts.element.parse({
    id, name, role, device: recipe.device, gain, pan,
    effects: recipe.effects.map((fx, i) => ({ ...fx, id: `fx-${i + 1}` }))
  });
}

// Sixteenth cells. Kit voices are native on/off steps. Broken-beat keys and bass carry the late pocket.
const houseKit: Record<Energy, KitBar> = {
  open: [[0, 8], [], [6, 14], []], pocket: [[0, 4, 8, 12], [4, 12], [2, 6, 10], [14]],
  break: [[], [], [2, 10], []], lift: [[0, 4, 8, 12], [4, 12], [0, 6, 8, 14], [2, 10]], close: [[0], [4], [2], []]
};
const brokenKit: Record<Energy, KitBar> = {
  open: [[0], [], [6, 14], []], pocket: [[0, 7, 10], [4, 12], [2, 6, 9, 14], []],
  break: [[], [12], [6], []], lift: [[0, 6, 10, 15], [4, 12], [0, 3, 6, 9, 14], [11]], close: [[0], [], [6], []]
};
const waveKit: Record<Energy, KitBar> = {
  open: [[0, 8], [], [6], []], pocket: [[0, 8, 14], [4, 12], [0, 2, 6, 8, 10, 14], []],
  break: [[], [], [10], []], lift: [[0, 6, 8, 14], [4, 12], [0, 2, 4, 8, 10, 12], [6, 14]], close: [[0], [12], [], []]
};
const bossaKit: Record<Energy, KitBar> = {
  open: [[0], [], [4, 12], []], pocket: [[0, 6, 8, 14], [3, 9, 12], [2, 6, 10, 14], []],
  break: [[], [], [4, 12], []], lift: [[0, 6, 8, 14], [3, 6, 12], [0, 2, 4, 8, 10, 12], [14]], close: [[0, 8], [9], [4], []]
};
function drumPhrase(energy: Energy, bar: KitBar): NativeDocument["motifs"][number] {
  const pitches = [36, 38, 42, 46];
  return {
    id: `kit-${energy}`, partId: "drums", name: `Pocket · ${energy}`, lengthTicks: 3840,
    notes: bar.flatMap((cells, lane) => cells.map(cell => ({
      id: `d-${lane}-${cell}`, pitch: pitches[lane]!,
      startTick: cell * 240, durationTicks: 240, velocity: 1
    })))
  };
}

// [tick within bar, duration, velocity, octave displacement]. These figures leave gaps
// for one another. Use literal ticks so the off-grid pushes survive Nexus readback.
const houseBass: Attack[] = [[240, 400, .83], [960, 285, .72], [1680, 210, .65, 1], [2160, 500, .87], [3120, 292, .76]];
const houseKeys: Attack[] = [[480, 215, .65], [1440, 160, .50], [2640, 260, .68], [3360, 185, .54]];
const brokenBass: Attack[] = [[0, 810, .86], [1472, 380, .62], [2208, 790, .81], [3392, 265, .57, 1]];
const brokenKeys: Attack[] = [[528, 755, .63], [1992, 520, .73], [3192, 340, .52]];
const waltzBass: Attack[] = [[0, 2060, .72]];
const waltzKeys: Attack[] = [[192, 2450, .62]];
const waveBass: Attack[] = [[0,340,.80],[480,290,.53],[960,320,.68],[1440,305,.57,1],[1920,365,.77],[2400,270,.52],[2880,310,.69,1],[3360,250,.57]];
const waveKeys: Attack[] = [[0, 1680, .66], [1920, 1540, .55]];
const bossaBass: Attack[] = [[0,700,.80],[1440,320,.46],[1920,740,.71,0,7],[3360,325,.56,0,7]];
const bossaKeys: Attack[] = [[0,320,.66],[722,250,.57],[1692,420,.72],[2630,315,.60],[3352,310,.67]];
const tideBass: Attack[] = [[120, 3020, .61]];
const tideKeys: Attack[] = [[252, 3020, .55]];

const palette = {
  "trap-v1": { beats: 4, tempo: 144, bass: "legato-808", keys: "bright-stabs", lead: "glass-bell", kit: "dry-step-kit", names: ["Sliding 808", "Muted keys", "Hanging bell", "Half-time kit"],
    bassFigure: [[240,1810,.88],[2640,810,.74]], keysFigure: [[960,470,.63],[3130,215,.46]],
    drumBars: { ...houseKit, open: [[0],[],[12],[]], pocket: [[0,10],[8],[2,6,14],[]], lift: [[0,7,11],[8],[0,4,6,10,13,15],[14]] } },
  "two-step-v1": { beats: 4, tempo: 132, bass: "sub-round", keys: "bright-stabs", lead: "pluck-arp", kit: "dry-step-kit", names: ["Skipping sub", "Chopped keys", "Signal pluck", "Switch kit"],
    bassFigure: [[0,660,.85],[1260,360,.68],[2184,540,.80],[3150,240,.64,1]], keysFigure: [[575,140,.68],[1535,215,.57],[2480,145,.73],[3440,190,.61]],
    drumBars: { ...brokenKit, pocket: [[0,10],[4,12],[2,6,9,14],[]], lift: [[0,7,10],[4,12],[2,6,11,14],[9]] } },
  "dub-v1": { beats: 4, tempo: 76, bass: "dusty-bass", keys: "house-stab", lead: "airline", kit: "dry-step-kit", names: ["Sound-system bass", "Offbeat organ", "Lantern reed", "One-drop kit"],
    bassFigure: [[0,1310,.82],[1660,170,.50,0,7],[2160,730,.77],[3140,360,.59,0,7]], keysFigure: [[510,160,.63],[1470,165,.54],[2430,160,.69],[3390,160,.49]],
    drumBars: { ...brokenKit, open: [[8],[],[6,14],[]], pocket: [[8],[8],[2,6,10,14],[]], lift: [[8,14],[8],[2,6,10],[14]] } },
  "french-house-v1": { beats: 4, tempo: 118, bass: "rubber-pulse", keys: "house-stab", lead: "soft-lead", kit: "punchy-step-kit", names: ["Octave rubber", "Prism stabs", "Ribbon lead", "Club kit"], bassFigure: houseBass, keysFigure: houseKeys, drumBars: houseKit },
  "broken-beat-v1": { beats: 4, tempo: 86, bass: "dusty-bass", keys: "lofi-keys", lead: "glass-bell", kit: "dry-step-kit", names: ["Felt bass", "Late Rhodes", "Copper tine", "Side-street kit"], bassFigure: brokenBass, keysFigure: brokenKeys, drumBars: brokenKit },
  "chamber-waltz-v1": { beats: 3, tempo: 78, bass: "held-bass", keys: "string-swell", lead: "soft-glass", kit: null, names: ["Bowed foundation", "Veiled strings", "Porcelain voice", ""], bassFigure: waltzBass, keysFigure: waltzKeys, drumBars: null },
  "synthwave-v1": { beats: 4, tempo: 104, bass: "rubber-pulse", keys: "warm-pad", lead: "soft-lead", kit: "punchy-step-kit", names: ["Tail-light bass", "Horizon pad", "Violet lead", "Highway kit"], bassFigure: waveBass, keysFigure: waveKeys, drumBars: waveKit },
  "bossa-nova-v1": { beats: 4, tempo: 112, bass: "low-hollow", keys: "pluck-arp", lead: "airline", kit: "dry-step-kit", names: ["Round bass", "Patio plucks", "Breeze lead", "Courtyard kit"], bassFigure: bossaBass, keysFigure: bossaKeys, drumBars: bossaKit },
  "tidal-ambient-v1": { beats: 4, tempo: 66, bass: "held-bass", keys: "drifting-haze", lead: "glass-bell", kit: null, names: ["Deep current", "Tide chords", "Beacon bells", ""], bassFigure: tideBass, keysFigure: tideKeys, drumBars: null }
} as const satisfies Record<StarterFamilyId, { beats: number; tempo: number; bass: string; keys: string; lead: string; kit: string | null; names: string[]; bassFigure: readonly Attack[]; keysFigure: readonly Attack[]; drumBars: Record<Energy, KitBar> | null }>;

const studioVoices = {
  "soul-v1": { bass: "finger-low", keys: "smoke-tines", lead: "ember-reed", names: ["Finger bass", "Smoked tines", "Reed solo", "Late backbeat"] },
  "liquid-v1": { bass: "reese-low", keys: "silk-pad", lead: "high-arc", kit: "break-kit", names: ["Rolling low end", "Silk chords", "Arc lead", "Skip break"] },
  "afro-v1": { bass: "muted-low", keys: "hollow-organ", lead: "wood-bell", kit: "rim-kit", names: ["Muted bass", "Offbeat organ", "Wood melody", "Rim and kick"] },
  "drill-v1": { bass: "slide-low", keys: "worn-tape", lead: "rain-bell", names: ["Velvet slide", "Tape chords", "Rain bell", "Staggered kit"] },
  "score-v1": { bass: "held-bass", keys: "film-strings", lead: "low-brass", names: ["Pedal bass", "Wide strings", "Horn theme", ""] }
} as const;

export function arrangeStarter(input: Starter, structure: Structure, requestedMeter?: NativeDocument["meter"], patches = starterPalette(input.id)) {
  const backing = backingEdition(input.id);
  const developed = backing !== input.id;
  if (developed) input = { ...input, id: backing };
  const family = starterFamilyId(input.id);
  const edition = studioTemplates.find(t => t.id === input.id);
  const sound = edition ? { ...palette[family], ...studioVoices[edition.id], tempo: edition.bpm } : palette[family];
  const house = family === "french-house-v1", waltz = sound.beats === 3;
  const ambient = family === "tidal-ambient-v1";
  const spacious = waltz || ambient;
  const meter = { numerator: sound.beats, denominator: 4 as const };
  if (requestedMeter && (requestedMeter.numerator !== meter.numerator || requestedMeter.denominator !== 4)) throw bad("Starter and requested meter differ.");
  if (input.arc.length !== structure.sections.length) throw bad("Each section needs one starter arc entry.");
  const ordered = structure.sections.every((section, i, sections) =>
    section.startBar === (sections[i - 1]?.endBar ?? 0) && section.endBar > section.startBar && section.endBar <= structure.bars);
  if (!ordered || structure.sections.at(-1)?.endBar !== structure.bars)
    throw bad("Sections must cover the arrangement in order, starting at bar index 0.");
  const ticks = sound.beats * 960;
  const parse = (symbol: string) => {
    try { return parseChordSymbol(symbol); }
    catch (error) { throw bad(error instanceof Error ? error.message : "Unreadable starter chord."); }
  };
  const cycle = input.chords.map(parse);
  const landing = parse(input.landing);
  const chords = Array.from({ length: structure.bars }, (_, i) => i === structure.bars - 1 ? landing : cycle[i % cycle.length]!);
  // A single octave keeps repeated sub notes at the same weight. In
  // Counterweight this also lets G1 walk down to D1 without jumping to D2.
  const roots = chords.map(c => c.bass);
  const bassLine = input.id === "trap-v3" || input.id === "drill-v1" || input.id === "liquid-v1" ? bassRootLine(roots, 26, 37)
    : input.id === "broken-beat-v4" ? bassRootLine(roots, 34, 45)
    : family === "trap-v1" ? bassRootLine(roots, 28, 43) : bassRootLine(roots, 36, 51);
  const mix = starterMix(input.id);
  // Leave the upper octave to the hook. Retain two full octaves for inversions
  // and doubled roots when the producer writes its own chord cycle.
  const lowKeys = house || family === "broken-beat-v1" || waltz;
  const register: [number, number] = mix ? (lowKeys ? [47, 70] : [49, 72]) : (spacious ? [54, 78] : [53, 77]);
  const voicings = voiceProgression(chords, { register, voices: 4, style: spacious ? "open" : "close", extensions: "as-written" });
  if (input.id === "trap-v3" || input.id === "broken-beat-v4") {
    for (const [i, chord] of chords.entries()) voicings[i] = grooveVoicing(input.id, chord.symbol, voicings[i]!);
  }
  if (developed) for (const [i, chord] of chords.entries())
    voicings[i] = phraseVoicing(backing, chord.symbol, voicings[i]!);
  const bass = voice(patches, "bass", sound.names[0], "bass", sound.bass, spacious ? .54 : .71, 0);
  const keys = voice(patches, "keys", sound.names[1], "harmony", sound.keys, mix?.keys ?? (spacious ? .50 : .52), -.13);
  const parts = [bass, keys];
  const lead = input.lead ? voice(patches, "lead", sound.names[2], "melody", sound.lead, mix?.lead ?? .57, .12) : undefined;
  if (lead) parts.push(lead);
  const drums = sound.kit ? voice(patches, "drums", sound.names[3], "percussion", sound.kit, mix?.kit ?? (house ? .72 : .62), 0) : undefined;
  if (drums) parts.push(drums);
  if (mix) {
    keys.effects = keys.effects.filter(isCharacterEffect);
    voiceEnsemble(input.id, bass, keys, lead, patches);
    // Keep a short scoop on the fast pickups. The full slide obscures
    // their starts in Studio. Leave older editions and bass glides alone.
    if (developed && lead && (input.id === "soul-v1" || input.id === "french-house-v3")) {
      lead.device.parameters.glideMs = input.id === "soul-v1" ? 14 : 9;
    }
    if (developed && input.id === "chamber-waltz-v3") {
      keys.device.parameters["envelopeMain.attackTimeNormalized"] = .36;
      bass.device.parameters["envelopeMain.attackTimeNormalized"] = .17;
      bass.gain = .43;
    }
    if (lead) lead.effects = lead.effects.filter(isCharacterEffect);
  }
  const motifs: NativeDocument["motifs"] = [];
  if (!originalArrangementTemplates.some(template => template.id === input.id)) {
    arrangePerformance({ family, input, sections: structure.sections, ticks, bass, keys, lead, drums, motifs,
      bassLine, voicings, bassFigure: sound.bassFigure, keysFigure: sound.keysFigure, kit: sound.drumBars }, patches, developed);
    if (input.supportKeys) accompanyHook(keys, structure.sections, input.arc, voicings, ticks);
    return { parts, motifs, meter, tempo: structure.tempoBpm ?? sound.tempo, space: spacious ? "hall" as const : "room" as const };
  }
  const curve: NativePart["automation"][number]["points"] = [];
  const kitGain: typeof curve = [];
  for (const [idx, section] of structure.sections.entries()) {
    const energy = input.arc[idx]!;
    const level = { open: .70, pocket: .91, break: .60, lift: 1, close: .74 }[energy];
    const cutoff = { open: .39, pocket: .61, break: .31, lift: .78, close: .47 }[energy];
    curve.push({ tick: section.startBar * ticks, value: cutoff, interpolation: "linear" });
    if (drums && sound.drumBars) {
      const signature = sound.drumBars[energy];
      const drumBar: KitBar = input.pocket === "spare"
        ? [signature[0], signature[1], signature[2].filter((_, i) => i % 2 === 0), []]
        : signature;
      const motif = drumPhrase(energy, drumBar);
      if (!motifs.some(m => m.id === motif.id)) motifs.push(motif);
      const end = Math.min(section.endBar, structure.bars - 1);
      for (let bar = section.startBar; bar < end; bar += 64)
        drums.placements.push({ id: `kit-at-${bar}`, motifId: motif.id, startTick: bar * ticks, repeats: Math.min(64, end - bar), transpose: 0 });
      if (input.id === "broken-beat-v1" && end > section.startBar) {
        // Beatbox8 steps are boolean. Shape the channel around the last backbeat
        // and pickup independently of note velocity. At most three points per section.
        const lastBar = (end - 1) * ticks;
        kitGain.push({ tick: section.startBar * ticks, value: .62 * level, interpolation: "step" },
          { tick: lastBar + 2880, value: .70 * level, interpolation: "step" },
          { tick: lastBar + 3360, value: .46 * level, interpolation: "step" });
      }
    }
    for (let bar = section.startBar; bar < section.endBar; bar++) {
      const offset = bar * ticks, chord = voicings[bar]!, root = [bassLine[bar]!];
      if (bar === structure.bars - 1) {
        phrase(keys, offset, chord, [[0, ticks - 120, .67]], 1);
        phrase(bass, offset, root, [[0, ticks - 360, .72]], 1);
        continue;
      }
      if (energy === "break") {
        phrase(keys, offset, chord, [[waltz ? 480 : 960, ticks - 1080, .62]], level);
        continue;
      }
      if (energy === "open" || energy === "close") {
        phrase(keys, offset, chord, spacious ? sound.keysFigure : [[480, 650, .68], [2400, 390, .53]], level, ambient ? 80 : 0);
        if (energy === "close" || bar % 2 === 1) phrase(bass, offset, root, [[0, spacious ? 1740 : 730, .78]], level);
        continue;
      }
      const figure = sound.bassFigure;
      const attacks = input.pocket === "spare" ? figure.filter((_, i) => i % 2 === 0) : figure;
      if (!(waltz && input.pocket === "spare" && bar % 2 === 1)) phrase(bass, offset, root, attacks, level);
      if (input.pocket === "driving" && bar % 2 === 1)
        phrase(bass, offset, root, waltz ? [[2160, 180, .54]] : [[3660, 132, .54, 1]], level);
      phrase(keys, offset, chord, sound.keysFigure, level, ambient ? 100 : input.id === "bossa-nova-v1" ? 12 : 0);
      if (energy === "lift" && bar % 2 === 1) {
        if (waltz) phrase(bass, offset, root, [[2400, 360, .50, 1]], level);
        else phrase(keys, offset, [chord.at(-1)!], [[3672, 120, .50]], level);
      }
    }
  }
  curve.push({ tick: structure.bars * ticks, value: .35, interpolation: "linear" });
  keys.automation.push({ id: "timbre-arc", target: "device.filter.cutoffFrequencyHz", points: curve });
  if (drums && kitGain.length) drums.automation.push({ id: "kit-accents", target: "gain", points: kitGain });
  if (input.bassLine === "authored") bass.notes = [];
  if (input.supportKeys) accompanyHook(keys, structure.sections, input.arc, voicings, ticks);
  return { parts, motifs, meter, tempo: structure.tempoBpm ?? sound.tempo, space: spacious ? "hall" as const : "room" as const };
}
