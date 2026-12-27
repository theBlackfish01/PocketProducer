import { describe, expect, it } from "vitest";
import { applyNativeOperations, automatableDeviceFields, automatableEffectFields, materializedNotes, nativeDocumentSchema, nativeParameterRanges, protectedPartHash } from "./model.js";
import { seedNativeDocument } from "./producer.js";
import { batchWithoutSources, compileToolOperations, inspectEditableSound, nativeBatchSchema, NativeInspectionCache, sceneOperations, sceneWithoutSources, soundBatchSchema, themeDevelopmentSchema, sectionSoundSchema } from "./construction-tools.js";
import { inspectScore } from "./arrangement-tools.js";
import { discoverNativeCapabilities } from "./catalog.js";
import { validateNativeOffline } from "./adapter.js";
import { searchNativeResources } from "./resources.js";
import { channelGain, channelPan, numericControl, sendGain } from "./automation-values.js";
import { buildReference, getTemplateReference } from "./starter-references.js";

const scene = { stepKey: "scene", replaceSeed: true, title: "Exact timing", structure: { bars: 4, sections: [{ id: "first", name: "First", startBar: 0, endBar: 2 }, { id: "last", name: "Last", startBar: 2, endBar: 4 }] },
  parts: [{ id: "lead", name: "Lead", role: "melody", device: { type: "heisenberg", parameters: { "filter.cutoffFrequencyHz": 1200 } }, gain: 0.6, pan: 0 }],
  motifs: [{ id: "theme", partId: "lead", name: "Theme", lengthTicks: 3840, notes: [{ id: "n", startTick: 691, durationTicks: 1201, pitch: 64, velocity: 0.7 }] }],
  placements: [{ partId: "lead", placement: { id: "one", motifId: "theme", startTick: 0, repeats: 2, transpose: 0 } }, { partId: "lead", placement: { id: "two", motifId: "theme", startTick: 7680, repeats: 2, transpose: 0 } }] };
const built = () => applyNativeOperations(seedNativeDocument("Original melody"), sceneOperations(scene));

describe("compound arrangement", () => {
  const seed = seedNativeDocument("Two voices");
  const base = { ...scene, placements: [], parts: [...scene.parts, { ...scene.parts[0], id: "pad", name: "Pad", role: "harmony" }] };
  const edits = [
    { partId: "lead", fill: [{ motifId: "theme", sectionIds: ["first", "last"] }], pan: 0.15,
      eq: [{ id: "cut", hz: 320, db: -2, width: 0.3 }, { id: "air", hz: 6400, db: 1, width: 0.6 }],
      curves: [{ id: "lift", target: "effect.air.postGainDb", points: [[0, 0.5], [15360, 0.57]] }] },
    { partId: "pad", gain: 0.4, notes: [[0, 8040, 57, 0.6], [7680, 1500, 62, 0.45]],
      curves: [{ id: "open", target: "device.filter.cutoffFrequencyHz", points: [[0, 0.25], [3840, 0.6], [7680, 0.4]] }] }
  ];
  const original = applyNativeOperations(seed, sceneOperations(base));
  const combined = () => applyNativeOperations(seed, sceneOperations({ ...base, arrange: edits }, seed));
  const batch = { stepKey: "combine", operations: [{ kind: "arrangeParts", parts: edits }] };

  it("expands scene, batch and sound edits to the same replayable score and mapped Nexus entities", async () => {
    const score = combined();
    expect(score.parts[0]!.placements.map(p => [p.startTick, p.repeats])).toEqual([[0, 2], [7680, 2]]);
    expect(score.parts[0]!.effects[1]).toMatchObject({ type: "stompboxParametricEqualizer", parameters: { frequencyHz: 6400, postGainDb: 1, bandwidthFactor: 0.6 } });
    expect(score.parts[1]!.automation[0]!.points[1]).toEqual({ tick: 3840, value: 0.6, interpolation: "linear" });
    expect(score.parts[1]).toMatchObject({ gain: 0.4, pan: 0 });
    for (const menu of [nativeBatchSchema, soundBatchSchema]) {
      const ops = compileToolOperations(menu.parse(batch).operations, original);
      expect(applyNativeOperations(original, ops)).toEqual(score);
      expect(JSON.stringify(batch.operations).length).toBeLessThan(JSON.stringify(ops).length / 2);
    }
    const together = compileToolOperations([...sceneOperations(base), ...batch.operations], seed);
    expect(applyNativeOperations(seed, together)).toEqual(score);
    const mapped = await validateNativeOffline(score);
    expect(mapped.readback).toMatchObject({ effectDevices: 2, automationEvents: 5 });
    expect(mapped.structuralReadback.automationTracks).toBe(2);
  });

  it("reads the realized parts, including notes held into a section, with no double counting or hidden truncation", () => {
    const score = combined();
    const read = inspectScore(score, { partIds: ["lead", "pad"], sectionIds: ["last"] });
    expect(read.parts[0]!.events).toEqual([[8371, 1201, 64, 0.7], [12211, 1201, 64, 0.7]]);
    expect(read.parts[0]!.placements).toEqual([{ ...score.parts[0]!.placements[1], lengthTicks: 3840 }]);
    expect(read.parts[1]!.events).toEqual(edits[1]!.notes);
    expect(inspectScore(score, { partIds: ["pad"], sectionIds: ["first", "last"] }).parts[0]!.events).toHaveLength(2);
    expect(() => inspectScore(score, { partIds: ["missing"] })).toThrow(/Unknown part/);
    expect(() => inspectScore(score, { partIds: ["pad"], sectionIds: ["missing"] })).toThrow(/Unknown section/);
    score.parts[1]!.notes = Array.from({ length: 400 }, (_, i) => ({ ...score.parts[1]!.notes[0]!, id: `n-${i}`, startTick: i }));
    const dense = inspectScore(score, { partIds: ["pad"] });
    expect(dense.documentHash).not.toBe(read.documentHash);
    expect(dense.parts[0]!.events).toHaveLength(384);
    expect(dense.parts[0]!.omittedEvents).toBe(16);
    expect(materializedNotes(score, "pad")).toHaveLength(400);
  });

  it("rejects ambiguous fills, colliding curves and invalid later rows instead of partially applying an edit", () => {
    const write = (parts: unknown[]) => sceneOperations({ stepKey: "try", arrange: parts }, original);
    expect(() => write([{ partId: "pad" }])).toThrow(/No edits/);
    expect(() => write([edits[0], edits[0]])).toThrow(/Repeated part/);
    expect(() => write([{ partId: "lead", fill: [{ motifId: "theme", sectionIds: ["last", "last"] }] }])).toThrow(/already plays/);
    expect(() => write([{ partId: "pad", fill: edits[0]!.fill }])).toThrow(/No motif/);
    expect(() => write([edits[0], { partId: "pad", notes: [[0, 10, 45, 1.01]] }])).toThrow();
    expect(() => write([edits[0], { partId: "pad", eq: [{ id: "ouch", hz: 500, db: 20, width: 0.3 }] }])).toThrow();
    expect(() => write([edits[0], { partId: "pad", curves: [{ id: "x", target: "gain", points: [[0, 0], [0, 1]] }] }])).toThrow(/Invalid automation/);
    expect(() => write([{ partId: "lead", gain: 0, eQ: [] }])).toThrow();
    expect(() => sceneOperations({ ...base, motifs: [{ ...base.motifs[0], lengthTicks: 3000 }], arrange: edits }, seed)).toThrow(/cannot tile/);
    expect(() => compileToolOperations([{ kind: "arrangeParts", parts: [{ partId: "pad", curves: edits[1]!.curves }] }], combined())).toThrow(/already exists/);
    expect(() => applyNativeOperations(original, write(edits), ["pad"])).toThrow(/Protected part/);
    expect(original).toEqual(applyNativeOperations(seed, sceneOperations(base)));
  });

  it("keeps the expanded limit and does not silently drop owned recordings on the source-free menu", () => {
    const prefix = Array.from({ length: 126 }, () => ({ kind: "setMix", partId: "lead", gain: 0.6 }));
    expect(() => compileToolOperations([...prefix, ...batch.operations], original)).toThrow(/limit 128/);
    expect(sceneWithoutSources.parse({ ...base, arrange: edits }).arrange).toEqual(edits);
    expect(() => sceneWithoutSources.parse({ ...base, parts: [{ ...base.parts[0], sourceRegions: [{}] }] })).toThrow();
    const available = batchWithoutSources.shape.operations.element.options.map(o => o.shape.kind.value);
    expect(available).toEqual(nativeBatchSchema.shape.operations.element.options.map(o => o.shape.kind.value)
      .filter(name => !["placeSource", "replaceSource", "removeSource"].includes(name)));
    expect(available).toContain("placeLibrarySample");
  });

  it("recognizes channel pan in compound automation without accepting an invented target or hiding duplicate lanes", () => {
    const lane = (target: string) => ({ id: "move", target, points: [[0, 0.4], [3840, 0.6]] });
    const write = (target: string) => sceneOperations({ stepKey: "pan", arrange: [{ partId: "pad", curves: [lane(target)] }] }, original);
    expect(write("channel.pan")).toEqual(write("pan"));
    expect(write("channel.gain")).toEqual(write("gain"));
    expect(write("device.gain")).not.toEqual(write("gain"));
    expect(() => write("channel.spatial")).toThrow(/unsupported or dangling/);
    expect(() => sceneOperations({ stepKey: "dup", arrange: [{ partId: "pad", curves: [lane("pan"), { ...lane("channel.pan"), id: "other" }] }] }, original)).toThrow(/already exists/);
  });

  it("moves pitched parts once through rests, shared phrases and held notes without changing the phrasing", () => {
    const score = combined();
    const pad = score.parts[1]!;
    pad.notes = [{ ...pad.notes[0]!, velocity: 0.63729 }];
    score.motifs.push({ ...score.motifs[0]!, id: "unused" });
    const shift = { kind: "transposeParts", partIds: ["lead", "pad", "lead"], semitones: 2 };
    const operations = compileToolOperations(nativeBatchSchema.parse({ stepKey: "lift", operations: [shift] }).operations, score);
    expect(operations.map(o => o.kind)).toEqual(["replaceMotif", "replaceNotes"]);
    const moved = applyNativeOperations(score, operations);
    for (const p of score.parts) {
      expect(materializedNotes(moved, p.id)).toEqual(materializedNotes(score, p.id).map(n => ({ ...n, pitch: n.pitch + 2 })));
    }
    expect(moved.motifs[1]).toEqual(score.motifs[1]);
    expect(moved.parts[0]).toEqual(score.parts[0]);
    expect(moved.parts[1]!.notes[0]).toMatchObject({ velocity: 0.63729, durationTicks: 8040 });
    expect(() => applyNativeOperations({ ...score, protectedMotifIds: ["theme"] }, operations)).toThrow(/Protected motif/);
    expect(() => applyNativeOperations(score, operations, ["pad"])).toThrow(/Protected part/);
    expect(() => compileToolOperations([{ ...shift, semitones: 0 }], score)).toThrow();
    expect(() => compileToolOperations([shift], original)).toThrow(/Cannot transpose/);
    pad.role = "percussion";
    expect(() => compileToolOperations([shift], score)).toThrow(/Cannot transpose/);
    pad.role = "harmony";
    pad.notes[0]!.pitch = 126;
    expect(() => compileToolOperations([shift], score)).toThrow(/MIDI range/);
  });
});

describe("focused construction tools", () => {
  it("expands compact patterns exactly with stable bounded note IDs and ordinary validation", async () => {
    const { motifs, ...base } = scene;
    const pattern = { ...motifs[0], id: "m".repeat(64), events: [[691, 1201, 64, 0.7], [2160, 240, 67, 0.5]] };
    const compact = { ...base, patterns: [pattern], placements: [{ partId: "lead", placement: { id: "first", motifId: pattern.id, startTick: 0, repeats: 1, transpose: 0 } }] };
    const operations = sceneOperations(compact);
    expect(sceneOperations(compact)).toEqual(operations);
    const doc = applyNativeOperations(seedNativeDocument("Original"), operations);
    expect(doc.motifs[0]!.notes.map(({ startTick, durationTicks, pitch, velocity }) => [startTick, durationTicks, pitch, velocity])).toEqual(pattern.events);
    expect(new Set(doc.motifs[0]!.notes.map((n) => n.id)).size).toBe(2);
    expect(doc.motifs[0]!.notes.every((n) => n.id.length <= 64)).toBe(true);
    expect(() => sceneOperations({ ...compact, patterns: [{ ...pattern, events: [[0.5, 20, 64, 0.7]] }] })).toThrow();
    expect(() => applyNativeOperations(doc, sceneOperations({ patterns: [pattern], stepKey: "duplicate" }))).toThrow();
    expect((await validateNativeOffline(doc)).readback.noteEntities).toBeGreaterThan(0);
  });
  it("ranks normal multiword recipe queries and pages sound controls without invented values", () => {
    expect(searchNativeResources("warm soft synth bass lead chords", []).presetRecipes.length).toBeGreaterThan(0);
    expect(searchNativeResources("unknownxyznothing", []).presetRecipes).toEqual([]);
    const first = inspectEditableSound(built(), "lead");
    expect(first.device.controls.length).toBeLessThanOrEqual(12);
    expect(first.device.nextOffset).toBe(12);
    const next = inspectEditableSound(built(), "lead", "", 12);
    expect(next.device.controls.some((c) => first.device.controls.some((a) => a.parameter === c.parameter))).toBe(false);
    expect(inspectEditableSound(built(), "lead", "filter").device.controls.every((c) => c.parameter.includes("filter"))).toBe(true);
  });
  it("leaves an explicit Heisenberg knob position alone when overriding a calibrated recipe", () => {
    const parts = [{ ...scene.parts[0], recipe: "ember-reed" }];
    const score = applyNativeOperations(seedNativeDocument("Reed"), sceneOperations({ ...scene, parts }));
    const parameters = score.parts[0]!.device.parameters;
    expect(parameters["operatorA.gain"]).toBeDefined();
    expect(parameters["filter.cutoffFrequencyHz"]).toBe(1200);
  });
  it("maps the exact-tick scene through the pinned offline Nexus validator", async () => {
    const result = await validateNativeOffline(built());
    expect(result.readback.noteEntities).toBeGreaterThan(0);
  });
  it("constructs exact off-grid tick music without rounding or implicit form", () => {
    const document = built();
    expect(document.motifs[0]?.notes[0]).toMatchObject({ startTick: 691, durationTicks: 1201 });
    expect(document.sections.map((s) => s.endBar)).toEqual([2, 4]);
    expect(document.parts[0]?.placements).toHaveLength(2);
    expect(() => sceneOperations({ ...scene, motifs: [{ ...scene.motifs[0], lengthTicks: 0.72 }] })).toThrow();
  });
  it("develops only a named instance with genuine family lineage and lock enforcement", () => {
    const base = built();
    const args = themeDevelopmentSchema.parse({ stepKey: "develop", operations: [{ kind: "varyMotifInstance", partId: "lead", placementId: "two", newMotifId: "answer", name: "Answer", pitchShiftSemitones: 7 }] });
    const after = applyNativeOperations(base, args.operations);
    expect(after.parts[0]?.placements[0]?.motifId).toBe("theme");
    expect(after.motifs.find((m) => m.id === "answer")).toMatchObject({ familyId: "theme", derivedFromMotifId: "theme" });
    expect(after.motifs.find((m) => m.id === "answer")?.notes[0]?.pitch).toBe(71);
    expect(() => applyNativeOperations({ ...base, protectedPartIds: ["lead"] }, args.operations)).toThrow();
    expect(protectedPartHash(base, "lead")).toBe(protectedPartHash(built(), "lead"));
  });
  it("shapes a section with retained outside curves; rejects unrelated operations", () => {
    const base = applyNativeOperations(built(), [{ kind: "addAutomation", partId: "lead", automation: { id: "tone", target: "device.filter.cutoffFrequencyHz", points: [{ tick: 0, value: 0.2 }, { tick: 15360, value: 0.2 }] } }]);
    const args = sectionSoundSchema.parse({ stepKey: "shape", operations: [{ kind: "editSectionAutomation", partId: "lead", sectionId: "last", automationId: "tone", points: [{ tick: 7680, value: 0.2, interpolation: "linear" }, { tick: 15000, value: 0.6 }, { tick: 15360, value: 0.2 }] }] });
    const after = applyNativeOperations(base, args.operations);
    expect(after.parts[0]?.automation[0]?.points[0]).toEqual(base.parts[0]?.automation[0]?.points[0]);
    expect(after.parts[0]?.automation[0]?.points.at(-1)?.value).toBe(0.2);
    expect(() => sectionSoundSchema.parse({ stepKey: "bad", operations: [{ kind: "removePart", partId: "lead" }] })).toThrow();
  });
  it("returns only canonical writable sound controls without inventing defaults", () => {
    const result = inspectEditableSound(built(), "lead");
    expect(result.device.controls.find((c) => c.parameter === "filter.cutoffFrequencyHz")).toMatchObject({ value: 1200, unit: expect.stringContaining("SDK position"), automationTarget: "device.filter.cutoffFrequencyHz", sdkDefault: expect.any(Number), display: expect.any(String), normalized: expect.any(Number) });
    expect(inspectEditableSound(built(), "lead", "operatorA.waveformIndex").device.controls.find((c) => c.parameter === "operatorA.waveformIndex")?.value).toBeNull();
    expect(result.editExample.device).toEqual(built().parts[0]?.device);
  });
  it("starts a Velvet Hour fade at the actual channel gain and leaves existing lane units alone", async () => {
    const score = buildReference(getTemplateReference("soul-v1"));
    const { mix } = inspectEditableSound(score, "keys");
    expect(mix.gain).toBe(.56);
    expect(channelGain.fromAutomationValue(mix.automationValues.gain)).toBeCloseTo(.56, 6);
    expect(channelPan.fromAutomationValue(mix.automationValues.pan)).toBeCloseTo(mix.pan, 6);
    const points = [[84480, .56], [88320, .30], [92160, .08]];
    const automation = { id: "home-fade", target: "gain.linear", points: points.map(([tick, value]) => ({ tick, value, interpolation: "linear" })) };
    const direct = compileToolOperations([{ kind: "addAutomation", partId: "keys", automation }], score);
    const batch = compileToolOperations([{ kind: "arrangeParts", parts: [{ partId: "keys", curves: [{ ...automation, points }] }] }], score);
    expect(batch).toEqual(direct);
    const after = applyNativeOperations(score, batch);
    const curve = after.parts.find(p => p.id === "keys")!.automation.at(-1)!;
    expect(curve.target).toBe("gain");
    expect(curve.points.map(p => channelGain.fromAutomationValue(p.value))).toEqual(points.map(row => expect.closeTo(row[1]!, 6)));
    expect(compileToolOperations([{ kind: "addAutomation", partId: "keys", automation: curve }], score)).toEqual(direct);
    await validateNativeOffline(after);
  }, 15000);
  it("distinguishes knob position, raw gain and automation values in sound reads", () => {
    const score = buildReference(getTemplateReference("trap-v3"));
    for (const detail of ["compact", "full"] as const) {
      const snare = inspectEditableSound(score, "drums", "snaredrum.snappy", 0, detail).device.controls[0]!;
      expect(snare.automationValue).toBeCloseTo(.74);
      if (detail === "full") expect(snare.normalized).not.toBeCloseTo(snare.automationValue!);
      const mix = inspectEditableSound(score, "lead", "", 0, detail).mix;
      expect(mix.sends.length).toBeGreaterThan(0);
      for (const send of mix.sends) {
        const values: Record<string, number> = mix.automationValues;
        expect(sendGain.fromAutomationValue(values[`send.${send.busId}.gain`]!)).toBeCloseTo(send.gain, 6);
      }
    }
    const lead = inspectEditableSound(score, "lead", "unisonoDetuneSemitones").device.controls[0]!;
    expect(lead).toMatchObject({ unit: "semitones", displayUnit: "cents" });
    const synced = inspectEditableSound(built(), "lead", "lfo1.rateNormalized").device.controls[0]!;
    expect(synced.automationValue).toBe(.5);
    expect(synced.display).toBeUndefined();
  });
  it("keeps every mapped control within Nexus bounds and verifies its automation scale", () => {
    for (const [type, fields] of Object.entries(nativeParameterRanges)) {
      for (const [path, [lo, hi]] of Object.entries(fields)) {
        const spec = numericControl(type, path);
        const tolerance = 1e-6 * Math.max(1, Math.abs(lo), Math.abs(hi));
        expect(lo).toBeGreaterThanOrEqual(spec.range.min - tolerance);
        expect(hi).toBeLessThanOrEqual(spec.range.max + tolerance);
        if (!(automatableDeviceFields[type] ?? automatableEffectFields).has(path)) continue;
        expect(spec.automatable).toBe(true);
        for (const v of [0, .25, .5, .75, 1]) {
          const raw = spec.fromAutomationValue(v);
          expect(spec.fromAutomationValue(spec.toAutomationValue(raw))).toBeCloseTo(raw, 5);
        }
      }
    }
  });
  it("validates insert compressor settings against Nexus independently of group compressors", async () => {
    const base = built();
    const add = (parameters: Record<string, number>) => compileToolOperations([{
      kind: "addEffect", partId: "lead", effect: { id: "comp", type: "stompboxCompressor", parameters }
    }], base);
    for (const [path, value] of [["attackMs", 0], ["attackMs", 150], ["releaseMs", 800], ["makeupGainDb", 20]] as const)
      expect(() => add({ [path]: value })).toThrow(/stompboxCompressor/);
    for (const parameters of [{ attackMs: 1, releaseMs: 1, makeupGainDb: -12 }, { attackMs: 100, releaseMs: 600, makeupGainDb: 12 }]) {
      const doc = applyNativeOperations(base, add(parameters));
      await validateNativeOffline(doc);
      const control = inspectEditableSound(doc, "lead").effects[0]!.controls.find(c => c.parameter === "releaseMs")!;
      expect(control.automationValue).toBeCloseTo(numericControl("stompboxCompressor", "releaseMs").toAutomationValue(parameters.releaseMs));
      if (parameters.releaseMs === 1) expect(control.automationClampedTo).toBe(10);
    }
  }, 15000);
  it("caches only within a document hash and a producer instance", () => {
    const cache = new NativeInspectionCache(), base = built();
    const scope = { sectionIds: ["first"], soundPartIds: ["lead"] };
    const first = cache.read(base, scope);
    expect(cache.read(base, scope).sounds[0]).toBe(first.sounds[0]);
    const after = nativeDocumentSchema.parse({ ...base, title: "Changed" });
    expect(cache.read(after, scope).sounds[0]).not.toBe(first.sounds[0]);
    expect(new NativeInspectionCache().read(base, scope).sounds[0]).not.toBe(first.sounds[0]);
  });
  it.each(["heisenberg parameter ranges", "Beatbox8 drum note mapping", "automation target Heisenberg device filter cutoff frequency"])("discovers useful controls for %s", async (query) => {
    const result = await discoverNativeCapabilities(query);
    expect(result.matches.length).toBeGreaterThan(0);
    expect(result.matches[0]?.writableInPocketProducer).toBe(true);
    expect(result.guidance).toContain("inspect_editable_sound");
  });
  it("gives a useful empty search response without claiming an unsupported match", async () => {
    const result = await discoverNativeCapabilities("xyzunknownsynth");
    expect(result.matches).toEqual([]);
    expect(result.guidance).toContain("No matching capability");
  });
});
