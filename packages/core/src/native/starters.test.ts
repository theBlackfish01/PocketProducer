import { open } from "node:fs/promises";
import { resolve } from "node:path";
import { REPOSITORY_ROOT } from "../config.js";
import { describe, expect, it } from "vitest";
import { validateNativeOffline } from "./adapter.js";
import { compileRecipe, inspectEditableSound, sceneOperations } from "./construction-tools.js";
import { applyNativeOperations, barTicks, materializedNotes, nativeMusicHash } from "./model.js";
import { seedNativeDocument } from "./producer.js";
import { buildReference, getTemplateReference, originalStarterReferences, previousStarterReferences, referenceScene, starterReferences } from "./starter-references.js";
import { checkReviewedKitReplacement, editPassage } from "./passage-edits.js";
import { backingEdition, calibratedTemplates, isStudioEdition, arrangementTemplates, findArrangementTemplate, revisedArrangementTemplates, starterFamilyId } from "./template-catalog.js";
import { starterSuggestions } from "./starters.js";
import { symbolicNativeReview, validateNativeReview } from "./critique.js";
import { compactNativeReviewEvidence } from "./review-evidence.js";
import { chordAttacks } from "./harmony.js";
import { heisenbergCutoff } from "./resources.js";
import { keysFilter, numericControl, sendGain } from "./automation-values.js";
import { automationValueAt } from "./section.js";

async function expectPreview(id: string, hash: string) {
  const file = await open(resolve(REPOSITORY_ROOT, "apps/web/public/templates", id + ".mp3"), "r");
  try {
    const tag = Buffer.alloc(1024);
    await file.read(tag, 0, tag.length, 0);
    expect(tag.subarray(0, 3).toString()).toBe("ID3");
    expect(tag.includes(Buffer.from("Pocket Producer reference " + hash))).toBe(true);
    if (arrangementTemplates.some(t => t.id === id)) {
      expect(tag.includes(Buffer.from("Pocket Producer / Audiotool Studio"))).toBe(true);
    }
  } finally { await file.close(); }
}

describe("original arrangement starters", () => {
  const v1Hashes = {
    "french-house-v1":"93660058b8ca2b30792c455790c7c936d86ff974f1d45770245f095b8ba1dd8b",
    "broken-beat-v1":"1794fadc6384727fee3c931c558f08a7c1167190987453fcb1712d4edbe4ab17",
    "chamber-waltz-v1":"29cd8931f3b5a77fd97f822820abfc433e151a93a94568641aafe1f3cffdf9b4",
    "synthwave-v1":"b5cbde4d3474e9ad2c3297525676f60c6f0d28837def10fb37a767bb25ac4cf7",
    "bossa-nova-v1":"cab96665deec13c0419f7f96df7e60621a22e167d84251b9898c5d2af438e216",
    "tidal-ambient-v1":"7b372a278e8bc65c62f5512d265829691e99ad4d2503924826fc58936c9b823e"
  };
  const recordingHashes = {
    "french-house-v1": "e06b3a4b7ab4ba48468bfe56cd3601bc33e187d6d74ec77b058c16a5860f5f71",
    "broken-beat-v1": "2b520bd485d2ba4bd881b4417cce8b5240266f8ad99e8346b5d3ea3f5dd66f26",
    "chamber-waltz-v1": "6d563a220b10bb19c9504c55836e345fdf53d259c84d7e393b4119aa5b02d89c",
    "synthwave-v1": "ee0c147f86b313747b0c99c72d2ab906fdcb361cc9a60b5ebe7aca4a56494e99",
    "bossa-nova-v1": "b66ddaf274d4152f25b4302aac0c55077b7e5b677604580ef4b80583f4372468",
    "tidal-ambient-v1": "fd6e45d315d01e6e35333fb0bb2b30a22563c70f5d691367f915c212398d5fae"
  };
  it("publishes one editable score per template", () => {
    expect(arrangementTemplates.map(t => t.id)).toEqual(starterReferences.map(r => r.id));
    expect(revisedArrangementTemplates.map(t => t.foundationId)).toEqual(originalStarterReferences.map(r => r.id));
  });
  for (const ref of originalStarterReferences) it(`maps ${ref.title} to editable Nexus notes, automation and its requested drum palette`, async () => {
    const score = buildReference(ref);
    expect(score).toEqual(buildReference(ref));
    expect(nativeMusicHash(score)).toBe(recordingHashes[ref.id]);
    await expectPreview(ref.id, recordingHashes[ref.id]);
    expect(findArrangementTemplate(ref.id)).toMatchObject({ title: score.title, bpm: score.tempoBpm, beats: score.meter.numerator, bars: score.bars });
    expect(score.meter).toEqual({ numerator: ref.beats, denominator: 4 });
    expect(score.tempoBpm).toBe(ref.bpm);
    expect(score.sourceAssetIds).toEqual([]);
    expect(score.parts.some(p => p.device.preset)).toBe(false);
    const landing = (score.bars - 1) * barTicks(score);
    expect(materializedNotes(score, "bass").filter(n => n.startTick >= landing).map(n => n.startTick)).toEqual([landing]);
    expect(materializedNotes(score, "keys").filter(n => n.startTick >= landing).every(n => n.startTick === landing)).toBe(true);
    const bar = (i: number) => materializedNotes(score, "bass").filter(n => n.startTick >= i * barTicks(score) && n.startTick < (i + 1) * barTicks(score));
    const breakSection = score.sections[2]!, lift = score.sections[3]!;
    expect(bar(breakSection.startBar)).toHaveLength(0);
    expect(bar(lift.startBar).length).toBeGreaterThan(0);
    expect(score.motifs.filter(m => m.partId === "lead" && m.derivedFromMotifId).length).toBeGreaterThanOrEqual(3);
    const starter = buildReference(ref, false);
    expect(materializedNotes(starter, "lead")).toEqual([]);
    expect(nativeMusicHash(starter)).toEqual(v1Hashes[ref.id]);
    const sdk = await validateNativeOffline(score);
    expect(sdk.readback.noteEntities).toBeGreaterThan(50);
    expect(sdk.readback.automationEvents).toBe(ref.id === "broken-beat-v1" ? 21 : 6);
    const hasKit = ref.id !== "chamber-waltz-v1" && ref.id !== "tidal-ambient-v1";
    expect(sdk.readback.drumMachines).toBe(hasKit ? 1 : 0);
    if (hasKit) {
      const hits = materializedNotes(score, "drums");
      expect(hits.every(n => n.startTick % 240 === 0 && n.velocity === 1 && n.durationTicks === 240 && n.startTick < landing)).toBe(true);
      expect(sdk.readback.patternRegions).toBeGreaterThan(0);
    }
  }, 30000);

  const ref = originalStarterReferences[0]!;
  const seed = seedNativeDocument("Short house study");
  const base = referenceScene(ref, false);
  it("suggests at most two fitting starters, respecting a captured meter and whole-piece absences", () => {
    expect(starterSuggestions("A skipping UK garage instrumental", null)[0]).toContain("two-step-v3");
    expect(starterSuggestions("A slow one-drop instrumental", null)[0]).toContain("dub-v3");
    expect(starterSuggestions("A restrained half-time trap beat", null)[0]).toContain("trap-v4");
    expect(starterSuggestions("A broken beat in E-flat", null)[0]).toContain("broken-beat-v5");
    for (const [style, id] of [["Neo-soul", "soul-v2"], ["Liquid drum & bass", "liquid-v2"], ["UK drill", "drill-v2"], ["Afro house", "afro-v2"], ["Cinematic electronic", "score-v2"]] as const)
      expect(starterSuggestions(style, null)[0]).toContain(id);
    expect(starterSuggestions("No neo-soul or drill", null)).toEqual([]);
    for (const direction of ["Write a bossa nova instrumental. No trap or 808s.", "No trap, use bossa nova", "Bossa nova without any trap, phonk or 808s"])
      expect(starterSuggestions(direction, null)).toEqual([expect.stringContaining("bossa-nova")]);
    expect(starterSuggestions("No vocals and a trap groove", null)[0]).toContain("trap-v4");
    expect(starterSuggestions("French house with some neo-soul and a waltz feel", null)).toHaveLength(2);
    expect(starterSuggestions("Unmetered solo piano inspired by disco", null)).toEqual([]);
    expect(starterSuggestions("French house", { meter: { numerator: 7, denominator: 8, quote: "7/8" }, roles: [] })).toEqual([]);
    expect(starterSuggestions("Disco without any drums", { meter: null, roles: [{ kind: "absent", role: "drums", section: null, quote: "without any drums", reduceDensity: false }] })).toEqual([]);
  });

  it("can make three distinct house foundations from one palette", () => {
    const docs = (["spare", "signature", "driving"] as const).map((pocket, i) => {
      const input = { ...base, starter: { ...base.starter, pocket, lead: i !== 2 } };
      return applyNativeOperations(seed, sceneOperations(input, seed));
    });
    const counts = docs.map(doc => materializedNotes(doc, "bass").length);
    expect(counts[0]!).toBeLessThan(counts[1]!);
    expect(counts[1]!).toBeLessThan(counts[2]!);
    expect(docs[2]!.parts.some(p => p.id === "lead")).toBe(false);
  });

  it("lets a hook breathe without replacing the bass, drums, authored lead or final chord", async () => {
    for (const reference of [...starterReferences, getTemplateReference("trap-v2"), getTemplateReference("broken-beat-v3")]) {
      const scene = referenceScene(reference);
      const doc = applyNativeOperations(seed, sceneOperations({ ...scene, starter: { ...scene.starter, supportKeys: true } }, seed));
      const old = applyNativeOperations(seed, sceneOperations(scene, seed));
      const keys = (score: typeof doc) => materializedNotes(score, "keys");
      const end = (doc.bars - 1) * barTicks(doc);
      expect(keys(doc).filter(n => n.startTick >= end)).toEqual(keys(old).filter(n => n.startTick >= end));
      expect(doc.parts.filter(p => p.id !== "keys")).toEqual(old.parts.filter(p => p.id !== "keys"));
      if (reference.id === "trap-v2") {
        expect(keys(doc).length).toBeLessThan(keys(old).length);
        const patch = (score: typeof doc) => score.parts.find(p => p.id === "keys")!.device.parameters;
        expect(patch(doc)["envelopeMain.sustainFactor"]).toBe(.48);
        expect(patch(old)["envelopeMain.sustainFactor"]).toBe(.27);
        const start = doc.sections[2]!.startBar * barTicks(doc);
        expect(keys(doc).find(n => n.startTick >= start)?.velocity).toBeCloseTo(.56);
        await validateNativeOffline(doc);
      }
    }
  });

  it("counts tight rolled voicings as one attack, thins whole chords and can leave keys out of a break", async () => {
    const doc = buildReference(getTemplateReference("trap-v2"));
    const section = doc.sections[2]!, ticks = barTicks(doc);
    const inBreak = (n: { startTick: number }) => n.startTick >= section.startBar * ticks && n.startTick < section.endBar * ticks;
    const keys = (score: typeof doc) => materializedNotes(score, "keys");
    const before = chordAttacks(keys(doc).filter(inBreak), ticks);
    expect(before.some(group => group.length > 1 && group[1]!.startTick > group[0]!.startTick)).toBe(true);
    const facts = symbolicNativeReview(doc, null);
    expect(facts.sections[2]!.parts.find(p => p.id === "keys")?.chordAttackGroups).toBe(before.length);
    const compact = compactNativeReviewEvidence(facts, true);
    expect(compact.sections[2]!.parts.find(row => row[0] === "keys")?.[compact.evidenceLayout.part.indexOf("chordAttackGroups")]).toBe(before.length);
    const thin = applyNativeOperations(doc, editPassage(doc, section.id, { kind: "thin", partIds: ["keys"] }));
    const after = chordAttacks(keys(thin).filter(inBreak), ticks);
    expect(after.length).toBeLessThan(before.length);
    for (const group of after) expect(before).toContainEqual(group);
    const rest = { kind: "rest" as const, partIds: ["keys"] };
    const rested = applyNativeOperations(doc, editPassage(doc, section.id, rest));
    expect(keys(rested)).toEqual(keys(doc).filter(n => !inBreak(n)));
    expect(rested.parts.filter(p => p.id !== "keys")).toEqual(doc.parts.filter(p => p.id !== "keys"));
    expect(() => editPassage({ ...doc, protectedPartIds: ["keys"] }, section.id, rest)).toThrow(/protected/);
    expect(() => editPassage(doc, section.id, { ...rest, partIds: ["drums"] })).toThrow(/restKitSection/);
    await validateNativeOffline(rested);
  });

  it("thins the pocket while retaining kick/snare timing, complete voicings and other sections", async () => {
    const before = buildReference(ref), section = before.sections[1]!, bar = barTicks(before);
    const after = applyNativeOperations(before, editPassage(before, section.id, { kind: "thin", partIds: ["drums", "keys", "bass"] }));
    const performance = (score: typeof before, partId: string) => materializedNotes(score, partId).map(n => [n.startTick, n.pitch, n.durationTicks, n.velocity]);
    for (const id of ["drums", "keys", "bass"]) {
      const outside = (n: number[]) => n[0]! < section.startBar * bar || n[0]! >= section.endBar * bar;
      expect(performance(after, id).filter(outside)).toEqual(performance(before, id).filter(outside));
      expect(performance(after, id).length).toBeLessThan(performance(before, id).length);
    }
    expect(performance(after, "drums").filter(n => n[1]! < 42)).toEqual(performance(before, "drums").filter(n => n[1]! < 42));
    const locked = { ...before, protectedPartIds: ["keys"] };
    expect(() => applyNativeOperations(locked, editPassage(locked, section.id, { kind: "thin", partIds: ["keys"] }))).toThrow(/protected/i);
    await validateNativeOffline(after);
  });
  it.each(["trap-v1", "trap-v2", "trap-v3"] as const)("thins %s Drop hats in a five-pattern kit and preserves the shared turnaround", async id => {
    const before = buildReference(getTemplateReference(id));
    expect(inspectEditableSound(before, "drums").noteContract).toMatchObject({ maxPatterns: 28 });
    const drop = before.sections.find(section => section.name === "Drop")!;
    const edit = { kind: "thin" as const, partIds: ["drums"] };
    const operations = editPassage(before, drop.id, edit);
    const after = applyNativeOperations(before, operations);
    const bar = barTicks(before);
    const targetHat = (n: ReturnType<typeof materializedNotes>[number]) =>
      n.startTick >= drop.startBar * bar && n.startTick < drop.endBar * bar && [42, 44, 46].includes(n.pitch);
    const original = materializedNotes(before, "drums"), changed = materializedNotes(after, "drums");
    expect(changed.filter(targetHat).length).toBeLessThan(original.filter(targetHat).length);
    const events = (notes: typeof original) => notes.filter(n => !targetHat(n)).map(({ startTick, durationTicks, pitch, velocity }) => [startTick, durationTicks, pitch, velocity]);
    expect(events(changed)).toEqual(events(original));
    const unaffected = (doc: typeof before) => doc.parts.map(part => part.id === "drums"
      ? { ...part, placements: part.placements.filter(p => p.startTick < drop.startBar * bar || p.startTick >= drop.endBar * bar) }
      : part);
    expect(unaffected(after)).toEqual(unaffected(before));
    expect(after.motifs).toEqual(expect.arrayContaining(before.motifs.filter(m => m.id !== "kit-pocket")));
    expect(after.motifs.filter(m => m.partId === "drums")).toHaveLength(6);
    expect(editPassage(before, drop.id, edit)).toEqual(operations);
    await validateNativeOffline(after);

    const shared = structuredClone(before);
    const later = shared.parts.find(p => p.id === "drums")!.placements.find(p => p.motifId === "kit-lift")!;
    later.motifId = "kit-pocket";
    const pattern = shared.motifs.find(m => m.id === "kit-pocket")!;
    for (let i = 5; i < 28; i++) shared.motifs.push({ ...pattern, id: `extra-${i}` });
    await validateNativeOffline(shared);
    expect(() => editPassage(shared, drop.id, edit)).toThrow(/28 drum slots/);
    shared.motifs.push({ ...pattern, id: "too-many" });
    expect(() => applyNativeOperations(shared, [])).toThrow(/28 pattern slots/);
  });

  it("restores a placed kit pattern for two bars without changing surrounding hits or any other voice", async () => {
    const before = buildReference(originalStarterReferences[1]!);
    const section = before.sections[3]!, bar = barTicks(before);
    const edit = { kind: "reuseKitPattern" as const, partId: "drums", motifId: "kit-pocket", offsetBars: 2, repeats: 2 };
    const ops = editPassage(before, section.id, edit);
    expect(ops).toEqual(editPassage(before, section.id, edit));
    expect(ops.map(o => o.kind)).toEqual(["replacePlacements"]);
    const after = applyNativeOperations(before, ops);
    const start = (section.startBar + edit.offsetBars) * bar, end = start + 2 * bar;
    const hits = (doc: typeof before) => materializedNotes(doc, "drums")
      .sort((a, b) => a.startTick - b.startTick || a.pitch - b.pitch).map(n => [n.startTick, n.pitch, n.durationTicks, n.velocity]);
    const outside = (n: number[]) => n[0]! < start || n[0]! >= end;
    expect(hits(after).filter(outside)).toEqual(hits(before).filter(outside));
    const pattern = before.motifs.find(m => m.id === edit.motifId)!;
    expect(hits(after).filter(n => !outside(n))).toEqual([start, start + bar].flatMap(t =>
      [...pattern.notes].sort((a, b) => a.startTick - b.startTick || a.pitch - b.pitch).map(n => [t + n.startTick, n.pitch, n.durationTicks, n.velocity])));
    expect(after.motifs).toEqual(before.motifs);
    expect(after.parts.filter(p => p.id !== "drums")).toEqual(before.parts.filter(p => p.id !== "drums"));
    expect(() => editPassage(after, section.id, edit)).toThrow(/already fills/);
    expect(() => editPassage(before, section.id, { ...edit, repeats: 8 })).toThrow(/beyond/);
    expect(() => editPassage(before, section.id, { ...edit, partId: "bass" })).toThrow(/same Beatbox8/);
    expect(() => editPassage({ ...before, protectedPartIds: ["drums"] }, section.id, edit)).toThrow(/protected/);
    expect(() => editPassage({ ...before, protectedMotifIds: ["kit-lift"] }, section.id, edit)).toThrow(/protected/);
    await validateNativeOffline(after);
  });

  it("rejects a kit replacement that would cut into a neighboring repetition", () => {
    const score = buildReference(originalStarterReferences[1]!);
    const section = score.sections[3]!, bar = barTicks(score);
    score.motifs.find(m => m.id === "kit-lift")!.lengthTicks = 2 * bar;
    score.parts.find(p => p.id === "drums")!.placements = [{ id: "two-bars", motifId: "kit-lift", startTick: section.startBar * bar, repeats: 2, transpose: 0 }];
    const edit = { kind: "reuseKitPattern" as const, partId: "drums", motifId: "kit-pocket", offsetBars: 1, repeats: 1 };
    expect(() => editPassage(score, section.id, edit)).toThrow(/complete drum repetitions/);
  });

  it("keeps a local drum repair from silencing earlier sections and can rest the requested section with all slots occupied", async () => {
    const score = buildReference(originalStarterReferences[1]!);
    const section = score.sections[3]!, kit = score.parts.find(p => p.id === "drums")!;
    const review = validateNativeReview({ verdict: "Give the arrival more space.", noChangeReason: null,
      findings: [{ priority: "medium", sectionId: section.id, partId: kit.id, observation: "The kit remains busy.", suggestedChange: "Leave the kit silent in this section." }] }, score, true);
    const incomplete = [{ kind: "replacePlacements" as const, partId: kit.id, placements: kit.placements.slice(0, 1) }];
    expect(score.motifs.filter(m => m.partId === kit.id)).toHaveLength(5);
    expect(() => checkReviewedKitReplacement(score, incomplete, review)).toThrow(/would also silence/);
    expect(() => checkReviewedKitReplacement(score, [...incomplete, { kind: "setMix", partId: kit.id, gain: 0.5 }], review)).toThrow(/would also silence/);
    expect(() => checkReviewedKitReplacement(score, incomplete, null)).not.toThrow();
    expect(() => checkReviewedKitReplacement(score, incomplete, { ...review, findings: review.findings.map(f => ({ ...f, sectionId: null })) })).not.toThrow();
    const rest = { kind: "restKitSection" as const, partId: kit.id };
    const scoped = editPassage(score, section.id, rest);
    expect(() => checkReviewedKitReplacement(score, scoped, review)).not.toThrow();
    const after = applyNativeOperations(score, scoped), bar = barTicks(score);
    const outside = materializedNotes(score, kit.id).filter(n => n.startTick < section.startBar * bar || n.startTick >= section.endBar * bar);
    expect(materializedNotes(after, kit.id)).toEqual(outside);
    expect(after.motifs).toEqual(score.motifs);
    expect(() => editPassage(after, section.id, rest)).toThrow(/already silent/);
    expect(() => editPassage({ ...score, protectedPartIds: [kit.id] }, section.id, rest)).toThrow(/editable Beatbox8/);
    expect(() => editPassage({ ...score, protectedMotifIds: ["kit-lift"] }, section.id, rest)).toThrow(/protected phrase/);
    expect(() => editPassage({ ...score, protectedPartIds: [kit.id] }, section.id, rest)).toThrow(/editable/);
    await validateNativeOffline(after);
  });

  it("lands voices together inside a two-bar lead phrase and preserves its earlier performance", async () => {
    const before = buildReference(ref), last = before.sections.at(-1)!, landing = (before.bars - 1) * barTicks(before);
    const args = { kind: "land" as const, voices: [{ partId: "lead", pitches: [74] }, { partId: "bass", pitches: [38] }, { partId: "keys", pitches: [53, 57, 60, 64] }, { partId: "drums", pitches: [] }] };
    const after = applyNativeOperations(before, editPassage(before, last.id, args));
    for (const { partId, pitches } of args.voices) {
      const earlier = (doc: typeof before) => materializedNotes(doc, partId).filter(n => n.startTick < landing).map(n => [n.startTick, n.pitch, n.durationTicks, n.velocity]);
      expect(earlier(after)).toEqual(earlier(before));
      expect(materializedNotes(after, partId).filter(n => n.startTick >= landing).map(n => n.pitch).sort((a, b) => a - b)).toEqual(pitches);
    }
    await validateNativeOffline(after);
  });
  it("honors a new brief's length, key, tempo, landing and omitted lead", () => {
    const structure = { tempoBpm: 109, bars: 6, sections: [{ name: "Pocket", id: "a", startBar: 0, endBar: 3 }, { name: "Landing", id: "b", startBar: 3, endBar: 6 }] };
    const adapted = { ...base, structure, starter: { ...base.starter, chords: ["Em7/B", "Am9"], landing: "Cmaj7/E", arc: ["pocket", "close"], lead: false } };
    const score = applyNativeOperations(seed, sceneOperations(adapted, seed));
    expect(score.bars).toBe(6);
    expect(score.tempoBpm).toBe(109);
    expect(score.parts.find(p => p.id === "lead")).toBeUndefined();
    expect(materializedNotes(score, "bass")[0]!.pitch % 12).toBe(11);
    expect(materializedNotes(score, "bass").at(-1)!.pitch % 12).toBe(4);
  });

  it("accepts an original bass hook in the starter scene without doubling its notes", async () => {
    const original = buildReference(ref, false);
    const custom = { ...base, starter: { ...base.starter, bassLine: "authored", lead: false },
      patterns: [{ id: "bass-hook", name: "Bass question", partId: "bass", lengthTicks: 3840, events: [[240, 360, 43, .8], [1680, 480, 46, .65]] }],
      placements: [{ partId: "bass", placement: { id: "first", motifId: "bass-hook", startTick: 0, repeats: 1, transpose: 0 } }] };
    const score = applyNativeOperations(seed, sceneOperations(custom, seed));
    expect(materializedNotes(score, "bass").map(n => [n.startTick, n.pitch])).toEqual([[240, 43], [1680, 46]]);
    expect(score.parts.find(p => p.id === "bass")!.device).toEqual(original.parts.find(p => p.id === "bass")!.device);
    for (const id of ["keys", "drums"]) expect(materializedNotes(score, id)).toEqual(materializedNotes(original, id));
    expect(score.parts.some(p => p.id === "lead")).toBe(false);
    await validateNativeOffline(score);
  });

  it("identifies an exact local glass patch for review without claiming a remote preset", () => {
    const doc = buildReference(originalStarterReferences[1]!, false);
    const evidence = () => symbolicNativeReview(doc, null).soundEvidence.find(p => p.id === "lead")!;
    expect(evidence()).toMatchObject({ matchedLocalParameterRecipe: "glass-bell", presetHash: null });
    doc.parts.find(p => p.id === "lead")!.effects[0]!.parameters.mix = 0.37;
    expect(evidence().matchedLocalParameterRecipe).toBeUndefined();
  });

  it("rejects conflicting or invalid starter requests before touching an existing score", () => {
    const doubled = { ...base, parts: [{ id: "bass", name: "Bass", role: "bass", recipe: "dusty-bass" }] };
    expect(() => sceneOperations(doubled, seed)).toThrow(/starter already supplies bass/i);
    expect(() => sceneOperations({ ...base, meter: { numerator: 3, denominator: 4 } }, seed)).toThrow(/meter/i);
    expect(() => sceneOperations({ ...base, starter: { ...base.starter, arc: ["open"] } }, seed)).toThrow(/arc/i);
    expect(() => sceneOperations({ ...base, starter: { ...base.starter, landing: "J99" } }, seed)).toThrow(/chord/i);
    expect(() => sceneOperations({ ...base, structure: { ...base.structure, bars: 4 } }, seed)).toThrow(/sections/i);
    expect(() => sceneOperations(base, buildReference(ref))).toThrow(/fresh/i);
    expect(() => sceneOperations(base, { ...seed, protectedPartIds: ["starting-voice"] })).toThrow(/fresh/i);
    expect(seed.parts[0]!.id).toBe("starting-voice");
  });

  it("keeps both bass notes with a repeated ID and recovers from redundant starter drums", () => {
    const motif = { id: "bass-phrase", partId: "bass", name: "Answer", lengthTicks: 3840, notes: [
      { id:"bass-a", startTick: 240, durationTicks: 960, pitch: 41, velocity:.76 },
      { id:"bass-a", startTick: 2640, durationTicks: 720, pitch: 38, velocity:.93 }
    ] };
    const foundation = referenceScene(starterReferences[0]!, false);
    const scene = { ...foundation, motifs:[motif],
      starter:{ ...foundation.starter, bassLine:"authored" },
      placements:[{partId:"bass",placement:{id:"reply",motifId:motif.id,startTick:0,repeats:1,transpose:0}}] };
    expect(() => sceneOperations({ ...scene, grooves:[{partId:"drums",sectionIds:["s2"],style:"four-on-the-floor"}] }, seed))
      .toThrow(/already plays/);
    const ops = sceneOperations(scene, seed);
    expect(sceneOperations(scene, seed)).toEqual(ops);
    const result = applyNativeOperations(seed, ops), written = result.motifs.find(m => m.id === motif.id)!.notes;
    expect(written[0]).toEqual(motif.notes[0]);
    expect(written[1]).toEqual({...motif.notes[1],id:expect.stringMatching(/^n-[0-9a-f]{24}$/)});
    expect(materializedNotes(result, "bass").map(n => n.pitch)).toEqual([41,38]);
    expect(materializedNotes(result, "drums").length).toBeGreaterThan(0);
    // Direct canonical edits must still reject ambiguous identities.
    expect(() => applyNativeOperations(result, [{kind:"defineMotif",motif:{...motif,id:"different"}}])).toThrow(/Duplicate motif notes/);
  });

  it("revoices factory effects in place and keeps customized effects", () => {
    const score = buildReference(originalStarterReferences[0]!, false);
    const apply = (doc: typeof score, partId: string, recipeId: "sub-round" | "house-stab") =>
      applyNativeOperations(doc, compileRecipe({ kind: "applyRecipe", partId, recipeId }, doc));
    const keys = (doc: typeof score) => doc.parts.find(p => p.id === "keys")!;
    const bass = (doc: typeof score) => doc.parts.find(p => p.id === "bass")!;
    expect(keys(apply(score, "keys", "house-stab")).effects).toEqual(keys(score).effects);
    const changed = apply(score, "bass", "sub-round");
    expect(bass(changed).effects.map(fx => fx.id)).toEqual(["fx-1"]);
    expect(bass(changed).effects[0]!.parameters).not.toEqual(bass(score).effects[0]!.parameters);
    expect(bass(apply(changed, "bass", "sub-round")).effects).toEqual(bass(changed).effects);
    const custom = structuredClone(score);
    bass(custom).effects[0]!.parameters.thresholdDb = -23;
    const edited = bass(apply(custom, "bass", "sub-round"));
    expect(edited.effects.map(fx => fx.id)).toEqual(["fx-1", "sub-round-1"]);
    expect(edited.effects[0]!.parameters.thresholdDb).toBe(-23);
  });
});

describe("current arrangements", () => {
  const currentHashes: Record<string, string> = {
    "french-house-v4": "38b1698adc9bada3e1af65c7f5ca632dc927e897dd8715dab75b2fa4425805d2",
    "broken-beat-v5": "a6a950847e259d2f5873afe637360f19a126f807e832f9da853b702b5e8b2eba",
    "chamber-waltz-v4": "429d7a26f4e92d36433512cd8dfd9cdca82a20c0a5559b7bb87213d3be4add8e",
    "synthwave-v4": "0b4fff91993f9b723a9fdd99ae915a62ae27082b96b615dba50cdac66274b470",
    "bossa-nova-v4": "a9aaa2efcf9daead4a48847a784594b7bafcffcc8840e359e07fb5b37470046a",
    "tidal-ambient-v4": "eefd5ec1336dc659a1e1510c1c3d1f5d2c17c9dc1b6fca6c5b3eab96395672d6",
    "two-step-v3": "c9e9f344c72f34d18d5b431626c948f0d440c8d2fa1541488e0d1e04bf16bea4",
    "dub-v3": "ca250f4ecc072209d64962dec3cee58560fd5f101a482e9985d4d49eed7fb30a",
    "trap-v4": "25b11a436b6436759f3100fe39d56cc97f3773502f1a5cf6915d9b50b95d48b7",
    "soul-v2": "3e8fb23063ab2bfb992d82d507e8ac69b863d8f7aa56fe9bce3ebc25ee8095bd",
    "liquid-v2": "acfe2e420ae403bfb98995dd2a2598041e05597d3440974fe53872b8d13f59c6",
    "drill-v2": "680b3586dc295bca35336ded2bebfcf717594e483355ccb9bcf54bae3ca8b92c",
    "afro-v2": "7cc0a9eff248ad5b542425fcf3e55afa9f1eaad26a2a205b1f084243338be226",
    "score-v2": "3ef80a0b1a41c51b3955af29b60c5a273d6f03c9d018674af19a9438b9b0d166",
  };
  const hashes: Record<string, string> = {
    "soul-v1": "6269dd6c0409d43da08c4de7aa7eb2d46ab61b5e2a80e44671896ebae5c32aa7",
    "liquid-v1": "197da2026b2a9c0ed7a65054b742342deb43cd84dab2e03f9604acd4d1c93cfd",
    "drill-v1": "7fe582883719df17fde6dab833897f3fb14ca3797464b9aa6447a8a762d7d353",
    "afro-v1": "9496f8aff59056deba401d76cb01cd95a2e68f5e3a97849a52fba0b95071514d",
    "score-v1": "ac92488b0ddbab6e31edcc8128aaad16471998449b61814901c0cbec53055b78",
    "broken-beat-v4": "73e2d4d3b17f7011f45203ef1991799813beb14263f905d4245d4a5dbc068aee",
    "trap-v3": "333a60913955eb0bf4088eedbbb05ed44f71a056546794b94484d3c4f4076c62",
    "french-house-v3": "4eeb818f2035b1e54a23c8972dfbcab31b49873b7b9bae39065d384498908fe6",
    "broken-beat-v3": "e2f246db62c1559d7bddbf0e96f3f105adab41a9326eee7ff9546d2b056bdd52",
    "chamber-waltz-v3": "a8331da1d14af487d44b7343ee23eb072aa5cae02e7a097ace7478517926ccab",
    "synthwave-v3": "6f4ce44be1328c34699ff358d569c4e6a8dc9753dbb8507bc625bacf2bb6a07d",
    "bossa-nova-v3": "ca141e93e5a09f5578d5d18a9d2fdf91ba1bcc0a441a39f1d0012dfe56c2b435",
    "tidal-ambient-v3": "e3ceefd8149cf86245e0ff720634a40c834850a17061f0fe4fe3897afbc70b21",
    "two-step-v2": "8aaf2cf271449e00316a1ba35cddbbd3a806600bb5d611d3e1860301f41ddbcb",
    "dub-v2": "798e32359385161c19173d4fc28d6ee4ce8dfa73aadd248745de0f46cc0852a3",
    "trap-v2": "d2fa78fe12318d9a4c78a91738a3f9a703b3dc524053b99a392208af0e36041d",
    "french-house-v2": "1f45936bd21eb4a2fd9444c0831dea88e0898ead15b1b908e21bda6b9b5ae431",
    "broken-beat-v2": "4c47f7cc031c10223486ba560a68d62cd5ad38122097f2920a3140f3298ff431",
    "chamber-waltz-v2": "e7727924be967197106bfb787cc79a91a42308599a133eff79e965eb74d872d5",
    "synthwave-v2": "c58d9cc478b3f0b96f610c7049470015ef29936fc61da2d35a049b579eb5db2a",
    "bossa-nova-v2": "8ef81e4fe0e219f5a5f7e1cb9b1f0f780cfa64683555080160ba0afa6b04035f",
    "tidal-ambient-v2": "9e6ed6f66ec1895a27f8da01610c4dc706b6e2eab7a31a576b0e27cbc53ac7bc",
    "two-step-v1": "8bfd8353df56a010dab2cbc08b256bd2fb89c1eb0d80f3cdd3a8e227043b5914",
    "dub-v1": "7993f3a16dabc7bbb1eca0aacfef42c3c9a36895083d85b64fc26bb4f449cfc2",
    "trap-v1": "b744428384b5708d3757d807209d781be44dcd0b030a726296bfe5b1a6ea14fa"
  };
  for (const ref of [...previousStarterReferences, ...starterReferences]) it(`keeps ${ref.id}'s recorded performance editable, including its breaks and replies`, async () => {
    const family = starterFamilyId(ref.id), prior = backingEdition(ref.id);
    const score = buildReference(ref), ticks = barTicks(score);
    const recording = buildReference(ref, true, "reference");
    const hash = nativeMusicHash(recording);
    if (prior === ref.id) expect(hash).toBe(hashes[ref.id]);
    else expect(nativeMusicHash(score)).toBe(currentHashes[ref.id]);
    // Freeze the old performances and check the old static-only calibration.
    // New editions may change the values of these curves, never their timing.
    if (calibratedTemplates.some(template => template.id === prior)) {
      for (const { device } of recording.parts) {
        const hz = device.parameters["filter.cutoffFrequencyHz"];
        if (device.type === "heisenberg" && hz !== undefined) device.parameters["filter.cutoffFrequencyHz"] = heisenbergCutoff(hz);
      }
      expect(buildReference(ref, true, "studio-v4")).toEqual(recording);
      for (const part of recording.parts) for (const curve of part.automation) {
        const actual = score.parts.find(p => p.id === part.id)!.automation.find(a => a.id === curve.id)!;
        for (const [i, point] of curve.points.entries()) {
          const lane = actual.points[i]!.value;
          if (curve.id === "phrase-space") expect(sendGain.fromAutomationValue(lane)).toBeCloseTo(point.value, 6);
          else if (curve.id === "timbre-arc") {
            const hz = Number(keysFilter.toText(keysFilter.fromAutomationValue(lane)));
            expect(hz).toBeGreaterThan(350);
            expect(hz).toBeLessThan(3500);
          } else if (curve.target === "device.gain") {
            expect(numericControl(part.device.type, "gain").fromAutomationValue(lane)).toBeCloseTo(point.value ** 1.5, 6);
          } else throw Error("Unexpected template automation " + curve.id);
          point.value = lane;
        }
      }
      const arc = score.parts.find(p => p.id === "keys")!.automation.find(a => a.id === "timbre-arc")!;
      expect(Math.max(...arc.points.map(p => p.value)) - Math.min(...arc.points.map(p => p.value))).toBeGreaterThan(.4);
      const notes = materializedNotes(score, "keys");
      const dark = notes.filter(n => Number(keysFilter.toText(keysFilter.fromAutomationValue(automationValueAt(arc.points, n.startTick)!))) < 440 * 2 ** ((n.pitch - 69) / 12));
      expect(dark.length / notes.length).toBeLessThan(.05);
    }
    expect(score).toEqual(recording);
    expect(findArrangementTemplate(ref.id)).toMatchObject({ title: score.title, bpm: score.tempoBpm, beats: score.meter.numerator, bars: score.bars });
    await expectPreview(ref.id, nativeMusicHash(score));
    const onsets = (part: string, bar: number) => materializedNotes(score, part)
      .filter(n => n.startTick >= bar*ticks && n.startTick < (bar+1)*ticks).map(n => n.startTick % ticks);
    const pocket = score.sections[1]!.startBar, rest = score.sections[2]!, lift = score.sections[3]!;
    for (const part of ["keys","bass"]) expect(onsets(part, pocket)).not.toEqual(onsets(part, pocket+1));
    expect(onsets("bass", rest.startBar)).toEqual([]);
    expect(onsets("bass", lift.startBar).length).toBeGreaterThan(0);
    expect(materializedNotes(score, "answer").some(n => n.startTick >= lift.startBar*ticks && n.startTick < lift.endBar*ticks)).toBe(true);
    const backing = buildReference(ref, false);
    expect(materializedNotes(backing, "lead")).toEqual([]);
    expect(backing.delayBus).toBeUndefined();
    expect(backing.parts.find(p => p.id === "lead")!.automation.some(curve => curve.id === "phrase-space")).toBe(false);
    const sdk = await validateNativeOffline(score);
    if ("projectKey" in ref && ref.projectKey) {
      expect(score.projectKey).toBe(ref.projectKey);
      const expected = { "Eb major":[4,1], "E minor":[5,12], "C phrygian":[1,16], "A minor":[10,12], "D minor":[3,12] }[ref.projectKey]!;
      expect(sdk.structuralReadback.semanticEntities.find(e => e.type === "config")?.fields).toMatchObject({ keyIndex: expected[0], scaleIndex: expected[1] });
    }
    const drums = score.parts.find(p => p.id === "drums");
    if (family === "trap-v1" && !isStudioEdition(prior)) {
      const bass = materializedNotes(score, "bass");
      const slides = bass.filter((note,i) => i > 0 && note.pitch !== bass[i-1]!.pitch && note.startTick < bass[i-1]!.startTick + bass[i-1]!.durationTicks);
      expect(slides).toHaveLength(2);
      expect(onsets("drums", 1)).toHaveLength(2);
      expect(onsets("bass", pocket)[0]).toBe(240);
      expect(sdk.structuralReadback.semanticEntities).toEqual(expect.arrayContaining([
        expect.objectContaining({ type: "heisenberg", fields: expect.objectContaining({ playModeIndex: 2, glideMs: 90 }) })
      ]));
    }
    if (drums) {
      if (!isStudioEdition(prior) && (family === "two-step-v1" || family === "dub-v1")) {
        const kicks = materializedNotes(score, "drums").filter(n => n.pitch === 36 && Math.floor(n.startTick / ticks) === pocket);
        expect(kicks.map(n => n.startTick % ticks)).toEqual(family === "dub-v1" ? [1920] : [0, 2400]);
      }
      if (isStudioEdition(prior)) expect(score.motifs.filter(m => m.partId === "drums").length).toBeGreaterThan(5);
      else expect(score.motifs.filter(m => m.partId === "drums").map(m => m.id).sort()).toEqual(["kit-lift","kit-open","kit-pickup","kit-pocket","kit-turn"]);
      expect(onsets("drums", rest.startBar)).toEqual([]);
      expect(onsets("drums", rest.endBar-1).length).toBeGreaterThan(0);
      expect(onsets("drums", score.bars-1)).toEqual([]);
      const kit = sdk.structuralReadback.semanticEntities.find(entity => entity.type === "beatbox8");
      expect(kit?.fields).toMatchObject({
        bassdrum: { decay: expect.closeTo(drums.device.parameters["bassdrum.decay"]!) },
        snaredrum: { snappy: expect.closeTo(drums.device.parameters["snaredrum.snappy"]!) }
      });
    }
    expect(sdk.readback.drumMachines).toBe(drums ? 1 : 0);
    const tail = score.parts.find(p => p.id === "lead")!.automation.find(curve => curve.id === "phrase-space");
    if (isStudioEdition(prior) || "previousId" in findArrangementTemplate(ref.id)!) {
      // These breaks deliberately lose the bass and kick. One of the
      // written voices should still carry the listener through to the pickup.
      const start = rest.startBar * ticks, end = rest.endBar * ticks;
      const voices = score.parts.filter(p => p.role !== "percussion" && p.id !== "bass")
        .flatMap(p => materializedNotes(score, p.id))
        .filter(n => n.startTick < end && n.startTick + n.durationTicks > start)
        .sort((a, b) => a.startTick - b.startTick);
      let through = start;
      for (const note of voices) {
        expect(note.startTick - through).toBeLessThanOrEqual(score.ppq);
        through = Math.max(through, note.startTick + note.durationTicks);
      }
      expect(end - through).toBeLessThanOrEqual(score.ppq);
      expect(backing.parts.some(p => p.id === "answer" || p.id === "sustain")).toBe(false);
      // The return has a written middle voice. The hook's lower octave
      // belongs to its instrument, so a melody edit moves both registers.
      const bed = materializedNotes(score, "sustain");
      expect(bed.some(n => n.startTick >= end && n.startTick < lift.endBar*ticks)).toBe(true);
      expect(bed.every(n => n.startTick + n.durationTicks <= lift.endBar*ticks)).toBe(true);
      expect(score.parts.find(p => p.id === "bass")!.pan).toBe(0);
      const patch = score.parts.find(p => p.id === "lead")!.device.parameters;
      expect(patch["operatorC.detuneFactor"]).toBe(.5);
      expect(patch["operatorC.gain"]).toBeGreaterThan(0);
      expect(sdk.structuralReadback.semanticEntities).toEqual(expect.arrayContaining([
        expect.objectContaining({ type: "heisenberg", fields: expect.objectContaining({
          operatorC: expect.objectContaining({ detuneFactor: .5, gain: expect.closeTo(patch["operatorC.gain"]!) })
        }) })
      ]));
      expect(tail?.target).toBe(`send.${(score.delayBus ?? score.reverbBus)!.id}.gain`);
      expect(tail!.points.length).toBeGreaterThan(4);
      expect(tail!.points.at(-1)!.value).toBe(tail!.points[0]!.value);
      const echo = sdk.structuralReadback.semanticEntities.filter(entity => entity.type === "mixerDelayAux");
      if (["chamber-waltz-v1", "bossa-nova-v1", "tidal-ambient-v1"].includes(family)) {
        expect(echo).toEqual([]);
        expect(tail!.points[0]!.value).toBeGreaterThan(0);
      } else {
        const { stepCount, stepLengthIndex, feedbackFactor } = score.delayBus!;
        expect(echo).toMatchObject([{ fields: { stepCount, stepLengthIndex: 1, feedbackFactor: expect.closeTo(feedbackFactor) } }]);
        expect(stepLengthIndex).toBe(1);
        const lead = materializedNotes(score, "lead");
        for (let i = 2; i < tail!.points.length; i += 4) {
          const start = tail!.points[i]!.tick;
          const off = tail!.points[i+1]!.tick;
          expect(lead.some(n => n.startTick === start && start + n.durationTicks === off)).toBe(true);
          const next = lead.find(n => n.startTick > start)?.startTick ?? score.bars * ticks;
          expect(next - off).toBeGreaterThanOrEqual(stepCount * 240);
        }
      }
      expect(score.parts.flatMap(part => part.effects).some(fx => ["stompboxReverb", "stompboxDelay"].includes(fx.type))).toBe(false);
      expect(score.parts.find(p => p.id === "bass")!.sends ?? []).toEqual([]);
      if (!isStudioEdition(prior) && family === "trap-v1") expect(onsets("keys", 0)[0]).toBeGreaterThan(2880);
    } else expect(tail).toBeUndefined();
    const ghostPoints = prior === "broken-beat-v4" || prior === "trap-v3" ? 48 : 0;
    expect(sdk.readback.automationEvents).toBe((drums ? 32 : 22) + ghostPoints + (tail?.points.length ?? 0));
  }, 30_000);

  it.each(["broken-beat-v4","trap-v3"] as const)("anchors %s to the backbeat and softens only isolated hats", id => {
    const score = buildReference(getTemplateReference(id)), ticks = barTicks(score);
    const kit = materializedNotes(score,"drums"), bass = materializedNotes(score,"bass");
    const inBar = (i: number) => kit.filter(n => Math.floor(n.startTick / ticks) === i);
    const levels = score.parts.find(p => p.id === "drums")!.automation[0]!.points;
    const drumGain = numericControl("beatbox8", "gain");
    const level = (tick: number) => drumGain.fromAutomationValue(levels.findLast(p => p.tick <= tick)!.value);
    for (const bar of [2,3,4,5,6,7,12,13,14,15,16,17]) {
      const hits = inBar(bar);
      expect(hits.filter(n => n.pitch === 38).map(n => n.startTick % ticks)).toEqual(id === "trap-v3" ? [1920] : [960,2880]);
      const soft = hits.filter(n => level(n.startTick) < .6);
      expect(soft.map(n => n.pitch)).toEqual([42,42]);
      expect(hits.every(n => n.velocity === 1 && n.startTick % 240 === 0)).toBe(true);
      for (const kick of hits.filter(n => n.pitch === 36))
        expect(bass.some(n => n.startTick >= kick.startTick && n.startTick <= kick.startTick + 240)).toBe(true);
    }
    if (id === "trap-v3") {
      const downbeats = [2,3,4,5,6].map(i => bass.find(n => n.startTick >= i * ticks)!.pitch);
      expect(downbeats).toEqual([31,29,27,26,31]);
    }
    // A held minor second between the accompaniment and hook can obscure
    // both. Keep short passing notes and intentional unisons available.
    const other = ["lead","answer","sustain"].flatMap(p => materializedNotes(score,p));
    for (const key of materializedNotes(score,"keys"))
      expect(other.some(n => Math.abs(n.pitch-key.pitch) === 1 &&
        Math.min(n.startTick+n.durationTicks,key.startTick+key.durationTicks) - Math.max(n.startTick,key.startTick) > 96)).toBe(false);
  });

  it.each(["broken-beat-v4","trap-v3"] as const)("keeps %s custom long forms within the lane budget", id => {
    const scene = referenceScene(getTemplateReference(id), false), seed = seedNativeDocument("Long groove");
    const sections = [{ id:"loop", name:"Groove", startBar:0, endBar:40 }];
    const score = applyNativeOperations(seed, sceneOperations({ ...scene, structure:{ bars:40, sections, tempoBpm:114 },
      starter:{ ...scene.starter, chords:["Em7/B","Am9"], landing:"Cmaj7/E", arc:["pocket"] } }, seed));
    expect(score.parts.find(p => p.id === "drums")!.automation[0]!.points).toHaveLength(2);
    expect(materializedNotes(score,"bass")[0]!.pitch % 12).toBe(11);
    expect(materializedNotes(score,"bass").at(-1)!.pitch % 12).toBe(4);
  });

  it.each(["french-house-v3","broken-beat-v4","trap-v3"] as const)("adapts %s to short sections and leaves the requested bass and lead to the producer", id => {
    const scene = referenceScene(getTemplateReference(id), false), seed = seedNativeDocument("Short pickup");
    const sections = ["Open", "Groove", "Break", "Return", "End"].map((name, i) => ({ id: `s${i}`, name, startBar: i, endBar: i + 1 }));
    const score = applyNativeOperations(seed, sceneOperations({ ...scene, structure: { bars: 5, sections, tempoBpm: 127 },
      starter: { ...scene.starter, chords:["Em7","Cmaj7"], landing:"Am", bassLine:"authored", lead:false, pocket:"spare" } }, seed));
    expect(score.tempoBpm).toBe(127);
    expect(materializedNotes(score,"bass")).toEqual([]);
    expect(score.parts.some(p => p.id === "lead")).toBe(false);
    expect(materializedNotes(score,"keys").some(n => n.startTick >= 4*barTicks(score) && n.pitch%12 === 9)).toBe(true);
  });
});
