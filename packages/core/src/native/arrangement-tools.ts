import { z } from "zod";
import { canonicalHash } from "../domain/hash.js";
import { channelGain, channelPan } from "./automation-values.js";
import { NativeCorrectableError, NativeUnknownIdError } from "./errors.js";
import { barTicks, materializedNotes, nativeDocumentSchema, nativeOperationSchema, nativeParameterRanges, type NativeDocument, type NativeOperation } from "./model.js";

const part = nativeDocumentSchema.shape.parts.element.shape;
const id = part.id;
const note = part.notes.unwrap().element.shape;
const curve = part.automation.unwrap().element.shape;
const point = curve.points.element.shape;
const band = nativeParameterRanges.stompboxParametricEqualizer;

// Homogeneous number arrays travel across provider dialects. Validate each
// position with the canonical field, including the index in a repair message.
function rows(fields: z.ZodNumber[]) {
  return z.array(z.array(z.number()).length(fields.length).superRefine((row, ctx) => {
    fields.forEach((field, i) => {
      const checked = field.safeParse(row[i]);
      if (!checked.success) ctx.addIssue({ code: "custom", path: [i], message: checked.error.issues[0]!.message });
    });
  }));
}
export const noteRows = rows([note.startTick, note.durationTicks, note.pitch, note.velocity]).min(1).max(256);
const range = ([lo, hi]: readonly [number, number]) => z.number().min(lo).max(hi);
export const arrangement = z.array(z.strictObject({
  partId: id,
  fill: z.array(z.strictObject({
    motifId: id, sectionIds: z.array(id).min(1).max(8), transpose: part.placements.unwrap().element.shape.transpose.optional()
  })).min(1).max(8).optional().describe("Repeat a motif to tile each section exactly"),
  notes: noteRows.optional().describe("Add [absoluteTick,durationTicks,pitch,velocity]"),
  gain: part.gain.unwrap().optional(), pan: part.pan.unwrap().optional(),
  eq: z.array(z.strictObject({
    id, hz: range(band.frequencyHz), db: range(band.postGainDb), width: range(band.bandwidthFactor)
  })).min(1).max(8).optional(),
  curves: z.array(z.strictObject({
    id, target: curve.target, points: rows([point.tick, point.value]).min(2).max(128)
  })).min(1).max(16).optional().describe("Lanes [tick,0..1]. Use gain.linear for fades from part gain. Other targets normalized.")
})).min(1).max(12);
export const arrangeParts = z.strictObject({ kind: z.literal("arrangeParts"), parts: arrangement });

const invalid = (message: string, next: string) => new NativeCorrectableError("SYMBOLIC_EDIT_INVALID", message, next);

// Expand against the pre-step score (including earlier operations). There is
// no separate execution or persistence path for a compound edit.
export function compileArrangement(document: NativeDocument, edits: z.infer<typeof arrangement>): NativeOperation[] {
  const ops: NativeOperation[] = [];
  const seen = new Set<string>();
  const ticks = barTicks(document);
  for (const { partId, fill, notes, gain, pan, eq, curves } of edits) {
    const current = document.parts.find(p => p.id === partId);
    if (!current) throw new NativeUnknownIdError("part", partId);
    if (seen.has(partId)) throw invalid(`Repeated part ${partId}`, "Group its edits in one part entry.");
    seen.add(partId);
    const before = ops.length;
    const placements = [...current.placements];
    for (const { motifId, sectionIds, transpose = 0 } of fill ?? []) {
      const motif = document.motifs.find(m => m.id === motifId && m.partId === partId);
      if (!motif) throw invalid(`No motif ${motifId} on ${partId}`, "Define it first or use its owning part.");
      for (const sectionId of sectionIds) {
        const section = document.sections.find(s => s.id === sectionId);
        if (!section) throw new NativeUnknownIdError("section", sectionId);
        const startTick = section.startBar * ticks;
        const end = section.endBar * ticks;
        const repeats = (end - startTick) / motif.lengthTicks;
        if (!Number.isInteger(repeats) || repeats > 64) throw invalid(
          `${motifId} (${motif.lengthTicks} ticks) cannot tile ${sectionId} (${end - startTick} ticks) in 1–64 repeats.`,
          "Use an explicit placement with exact startTick and repeats.");
        if (placements.some(p => p.motifId === motifId && p.transpose === transpose && p.startTick < end && p.startTick + p.repeats * motif.lengthTicks > startTick))
          throw invalid(`${motifId} already plays in ${sectionId}`, "Omit the duplicate fill or edit the existing placement.");
        const placement = { id: `p-${canonicalHash([partId, motifId, sectionId, transpose]).slice(0, 24)}`, motifId, startTick, repeats, transpose };
        placements.push(placement);
        ops.push({ kind: "placeMotif", partId, placement });
      }
    }
    if (notes) ops.push({ kind: "addNotes", partId, notes: notes.map((row, i) => ({
      id: `n-${canonicalHash([partId, row, i]).slice(0, 24)}`, startTick: row[0]!, durationTicks: row[1]!, pitch: row[2]!, velocity: row[3]!
    })) });
    if (gain !== undefined || pan !== undefined) ops.push({ kind: "setMix", partId, gain, pan });
    for (const { id, hz, db, width } of eq ?? []) ops.push({ kind: "addEffect", partId, effect: {
      id, type: "stompboxParametricEqualizer", parameters: { frequencyHz: hz, postGainDb: db, bandwidthFactor: width }
    } });
    const lanes = [...current.automation];
    for (const { id, target: path, points } of curves ?? []) {
      // Known channel aliases only. Preserve device.gain and validate every
      // other path against the actual device, insert chain and sends.
      const target = path === "channel.pan" ? "pan" : path === "channel.gain" || path === "gain.linear" ? "gain" : path;
      if (lanes.some(a => a.id === id || a.target === target)) throw invalid(`Curve ${id} or target ${target} already exists on ${partId}`,
        "Use replaceAutomation or editSectionAutomation for an existing lane.");
      const automation = { id, target, points: points.map(([tick, value]) => ({
        tick: tick!, value: path === "gain.linear" ? channelGain.toAutomationValue(value!) : value!, interpolation: "linear" as const
      })) };
      lanes.push(automation);
      ops.push({ kind: "addAutomation", partId, automation });
    }
    if (ops.length === before) throw invalid(`No edits for ${partId}`, "Supply a fill, notes, mix, EQ or curves.");
  }
  if (ops.length > 128) throw invalid(`Arrangement expands to ${ops.length} operations (limit 128)`, "Split at a section or part boundary using distinct step keys.");
  return z.array(nativeOperationSchema).parse(ops);
}

export const transposeParts = z.strictObject({
  kind: z.literal("transposeParts"), partIds: z.array(id).min(1).max(12),
  semitones: z.number().int().min(-24).max(24).refine(n => n !== 0, "Choose a nonzero shift")
}).describe("Transpose entire pitched parts, including placed motifs. Leave percussion out.");

// A part-wide change should preserve tied notes, motif identity and velocity
// through rests and boundaries. Only change motifs that are actually used.
export function compileTransposition(document: NativeDocument, { partIds, semitones }: z.infer<typeof transposeParts>): NativeOperation[] {
  const ops: NativeOperation[] = [];
  for (const partId of new Set(partIds)) {
    const p = document.parts.find(p => p.id === partId);
    if (!p) throw new NativeUnknownIdError("part", partId);
    if (p.role === "percussion" || p.device.type === "beatbox8" || p.device.type === "audio" || (!p.notes.length && !p.placements.length))
      throw invalid(`Cannot transpose ${partId}`, "Select pitched parts with notes or placed motifs.");
    const shift = (n: typeof p.notes[number]) => {
      const pitch = n.pitch + semitones;
      if (pitch < 0 || pitch > 127) throw invalid(`Transposing ${partId} moves pitch ${n.pitch} outside MIDI range`, "Choose a smaller shift.");
      return { ...n, pitch };
    };
    if (p.notes.length) ops.push({ kind: "replaceNotes", partId, notes: p.notes.map(shift) });
    const used = new Set(p.placements.map(m => m.motifId));
    for (const motif of document.motifs) if (used.has(motif.id))
      ops.push({ kind: "replaceMotif", motif: { ...motif, notes: motif.notes.map(shift) } });
  }
  return ops;
}

export const scoreRead = z.strictObject({
  partIds: z.array(id).min(1).max(6),
  sectionIds: z.array(id).min(1).max(8).optional()
});

// Compare sounding pitches and timing without repeating a whole device, every
// note ID and both free and realized copies on every page. This is a partial
// read, so it never counts towards the full section checks at finish.
export function inspectScore(document: NativeDocument, raw: unknown) {
  const { partIds, sectionIds } = scoreRead.parse(raw);
  const ticks = barTicks(document);
  const windows = [...new Set(sectionIds)].map(id => {
    const section = document.sections.find(s => s.id === id);
    if (!section) throw new NativeUnknownIdError("section", id);
    return { id, startTick: section.startBar * ticks, endTick: section.endBar * ticks };
  });
  const overlaps = (start: number, length: number) => !windows.length || windows.some(w => start < w.endTick && start + length > w.startTick);
  const lengths = new Map(document.motifs.map(m => [m.id, m.lengthTicks]));
  const ids = [...new Set(partIds)];
  const limit = Math.floor(384 / ids.length);
  const parts = ids.map(partId => {
    const p = document.parts.find(p => p.id === partId);
    if (!p) throw new NativeUnknownIdError("part", partId);
    const notes = materializedNotes(document, partId).filter(n => overlaps(n.startTick, n.durationTicks));
    const placements = p.placements.filter(m => overlaps(m.startTick, m.repeats * lengths.get(m.motifId)!));
    const events = notes.slice(0, limit).map(n => [n.startTick, n.durationTicks, n.pitch, n.velocity]);
    const shown = placements.slice(0, 12);
    return {
      partId, protected: document.protectedPartIds.includes(partId), gain: p.gain, pan: p.pan,
      automationValues: { gain: channelGain.toAutomationValue(p.gain), pan: channelPan.toAutomationValue(p.pan) },
      events, omittedEvents: notes.length - events.length,
      placements: shown.map(m => ({ ...m, lengthTicks: lengths.get(m.motifId) })), omittedPlacements: placements.length - shown.length,
      effects: p.effects.map(f => [f.id, f.type]), lanes: p.automation.map(a => [a.id, a.target])
    };
  });
  return { documentHash: canonicalHash(document), windows, parts,
    legend: "MIDI [absoluteTick,durationTicks,pitch,velocity] including overlaps. Inserts [id,type], lanes [id,target]. Narrow the selection for omitted events. Use part, motif or sound reads for IDs, clips and exact settings." };
}
