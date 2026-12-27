import { z } from "zod";
import { channelGain, channelPan, numericControl, sendGain } from "./automation-values.js";
import { canonicalHash } from "../domain/hash.js";
import { BEATBOX_PATTERN_SLOTS, analyzeNativeSection, applyNativeOperations, barTicks, materializedNotes, NATIVE_PPQ, nativeDocumentSchema, nativeOperationSchema, nativeParameterRanges, automatableDeviceFields, automatableEffectFields, type NativeDocument, type NativeOperation } from "./model.js";
import { NativeCorrectableError, NativeUnknownIdError } from "./errors.js";
import { bassHits, bassPatterns, bassRegisters, bassRootLine, compHits, compPatterns, feelChangesMaterial, feelFor, nativeFeelSchema, nativeKeySchema, parseChordSymbol, scaleOf, voiceProgression, voicingRegisters, type ChordSpan, type CycleGrid, type NativeChord, type NativeFeel, type PatternHit, type VoicingOptions } from "./harmony.js";
import { gmDrumKits, matchingLocalRecipe, nativePresetRecipes, readNativeRecipe, recipePatch, type SoundPalette } from "./resources.js";
import { compileDrumGroove, drumGrooveBody } from "./groove-tools.js";
import { grooveCatalog } from "./grooves.js";
import { arrangeStarter, starterSchema } from "./starters.js";
import { phraseReturns, starterMix, starterPalette } from "./starter-mix.js";
import { arrangement, arrangeParts, compileArrangement, compileTransposition, noteRows, transposeParts } from "./arrangement-tools.js";

const stepKey = z.string().regex(/^[a-z0-9-]{1,96}$/);
const id = nativeDocumentSchema.shape.parts.element.shape.id;
const motifSchema = nativeDocumentSchema.shape.motifs.element;
// Compact wire representation only: canonical music still has stable note IDs
// and exact validated values. No rhythmic/pitch choices are inferred.
const compactPattern = motifSchema.omit({ notes: true }).extend({
  feel: nativeFeelSchema.optional().describe("Swing/humanize when built; MIDI parts only, not Beatbox8"),
  events: noteRows
});
export const inspectionScope = z.object({ sectionIds: z.array(id).max(3).default([]), soundPartIds: z.array(id).max(3).default([]) });

// Symbolic shortcuts. The model chooses chords, pattern, register, feel or a
// recipe; deterministic code expands them into ordinary validated operations
// (harmonizeSection, sequenceSectionPattern, addNotes, setDevice, addEffect) before the
// step is stored, so history stays explicit notes and settings.
const recipeIds = nativePresetRecipes.map((recipe) => recipe.id) as [string, ...string[]];
const chordProgressionBody = z.object({
  sectionIds: z.array(id).min(1).max(8).describe("Repeats through each section"),
  key: nativeKeySchema.optional().describe("Tonic and mode for extensions and walking approaches"),
  chords: z.array(z.object({ symbol: z.string().min(1).max(16).describe("Chord symbol with optional extension or slash bass"), bars: z.number().min(0.25).max(16) }).strict()).min(1).max(16).describe("Rhythmic cycles allow 8 bars, 192 comp and 96 bass notes. For longer cycles use sustain or motifs."),
  // Voiced automatically with smooth voice leading.
  comp: z.object({ partId: id, pattern: z.enum(compPatterns).default("sustain"), register: z.enum(["low", "mid", "high"]).default("mid"), voices: z.number().int().min(3).max(5).default(4),
    style: z.enum(["close", "open", "shell"]).default("close"), extensions: z.enum(["as-written", "sevenths", "ninths"]).default("as-written"), velocity: z.number().min(0.05).max(1).default(0.55) }).strict().optional(),
  // Follows the chord roots (or slash-bass notes).
  bass: z.object({ partId: id, pattern: z.enum(bassPatterns).default("roots"), register: z.enum(["low", "mid"]).default("low"), velocity: z.number().min(0.05).max(1).default(0.7) }).strict().optional(),
  feel: nativeFeelSchema.optional().describe("Swing/humanize for comp and bass"),
  ending: z.object({ symbol: z.string().min(1).max(16), bars: z.number().min(0.5).max(4).default(1) }).strict().optional().describe("Last section ends on this chord")
}).strict();
export const chordProgressionSchema = chordProgressionBody.extend({ kind: z.literal("chordProgression") }).describe("Write chords (and optionally a bass line) from chord symbols into empty sections of MIDI parts");
export const applyRecipeSchema = z.object({ kind: z.literal("applyRecipe"), partId: id, recipeId: z.enum(recipeIds) }).strict().describe("Set a part's device and add the recipe's effect chain");
type ChordProgression = z.infer<typeof chordProgressionBody>;

const invalid = (message: string, next: string) => new NativeCorrectableError("SYMBOLIC_EDIT_INVALID", message, next);
const gridOf = (document: Pick<NativeDocument, "meter">): CycleGrid => ({ barTicks: barTicks(document), beatTicks: NATIVE_PPQ * 4 / document.meter.denominator, beatsPerBar: document.meter.numerator });
function midiPart(document: NativeDocument, partId: string) {
  const part = document.parts.find((item) => item.id === partId);
  if (!part) throw new NativeUnknownIdError("part", partId);
  if (part.device.type === "beatbox8" || part.device.type === "audio") throw invalid(`${part.name} uses ${part.device.type}, which cannot play chords, bass lines or feel`, "Use a Heisenberg, Pulverisateur or inspected Gakki part (for example a recipe part)");
  return part;
}
/** Swing/humanize for pattern hits within one cycle; offsets stay inside the cycle. */
function feelHits(hits: PatternHit[], feel: NativeFeel | undefined, grid: CycleGrid, cycleTicks: number, seed: string) {
  return hits.map((hit, index) => {
    hit = { ...hit, durationTicks: Math.min(3840, hit.durationTicks) };
    if (!feel || !feelChangesMaterial(feel)) return { ...hit, timingOffsetTicks: 0 };
    const felt = feelFor(hit.tick, hit.velocity, feel, grid, [seed, index]);
    const offset = Math.max(-120, Math.min(120, Math.max(-hit.tick, Math.min(cycleTicks - 1 - hit.tick, felt.offset))));
    return { ...hit, velocity: felt.velocity, timingOffsetTicks: offset };
  });
}
/** A section's repeating cycle as explicit notes up to stopTick, placed the way
 * harmonizeSection and sequenceSectionPattern place them. */
function cycleNotes(hits: ReturnType<typeof feelHits>, cycleTicks: number, startTick: number, stopTick: number) {
  const notes: Array<{ startTick: number; durationTicks: number; pitch: number; velocity: number }> = [];
  for (let cycleStart = startTick; cycleStart < stopTick; cycleStart += cycleTicks) for (const hit of hits) {
    const at = cycleStart + hit.tick + hit.timingOffsetTicks;
    // A hit written at or after stopTick stays out even when feel pulls it just ahead.
    if (cycleStart + hit.tick < stopTick && at < stopTick) notes.push({ startTick: at, durationTicks: Math.min(hit.durationTicks, stopTick - at), pitch: hit.pitch, velocity: hit.velocity });
  }
  return notes;
}

/** Expand a chord progression into explicit chord and bass notes for each section. */
export function compileChordProgression(raw: ChordProgression, document: NativeDocument, sectionFeels?: ReadonlyMap<string, NativeFeel | undefined>, firstScene?: { written: NativeDocument; notices: string[] }): NativeOperation[] {
  const progression = chordProgressionBody.extend({ kind: z.literal("chordProgression").optional() }).parse(raw);
  const grid = gridOf(document), scale = progression.key ? scaleOf(progression.key) : undefined;
  const cycleBars = progression.chords.reduce((sum, chord) => sum + chord.bars, 0);
  if (!Number.isInteger(cycleBars) || cycleBars > 16) throw invalid(`The chord lengths add up to ${cycleBars} bars`, "Make the chord lengths add up to a whole number of bars, at most 16");
  let chords, finalChord: NativeChord | undefined;
  try { chords = progression.chords.map((chord) => parseChordSymbol(chord.symbol)); if (progression.ending) finalChord = parseChordSymbol(progression.ending.symbol); }
  catch (error) { throw invalid(error instanceof Error ? error.message : "Unreadable chord symbol", "Use symbols such as Am, Fmaj7, C, G7, Dm9, Bb/D"); }
  const offsets: number[] = [];
  progression.chords.reduce((offset, chord) => { offsets.push(offset); return offset + chord.bars; }, 0);
  const sections = progression.sectionIds.map((sectionId) => { const section = document.sections.find((item) => item.id === sectionId); if (!section) throw new NativeUnknownIdError("section", sectionId); return section; });
  const empty = (partId: string) => {
    const part = midiPart(document, partId), notes = materializedNotes(document, partId);
    for (const section of sections) {
      const start = section.startBar * grid.barTicks, end = section.endBar * grid.barTicks;
      if (notes.some((note) => note.startTick < end && note.startTick + note.durationTicks > start)) {
        const target = progression.comp?.partId === partId ? "comp" : "bass";
        throw invalid(`${part.name} already plays in ${section.name}; a chord progression writes new notes there`,
          `Keep the written notes and omit ${target} for ${partId} in ${section.id}. Keep any other target. Remove harmony entries with neither target. To layer a melody, write the chords first and place the melody in a later scene.`);
      }
    }
  };
  const ops: unknown[] = [];
  const spansFor = (voicings: number[][]): ChordSpan[] => chords.map((chord, index) => ({ chord, voicing: voicings[index]!, startTick: Math.round(offsets[index]! * grid.barTicks), endTick: Math.round((offsets[index]! + progression.chords[index]!.bars) * grid.barTicks) }));
  const cycleTicks = cycleBars * grid.barTicks;
  // An ending replaces the close of the last listed section only. The cycle
  // operations repeat unchanged to a section's end, so that one section is
  // written as explicit notes; every other section compiles as it always did.
  const last = sections.at(-1)!, lastStart = last.startBar * grid.barTicks, lastEnd = last.endBar * grid.barTicks, endingBars = progression.ending?.bars ?? 0;
  const endingStart = lastEnd - Math.round(endingBars * grid.barTicks);
  if (endingStart < lastStart) throw invalid(`The ending lasts ${endingBars} bars but ${last.name} has only ${last.endBar - last.startBar}`, "Shorten ending.bars to fit the last listed section");
  if (!progression.comp && !progression.bass) {
    // A first draft sometimes describes chords it has already scored by hand.
    // Only resolve a redundant, unaddressed shortcut against explicit voicings.
    // Never infer a destination, claim a chord match or count a previous shortcut.
    const cycle = spansFor(chords.map(() => []));
    const checkBars = new Set<number>();
    const scored = firstScene?.written.parts.find(part => {
      if (part.role !== "harmony" || part.device.type === "audio" || part.device.type === "beatbox8") return false;
      checkBars.clear();
      const attacks = Map.groupBy(materializedNotes(firstScene.written, part.id), n => n.startTick);
      return sections.every(s => {
        const start = s.startBar * grid.barTicks;
        let supported = false;
        for (const [tick, notes] of attacks) {
          if (tick < start || tick >= s.endBar * grid.barTicks || notes.length < 2) continue;
          const pitches = new Set(notes.map(n => n.pitch % 12));
          if (pitches.size < 2) continue;
          const pos = (tick - start) % cycleTicks;
          const chord = s === last && tick >= endingStart && finalChord ? finalChord : cycle.find(c => pos < c.endTick)!.chord;
          if (chord.tones.filter(t => pitches.has((chord.root + t.interval) % 12)).length >= 2) supported = true;
          else checkBars.add(1 + Math.floor(tick / grid.barTicks));
        }
        return supported;
      });
    });
    if (!firstScene || !scored) throw invalid("A chord progression needs a comp part, a bass part or both", "Add comp:{partId} or bass:{partId} on silent parts. Omit harmony entirely for hand-written chords.");
    const focus = checkBars.size ? ` Check bars ${[...checkBars].slice(0, 4).join(", ")} for possible mismatches.` : "";
    firstScene.notices.push(`Kept written ${scored.id} in ${progression.sectionIds.join(", ")}. Unassigned harmony was not applied.${focus} Verify the chords and ending before finishing.`);
    return [];
  }
  // The chord sounding just before the ending leads into it (the cycle's last chord when the ending fills the section).
  const beforeEnding = endingStart > lastStart ? (endingStart - 1 - lastStart) % cycleTicks : cycleTicks - 1;
  const lead = offsets.filter((offset) => Math.round(offset * grid.barTicks) <= beforeEnding).length - 1;
  const close = (partId: string, role: "comp" | "bass", hits: ReturnType<typeof feelHits>, pitches: number[], velocity: number) => {
    const notes = [...cycleNotes(hits, cycleTicks, lastStart, endingStart), ...pitches.map((pitch) => ({ startTick: endingStart, durationTicks: lastEnd - endingStart, pitch, velocity }))]
      .map((note, index) => ({ id: `n-${canonicalHash([partId, last.id, role, index, note.startTick]).slice(0, 32)}`, ...note }));
    for (let from = 0; from < notes.length; from += 256) ops.push({ kind: "addNotes", partId, notes: notes.slice(from, from + 256) });
  };
  if (progression.comp) {
    const comp = progression.comp;
    empty(comp.partId);
    const voicing: VoicingOptions = { register: voicingRegisters[comp.register], voices: comp.voices, style: comp.style, extensions: comp.extensions, ...(scale ? { scale } : {}) };
    let voicings: number[][], finalVoicing: number[] = [];
    try { voicings = voiceProgression(chords, voicing); if (finalChord) finalVoicing = voiceProgression([...chords.slice(0, lead + 1), finalChord], voicing).at(-1)!; }
    catch (error) { throw invalid(error instanceof Error ? error.message : "No voicing fits", "Choose another register or fewer voices"); }
    for (const [sectionIndex, section] of sections.entries()) {
      const closing = finalChord !== undefined && sectionIndex === sections.length - 1;
      const feel = progression.feel ?? sectionFeels?.get(section.id);
      // Held chords keep their full length. Swing or a timing nudge cannot
      // usefully move a held chord, so feel varies only each chord's velocity.
      if (comp.pattern === "sustain") {
        const velocityOf = (index: number) => feel ? feelFor(Math.round(offsets[index]! * grid.barTicks), comp.velocity, feel, grid, [comp.partId, section.id, index]).velocity : comp.velocity;
        if (closing) close(comp.partId, "comp", voicings.flatMap((pitches, index) => pitches.map((pitch) => ({ tick: Math.round(offsets[index]! * grid.barTicks), durationTicks: Math.round(progression.chords[index]!.bars * grid.barTicks), pitch, velocity: velocityOf(index), timingOffsetTicks: 0 }))), finalVoicing, comp.velocity);
        else ops.push({ kind: "harmonizeSection", partId: comp.partId, sectionId: section.id, cycleBars, chords: voicings.map((pitches, index) => ({ barOffset: offsets[index]!, durationBars: progression.chords[index]!.bars, pitches, velocity: velocityOf(index), strumTicks: 0 })) });
        continue;
      }
      if (cycleBars > 8) throw invalid(`A rhythmic ${comp.pattern} pattern repeats a cycle of at most 8 bars; this progression is ${cycleBars}`, "Split it into two progressions over different sections, or use the sustain pattern");
      const hits = feelHits(compHits(spansFor(voicings), comp.pattern, grid, comp.velocity), feel, grid, cycleTicks, `${comp.partId}:${section.id}`);
      if (!closing && !hits.length) throw invalid(`The ${comp.pattern} pattern has no attacks in this cycle`, "Use longer chords or a pattern that starts on the chord change");
      // Eight bars of four-note offbeats need 128 hits. Split the already voiced
      // cycle into at most two additive operations with the same time origin.
      // Keep the 96-hit operation limit and the normal atomic batch validation.
      if (hits.length > 192) throw invalid(`The ${comp.pattern} pattern needs ${hits.length} notes per cycle (limit 192)`, "Use fewer voices, a sparser pattern or fewer bars per progression");
      if (closing) close(comp.partId, "comp", hits, finalVoicing, comp.velocity);
      else for (let i = 0; i < hits.length; i += 96) {
        ops.push({ kind: "sequenceSectionPattern", partId: comp.partId, sectionId: section.id, cycleBars, hits: hits.slice(i, i + 96) });
      }
    }
  }
  if (progression.bass) {
    const bass = progression.bass, [low, high] = bassRegisters[bass.register];
    empty(bass.partId);
    if (cycleBars > 8) throw invalid(`A bass line repeats a cycle of at most 8 bars; this progression is ${cycleBars}`, "Split it into two progressions over different sections");
    const hits = bassHits(spansFor(chords.map(() => [])), bass.pattern, grid, bass.velocity, bassRegisters[bass.register], scale);
    if (hits.length > 96) throw invalid(`The ${bass.pattern} bass needs ${hits.length} notes per cycle (limit 96)`, "Use a sparser bass pattern or fewer bars per progression");
    // The final bass note sits next to the root that leads into it (the lower octave on a tie).
    let landing = -1;
    if (finalChord) {
      const leadRoot = bassRootLine(chords.map((chord) => chord.bass), low, high)[lead]!;
      for (let pitch = low; pitch <= high; pitch++) if (pitch % 12 === finalChord.bass && (landing < 0 || Math.abs(pitch - leadRoot) < Math.abs(landing - leadRoot))) landing = pitch;
    }
    for (const [sectionIndex, section] of sections.entries()) {
      const felt = feelHits(hits, progression.feel ?? sectionFeels?.get(section.id), grid, cycleTicks, `${bass.partId}:${section.id}`);
      if (finalChord && sectionIndex === sections.length - 1) close(bass.partId, "bass", felt, [landing], bass.velocity);
      else ops.push({ kind: "sequenceSectionPattern", partId: bass.partId, sectionId: section.id, cycleBars, hits: felt });
    }
  }
  return z.array(nativeOperationSchema).parse(ops);
}

/** A recipe's device settings and effect chain, as ordinary operations. */
export function compileRecipe(raw: z.infer<typeof applyRecipeSchema>, document: NativeDocument): NativeOperation[] {
  const op = applyRecipeSchema.parse(raw);
  const part = document.parts.find((item) => item.id === op.partId);
  if (!part) throw new NativeUnknownIdError("part", op.partId);
  const recipe = readNativeRecipe(op.recipeId);
  const effects = recipeEffects(recipe.id);
  // V1 starters use positional effect IDs. Keep those IDs (and any automation
  // targeting them) when editing an intact factory chain. Custom effects stay additive.
  const factorySlots = part.effects.length > 0 && part.effects.every((fx, i) => fx.id === `fx-${i + 1}`) &&
    matchingLocalRecipe(part) !== undefined;
  return z.array(nativeOperationSchema).parse([
    { kind: "setDevice", partId: part.id, device: { type: recipe.device.type, parameters: { ...recipe.device.parameters } } },
    ...effects.map((effect, i) => {
      const slot = part.effects[i];
      const reusable = slot?.id === `fx-${i + 1}` && slot.type === effect.type &&
        (factorySlots || canonicalHash(slot.parameters) === canonicalHash(effect.parameters));
      const existing = part.effects.find(fx => fx.id === effect.id) ?? (reusable ? slot : undefined);
      return { kind: existing ? "replaceEffect" : "addEffect", partId: part.id, effect: { ...effect, id: existing?.id ?? effect.id } };
    })
  ]);
}
const recipeEffects = (recipeId: string) => readNativeRecipe(recipeId).effects.map((effect, index) => ({ id: `${recipeId}-${index + 1}`, type: effect.type, parameters: { ...effect.parameters } }));

/** Expand symbolic shortcuts in a tool's operation list against the document as
 * it will be when each shortcut runs (earlier operations in the list applied). */
export function compileToolOperations(operations: ReadonlyArray<unknown>, document: NativeDocument): NativeOperation[] {
  const result: NativeOperation[] = [];
  for (const raw of operations) {
    const kind = raw && typeof raw === "object" && "kind" in raw ? raw.kind : null;
    if (kind !== "chordProgression" && kind !== "applyRecipe" && kind !== "arrangeParts" && kind !== "transposeParts") {
      const op = nativeOperationSchema.parse(raw);
      if ((op.kind === "addAutomation" || op.kind === "replaceAutomation") && op.automation.target === "gain.linear") {
        op.automation.target = "gain";
        for (const point of op.automation.points) point.value = channelGain.toAutomationValue(point.value);
      }
      result.push(op);
      continue;
    }
    const projected = result.length ? applyNativeOperations(document, result) : document;
    if (kind === "arrangeParts") result.push(...compileArrangement(projected, arrangeParts.parse(raw).parts));
    else if (kind === "transposeParts") result.push(...compileTransposition(projected, transposeParts.parse(raw)));
    else if (kind === "chordProgression") result.push(...compileChordProgression(chordProgressionSchema.parse(raw), projected));
    else result.push(...compileRecipe(applyRecipeSchema.parse(raw), projected));
  }
  if (result.length > 128) throw invalid(`This edit expands to ${result.length} operations (limit 128)`, "Split it into two steps with different step keys");
  return result;
}

type OperationSchema = typeof nativeOperationSchema.options[number];
const batchSchema = (operations: readonly OperationSchema[]) => z.object({
  stepKey, operations: z.array(z.discriminatedUnion("kind", [
    arrangeParts, transposeParts, chordProgressionSchema, applyRecipeSchema, ...operations
  ])).min(1).max(128), inspect: inspectionScope.optional()
});
export const nativeBatchSchema = batchSchema(nativeOperationSchema.options);
// Source-region operations have no possible target without an owned recording.
// Keep library samples available, including for jobs started from text alone.
export const batchWithoutSources = batchSchema(nativeOperationSchema.options.filter(
  op => !["placeSource", "replaceSource", "removeSource"].includes(op.shape.kind.value)
));
const operation = <K extends NativeOperation["kind"]>(kind: K) => nativeOperationSchema.options.find((option) => option.shape.kind.value === kind)! as Extract<OperationSchema, { shape: { kind: z.ZodLiteral<K> } }>;

// All placements use canonical ticks. An explicitly selected first-scene
// starter expands into the same operations as a free scene before persistence.
const partSchema = nativeDocumentSchema.shape.parts.element;
const scenePart = partSchema.omit({ device: true, effects: true }).extend({
  device: partSchema.shape.device.optional(), effects: partSchema.shape.effects.optional(),
  recipe: z.enum(recipeIds).optional().describe("Local device and effects. Supplied device parameters override."),
  kit: z.enum(gmDrumKits).optional().describe("GM drum kit with expressive timing and velocity"),
  instrument: z.string().regex(/^[a-z0-9-]{2,40}$/).optional().describe("A GM instrument slug, e.g. acoustic-piano")
});
// Shared reverb in one word: the bus, then a send per part by its role.
const spaces = { room: { id: "shared-room", name: "Shared room", roomSize: 0.45, preDelayMs: 30, damp: 0.4 }, hall: { id: "shared-hall", name: "Shared hall", roomSize: 0.72, preDelayMs: 45, damp: 0.3 } } as const;
const sendByRole: Record<string, number> = { lead: 0.2, melody: 0.2, harmony: 0.16, texture: 0.26, fx: 0.3, percussion: 0.06, source: 0.1 };
export const nativeSceneSchema = z.object({
  stepKey, replaceSeed: z.boolean().default(false),
  starter: starterSchema.optional(),
  title: z.string().min(1).max(120).optional(),
  meter: nativeDocumentSchema.shape.meter.optional(),
  structure: operation("setStructure").omit({ kind: true }).optional(),
  parts: z.array(scenePart).max(12).default([]).describe("Name a recipe, kit, instrument or device. Beatbox8: 36/38/42/46, tick % 240 = 0, duration 240, velocity 1."),
  motifs: z.array(nativeDocumentSchema.shape.motifs.element).max(24).default([]).describe("Root familyId omitted or own id. Derived motifs reference parent and its family."),
  patterns: z.array(compactPattern).max(24).default([]).describe("[startTick,durationTicks,pitch,velocity]. Root familyId omitted or own id. Derived patterns reference parent and its family."),
  placements: z.array(z.object({ partId: id, placement: nativeDocumentSchema.shape.parts.element.shape.placements.unwrap().element })).max(48).default([]),
  arrange: arrangement.optional(),
  harmony: z.array(chordProgressionBody.extend({
    feel: z.union([nativeFeelSchema, z.literal("groove")]).optional().describe("groove follows same-scene drums; for earlier drums specify swing/grid or omit for straight")
  })).max(6).default([]).describe("Requires comp:{partId} or bass:{partId} on silent parts. Never fill or write notes on that part in those sections."),
  grooves: z.array(drumGrooveBody).max(4).default([]).describe("Kit grooves with section fills."),
  space: z.enum(["room", "hall"]).optional().describe("Shared reverb by role."),
  inspect: inspectionScope.optional()
});

// No owned recording to place. Keep accepting older empty arrays but reject
// attempted placements here instead of stripping an unadvertised field.
export const sceneWithoutSources = nativeSceneSchema.extend({
  parts: z.array(scenePart.extend({ sourceRegions: z.array(z.strictObject({})).max(0).optional() })).max(12).default([])
    .describe(nativeSceneSchema.shape.parts.description!)
});

// Only explicit scene-level follow requests consult the drums. Old requests and
// batch replays retain their original timing. Conflicting grooves stay straight.
function grooveFeels(grooves: z.infer<typeof drumGrooveBody>[], document: NativeDocument) {
  const bySection = new Map<string, NativeFeel | undefined>();
  for (const groove of grooves) {
    const style = grooveCatalog.find(item => item.id === groove.style)!;
    const pitchedKit = document.parts.some(part => part.id === groove.partId && part.device.type === "gakki");
    const feel = pitchedKit && style.swing !== 0.5 ? nativeFeelSchema.parse({ swing: style.swing, grid: style.swingGrid }) : undefined;
    for (const id of groove.sectionIds) {
      const previous = bySection.get(id);
      if (!bySection.has(id)) bySection.set(id, feel);
      else if (previous?.swing !== feel?.swing || previous?.grid !== feel?.grid) bySection.set(id, undefined);
    }
  }
  return bySection;
}

// A scene defines fresh motifs; placements address the motif, not its individual
// notes. Preserve every played event and the first use of each supplied ID.
function distinctSceneNoteIds(motif: z.infer<typeof motifSchema>) {
  const reserved = new Set(motif.notes.map(note => note.id));
  if (reserved.size === motif.notes.length) return motif;
  const seen = new Set<string>();
  return { ...motif, notes: motif.notes.map((note, index) => {
    if (!seen.has(note.id)) { seen.add(note.id); return note; }
    let salt = 0, id: string;
    do { id = `n-${canonicalHash([motif.id, index, salt++]).slice(0, 24)}`; } while (reserved.has(id));
    reserved.add(id);
    return { ...note, id };
  }) };
}
/** Scene arguments as operations. `document` is the current draft: it supplies
 * the meter for feel and the starting point for harmony and recipe checks. */
export function sceneOperations(raw: unknown, document?: NativeDocument, firstDraft?: { notices: string[] }, palette?: SoundPalette): NativeOperation[] {
  let args = nativeSceneSchema.parse(raw);
  const patches = palette ?? (args.starter ? starterPalette(args.starter.id) : "studio");
  const fresh = firstDraft && (args.replaceSeed || args.starter) && document?.parts.length === 1 && document.parts[0]!.id === "starting-voice";
  const notices = fresh && !args.starter ? firstDraft.notices : undefined;
  const authored = new Set(args.parts.map(p => p.id));
  args.motifs = args.motifs.map(distinctSceneNoteIds);
  if (args.starter) {
    if (!document || document.parts.length !== 1 || document.parts[0]?.id !== "starting-voice" ||
      document.parts[0].notes.length || document.parts[0].placements.length || document.parts[0].sourceRegions.length ||
      document.parts[0].libraryRegions?.length || document.parts[0].automation.length || document.parts[0].effects.length || document.motifs.length ||
      document.protectedPartIds.length || document.protectedMotifIds.length)
      throw invalid("Starters require a fresh generation", "Edit the current draft using its existing parts.");
    if (!args.structure) throw invalid("A starter needs structure", "Supply the requested bars and named sections, with one arc entry per section.");
    const starter = arrangeStarter(args.starter, args.structure, args.meter, patches);
    const supplied = new Set(starter.parts.map(p => p.id));
    const conflicts = args.parts.map(p => p.id).filter(id => supplied.has(id));
    if (conflicts.length) throw invalid(`The starter already supplies ${conflicts.join(", ")}`,
      "Keep your hook motifs, patterns and placements. Omit duplicate parts and backing harmony/grooves, or omit starter to write that backing yourself.");
    args = { ...args, replaceSeed: true, meter: starter.meter,
      structure: { ...args.structure, tempoBpm: starter.tempo }, space: args.space ?? starter.space,
      parts: [...starter.parts, ...args.parts], motifs: [...starter.motifs, ...args.motifs] };
  }
  const ops: unknown[] = [];
  if (args.title) ops.push({ kind: "setTitle", title: args.title });
  if (args.meter) ops.push({ kind: "setMeter", meter: args.meter });
  if (args.structure) ops.push({ ...args.structure, kind: "setStructure" });
  if (args.replaceSeed) ops.push({ kind: "removePart", partId: "starting-voice" });
  const grid = gridOf({ meter: args.meter ?? document?.meter ?? { numerator: 4, denominator: 4 } });
  const parts = args.parts.map(({ recipe, kit, instrument, device, effects, ...part }) => {
    if (!recipe) {
      // A kit or instrument is resolved to its pinned Gakki preset before this runs.
      if (!device && (kit || instrument)) throw invalid(`Part ${part.id} names a GM ${kit ? "kit" : "instrument"} that was not resolved`, "GM sounds need the Audiotool library; use a local recipe for this part");
      if (!device) throw invalid(`Part ${part.id} needs a recipe, a kit, an instrument or a device`, "Add recipe: \"<recipe id>\", kit: \"<drum kit>\" or a device with explicit parameters");
      return { ...part, device, effects: effects ?? [] };
    }
    const source = recipePatch(recipe, patches);
    if (device && device.type !== source.device.type) throw invalid(`Part ${part.id} names recipe ${recipe} (${source.device.type}) with a ${device.type} device`, "Use the recipe alone, or a device of the same type to override its parameters");
    return { ...part, device: { type: source.device.type, parameters: { ...source.device.parameters, ...(device?.parameters ?? {}) } }, effects: [...recipeEffects(recipe), ...(effects ?? [])] };
  });
  const deviceOf = (partId: string) => parts.find((part) => part.id === partId)?.device.type ?? document?.parts.find((part) => part.id === partId)?.device.type;
  const motifs = [...args.motifs, ...args.patterns.map(({ events, feel, ...pattern }) => {
    if (feel && feelChangesMaterial(feel) && ["beatbox8", "audio"].includes(deviceOf(pattern.partId) ?? "")) throw invalid(`Pattern ${pattern.id} is on a Beatbox8/audio part, which cannot swing or vary velocity`, "Use an inspected Gakki drum kit for a groove with feel, or omit feel");
    return { ...pattern, notes: events.map(([startTick, durationTicks, pitch, velocity], i) => {
      if (!feel || !feelChangesMaterial(feel)) {
        // Match the swung phrase's release boundary. Never move an invalid onset
        // into range, change a kit step or quietly rewrite a saved phrase.
        if (notices && startTick! < pattern.lengthTicks && startTick! + durationTicks! > pattern.lengthTicks &&
            ["gakki", "heisenberg", "pulverisateur"].includes(deviceOf(pattern.partId) ?? "")) {
          durationTicks = pattern.lengthTicks - startTick!;
          const note = `Trimmed releases at the end of ${pattern.id}. Check the phrase boundary.`;
          if (!notices.includes(note)) notices.push(note);
        }
        return { id: `n-${canonicalHash([pattern.id, i]).slice(0, 24)}`, startTick, durationTicks, pitch, velocity };
      }
      const felt = feelFor(startTick!, velocity!, feel, grid, [pattern.id, i]);
      const moved = Math.max(0, Math.min(pattern.lengthTicks - 1, startTick! + felt.offset));
      return { id: `n-${canonicalHash([pattern.id, i]).slice(0, 24)}`, startTick: moved, durationTicks: Math.max(1, Math.min(durationTicks!, pattern.lengthTicks - moved)), pitch, velocity: felt.velocity };
    }) };
  })];
  ops.push(...parts.map((part) => ({ kind: "addPart", part })), ...motifs.map((motif) => ({ kind: "defineMotif", motif })), ...args.placements.map((item) => ({ kind: "placeMotif", ...item })));
  const base = z.array(nativeOperationSchema).parse(ops);
  if (!args.arrange && !args.harmony.length && !args.grooves.length && !args.space) return z.array(nativeOperationSchema).min(1).max(128).parse(base);
  if (!document) throw invalid("Arrangement, harmony, grooves and space in a scene need the current draft", "Retry the scene");
  // Shortcuts compile in order against the draft as each one leaves it.
  let projected = base.length ? applyNativeOperations(document, base) : document;
  const firstScene = notices ? { written: projected, notices } : undefined;
  const extra: NativeOperation[] = [];
  const add = (compiled: NativeOperation[]) => { if (!compiled.length) return; extra.push(...compiled); projected = applyNativeOperations(projected, compiled); };
  if (args.arrange) add(compileArrangement(projected, args.arrange));
  const feels = args.harmony.some(progression => progression.feel === "groove") ? grooveFeels(args.grooves, projected) : undefined;
  for (const { feel, ...progression } of args.harmony) {
    if (feel === "groove") for (const sectionId of progression.sectionIds) {
      if (feels?.has(sectionId)) continue;
      const section = projected.sections.find(value => value.id === sectionId);
      if (!section) continue; // The progression compiler reports unknown sections.
      const ticks = barTicks(projected);
      if (projected.parts.some(part => part.role === "percussion" && part.device.type === "gakki" && part.device.preset &&
          materializedNotes(projected, part.id).some(note => note.startTick >= section.startBar * ticks && note.startTick < section.endBar * ticks)))
        throw invalid("The drum groove in " + section.name + " was written earlier", "Set harmony feel to explicit swing and grid, or omit feel for straight timing.");
    }
    add(feel === "groove"
      ? compileChordProgression(progression, projected, feels, firstScene)
      : compileChordProgression({ ...progression, feel }, projected, undefined, firstScene));
  }
  for (const groove of args.grooves) add(compileDrumGroove(groove, projected));
  if (args.space) {
    const bus = projected.reverbBus ?? spaces[args.space];
    const mix = args.starter?.lead && starterMix(args.starter.id);
    // Keep the foreground distinct from the room. Only shape auto-sends on
    // newly written parts. Leave existing routing and edition mixes alone.
    const dry = (p: NativeDocument["parts"][number]) => !p.effects.some(fx => fx.type === "stompboxReverb" && fx.parameters.mix !== 0);
    const targets = projected.parts.filter(p => (sendByRole[p.role] ?? 0) > 0 && !projected.protectedPartIds.includes(p.id) &&
      !p.sends?.some(send => send.busId === bus.id));
    const melodies = targets.filter(p => authored.has(p.id) && (p.role === "lead" || p.role === "melody"));
    // A lone chord instrument over a kit can keep the original room. Reduce
    // stacked tails when multiple foreground/support voices share that space.
    const layered = fresh && targets.filter(p => p.role !== "percussion" && p.role !== "bass").length > 1;
    const solo = fresh && !mix && melodies.length === 1 && dry(melodies[0]!) && !melodies[0]!.automation.length &&
      melodies[0]!.device.type !== "audio" && melodies[0]!.device.type !== "beatbox8" ? melodies[0] : undefined;
    const room = args.space === "room" ? .08 : .10;
    const sendLevel = (part: NativeDocument["parts"][number]) => {
      if (mix && part.id === "lead") return mix.room;
      if (part === solo) return room;
      const base = sendByRole[part.role]!;
      return layered && authored.has(part.id) && !dry(part) ? base * .25 : base;
    };
    add(z.array(nativeOperationSchema).parse([...(projected.reverbBus ? [] : [{ kind: "setReverbBus", bus }]),
      ...targets.map(part => ({ kind: "setSend", partId: part.id, busId: bus.id, gain: sendLevel(part) }))]));
    const returns = mix ? phraseReturns(projected, mix, "lead", patches) : solo ? phraseReturns(projected, { room }, solo.id, patches) : [];
    if (base.length + extra.length + returns.length <= 128) add(returns);
  }
  if (!base.length && !extra.length) throw invalid("This scene changes nothing: the shared space and its sends are already in place", "Continue with the next musical change");
  if (base.length + extra.length > 128) throw invalid(`This scene expands to ${base.length + extra.length} operations (limit 128)`, "Move some harmony, grooves or parts into a second scene with another step key");
  return z.array(nativeOperationSchema).min(1).max(128).parse([...base, ...extra]);
}

// Reuse the actual operation schemas rather than a second musical vocabulary.
export const themeDevelopmentSchema = z.object({ stepKey,
  operations: z.array(z.union([operation("varyMotifInstance"), operation("handoffMotif"), operation("developSectionNotes")])).min(1).max(24), inspect: inspectionScope.optional() });
export const sectionSoundSchema = z.object({ stepKey,
  operations: z.array(z.union([operation("editSectionAutomation"), operation("setSectionEffectFeedback"), operation("setSectionClipGain")])).min(1).max(24), inspect: inspectionScope.optional() });

// A focused sound menu avoids advertising the entire source/note/routing union
// merely to change a patch or connect ambience. These are the exact canonical
// operations, not a parallel permissive implementation.
export const soundBatchSchema = z.object({ stepKey,
  operations: z.array(z.union([operation("setDevice"), operation("setMix"), operation("addEffect"), operation("replaceEffect"), operation("addAutomation"), operation("replaceAutomation"), operation("setReverbBus"), operation("setDelayBus"), operation("setSend"), operation("upsertGroup"), operation("routePart"), applyRecipeSchema, arrangeParts])).min(1).max(32), inspect: inspectionScope.optional() });

// Nexus describes the knobs, but the native allow-list still controls writes.
// Some plain fields and parameters with sibling-dependent units have no
// independent display. A missing descriptor must not block a sound edit.
function knobInfo(type: string, path: string, value: number | undefined, writable: boolean, full: boolean, preset: boolean) {
  try {
    const spec = numericControl(type, path);
    // The four synced rate/time controls have context-dependent display
    // units but use their raw 0–1 values on the lane. Never infer a preset.
    const fixed = value ?? (full && !preset ? spec.defaultValue : undefined);
    const lane = writable && spec.automatable && fixed !== undefined ? spec.toAutomationValue(fixed) : undefined;
    const effective = lane === undefined ? undefined : spec.fromAutomationValue(lane);
    return {
      ...(lane === undefined ? {} : { automationValue: Number(lane.toFixed(6)) }),
      // E.g. a fixed 1 ms compressor release can only reach 10 ms on a lane.
      ...(effective !== undefined && fixed !== undefined && Math.abs(effective - fixed) > 1e-5 ? { automationClampedTo: effective } : {}),
      ...(full && !spec.dependsOn?.length ? { label: spec.name, sdkDefault: spec.defaultValue, ...(value === undefined ? {} :
        { display: spec.toText(value), displayUnit: spec.unit, normalized: Number(spec.toNormalized(value).toFixed(4)) }) } : {})
    };
  } catch { return {}; }
}

export const soundInspectionSchema = z.object({ partId: z.string(), query: z.string().max(120).default(""), offset: z.number().int().min(0).default(0) });
export function inspectEditableSound(document: NativeDocument, partId: string, query = "", offset = 0, detail: "full" | "compact" = "full") {
  const part = document.parts.find((item) => item.id === partId);
  if (!part) throw new NativeUnknownIdError("part", partId);
  const controls = (type: keyof typeof nativeParameterRanges, values: Record<string, number>, prefix: string, allowed: Set<string> | undefined) => Object.entries(nativeParameterRanges[type]).map(([path, range]) => ({
    ...knobInfo(type, path, values[path] ?? (prefix === "device." && path === "gain" && !part.device.preset
      ? (document.mixSemantics === "channel-gain-v1" ? 1 : part.gain) : undefined),
      !!allowed?.has(path), detail === "full", prefix === "device." && !!part.device.preset),
    parameter: path, range, integer: /Index$|Count$/.test(path),
    unit: type === "heisenberg" && path === "filter.cutoffFrequencyHz" ? "SDK position (11042 ≈ 357 Hz, 19848 ≈ 2417 Hz, 22050 open)"
      : /Hz$/.test(path) ? "Hz" : /Ms$/.test(path) ? "ms" : /Db$/.test(path) ? "dB" : /Semitones$/.test(path) ? "semitones" : "SDK value",
    value: values[path] ?? null, valueSource: Object.hasOwn(values, path) ? "explicit" : "preset or SDK default; not measured",
    automationTarget: allowed?.has(path) ? `${prefix}${path}` : null,
    automationValueRange: allowed?.has(path) ? [0, 1] : null
  }));
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const available = controls(part.device.type, part.device.parameters, "device.", automatableDeviceFields[part.device.type]).filter((control) => !terms.length || terms.some((term) => control.parameter.toLowerCase().includes(term))).sort((a, b) => Number(b.value !== null) - Number(a.value !== null));
  return { documentHash: canonicalHash(document), partId, protected: document.protectedPartIds.includes(partId),
    device: { type: part.device.type, preset: part.device.preset ?? null, controls: available.slice(offset, offset + 12), totalControls: available.length, nextOffset: offset + 12 < available.length ? offset + 12 : null, query },
    effects: [...part.effects, ...(part.parallel?.effects ?? [])].map((effect) => ({ id: effect.id, type: effect.type, controls: controls(effect.type, effect.parameters, `effect.${effect.id}.`, automatableEffectFields) })),
    mix: { gain: part.gain, pan: part.pan, automationTargets: ["gain", "pan"], groupId: part.groupId ?? null, sends: part.sends ?? [],
      automationValues: { gain: channelGain.toAutomationValue(part.gain), pan: channelPan.toAutomationValue(part.pan),
        ...Object.fromEntries((part.sends ?? []).map(send => [`send.${send.busId}.gain`, sendGain.toAutomationValue(send.gain)])) } },
    automation: part.automation,
    noteContract: part.device.type === "beatbox8" ? { lanes: { kick: 36, snare: 38, closedHat: 42, openHat: 46 }, gridTicks: 240, durationTicks: 240, velocity: 1, maxPatterns: BEATBOX_PATTERN_SLOTS } : { timing: "integer ticks, 960 per quarter note", pitch: "MIDI 0–127", velocity: [0.01, 1] },
    editExample: { kind: "setDevice", partId, device: part.device },
    guidance: "For addAutomation or arrangeParts fades use gain.linear with part gain. Other lanes use 0–1. Start at mix.automationValues[target] or automationValue, which can differ from the normalized knob. Follow existing curves where present. Merge into the device for setDevice. Only listed targets are writable. Structural evidence only." };
}

// Local to one producer invocation (and therefore owner/job), invalidated by
// exact document hash. Never cache mutable external resources or authorization.
export class NativeInspectionCache {
  private hash = "";
  private readonly entries = new Map<string, unknown>();
  read(document: NativeDocument, scope: z.infer<typeof inspectionScope>) {
    const hash = canonicalHash(document);
    if (hash !== this.hash) { this.entries.clear(); this.hash = hash; }
    const read = (key: string, inspect: () => unknown) => {
      if (!this.entries.has(key)) { if (this.entries.size >= 32) this.entries.delete(this.entries.keys().next().value!); this.entries.set(key, inspect()); }
      return this.entries.get(key);
    };
    return { documentHash: hash, sections: scope.sectionIds.map((id) => read(`section:${id}`, () => analyzeNativeSection(document, id))), sounds: scope.soundPartIds.map((id) => read(`sound:${id}`, () => inspectEditableSound(document, id, "", 0, "compact"))) };
  }
}
