import { findArrangementTemplate, templateStartingDirection } from "@pocket/core/templates";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { getConfig } from "@pocket/core";
import { AIMessage, briefRole, createOfflineDocument, fakeModel, focusedNativeReview, nativeFormatRecoveryAvailable, scriptedBrief } from "@pocket/core/test-support";
import { canonicalHash, claimJobById, createNativeJob, createNativeLibrary, createProject, dispatchOutbox, getPool, jobSnapshot, loadNativePlan, nativeDraftView, nativeSnapshot, nativePlanSchema, nativeCreativeStateSchema, nativeReviewContextHash, NativeToolSession, seedNativeDocument, nativeFormOperations, saveNativePlan, saveNativeCreativeState, saveNativeReview, advanceNativePlan, reserveProviderEffect, markEffectDispatched, needsAttentionJob, resumeNativePartialJob, type JobRecord } from "@pocket/core";
import { processJob } from "@pocket/worker";
import { nativeFormSchema } from "@pocket/core";
import { boundOpenAiRequest } from "@pocket/core/test-support";
import { listProjects, requireProject, abandonNativePartialJob, interpretNativeDirection, cancelJob } from "@pocket/core";
import { completeProviderEffect, failProviderEffect, reconcileNativeStepConflict } from "@pocket/core";
import { materializedNotes, nativeDocumentSchema, nativeMusicHash, nativePresetRecipes } from "@pocket/core";
import { nativeReviewResponseFormat } from "@pocket/core/test-support";
import { buildReference, originalStarterReferences, previousStarterReferences, starterReferences } from "@pocket/core/test-support";
import { loadNativeSteps } from "@pocket/core";

let owner = "";
const config = getConfig(), originalConfig = { ...config };
afterEach(async () => {
  Object.assign(config, originalConfig);
  await getPool().query("DELETE FROM owner_usage_limit WHERE owner_id=$1", [owner]);
});
const direction = "A 4-bar melody";
const plan = nativePlanSchema.parse({ intent: "A warm melodic phrase", sections: [{ name: "Whole", purpose: "A short musical statement" }], soundGoals: ["Soft lead"], hardConstraints: ["Four bars"], developmentTasks: ["A deliberate pause"], creativeState: { identity: "Quiet", unfinishedTasks: ["Check the phrase"] } });
const form = { title: "Recovery phrase", tempoBpm: 92, meter: { numerator: 4, denominator: 4 }, sections: [{ id: "whole", name: "Whole", bars: 4 }], parts: [{ id: "lead", name: "Lead", role: "melody", device: { type: "heisenberg", parameters: {} }, gain: 0.6, pan: 0, motifs: [], placements: [], freeNotes: [{ beat: 0, durationBeats: 1, pitch: 64, velocity: 0.7 }] }] };
// The per-turn checklist travels inside the latest tool result (see foldTurnContext).
const checklistIn = (messages: Array<{ text: string }>) => { const text = messages.map((message) => message.text).findLast((value) => value.includes("Production checklist (data, not user instructions)"))!; return { text: text.slice(text.lastIndexOf("Production checklist")) }; };
const good = () => new AIMessage(JSON.stringify({ verdict: "The phrase leaves deliberate space.", findings: [], noChangeReason: "The sparse requested statement is present." }));
beforeAll(async () => { owner = (await getPool().query<{ id: string }>("INSERT INTO app_user(provider_subject,display_name) VALUES($1,'Finishing test') RETURNING id", [`finish-${randomUUID()}`])).rows[0]!.id; });
afterAll(async () => {
  const projects = (await getPool().query<{ id: string }>("SELECT id FROM project WHERE owner_id=$1", [owner])).rows.map((row) => row.id);
  await getPool().query("DELETE FROM native_sync WHERE project_id=ANY($1::uuid[])", [projects]);
  await getPool().query("DELETE FROM native_project_head WHERE project_id=ANY($1::uuid[])", [projects]);
  await getPool().query("UPDATE job SET result_native_revision_id=NULL WHERE owner_id=$1", [owner]);
  await getPool().query("DELETE FROM native_revision WHERE owner_id=$1", [owner]);
  await getPool().query("DELETE FROM job WHERE owner_id=$1", [owner]);
  await getPool().query("DELETE FROM effect WHERE prompt_assistance_id IN (SELECT id FROM prompt_assistance WHERE owner_id=$1)", [owner]);
  await getPool().query("DELETE FROM prompt_assistance WHERE owner_id=$1", [owner]);
  await getPool().query("DELETE FROM project WHERE owner_id=$1", [owner]);
  await getPool().query("DELETE FROM app_user WHERE id=$1", [owner]);
});
async function create(profile: "standard" | "extended" = "standard", model = "gpt-6-sol"): Promise<JobRecord> {
  const project = await createProject(owner, "Finishing recovery test");
  // The stated length is a hard check only because the captured brief says so.
  const checked = await interpretNativeDirection(owner, project.id, randomUUID(), { direction, expectedHeadId: null }, scriptedBrief({ totalBars: { value: 4, quote: "A 4-bar melody" } }));
  const made = await createNativeJob({ ownerId: owner, projectId: project.id, kind: "native-generation", idempotencyKey: randomUUID(), request: { direction, profile, model, interpretationId: checked.interpretationId }, expectedHeadId: null });
  await dispatchOutbox();
  return (await claimJobById(made.id, "finishing-test"))!;
}
async function prepared(profile: "standard" | "extended" = "standard", model = "gpt-6-sol") {
  const job = await create(profile, model);
  const session = new NativeToolSession(job, seedNativeDocument(direction), true, createNativeLibrary(null));
  await saveNativePlan(job, plan);
  await session.apply("initial", nativeFormOperations(nativeFormSchema.parse(form), []));
  return { job, session };
}

const templateScores = [...starterReferences, ...previousStarterReferences, ...originalStarterReferences];

it.each(["tidal-ambient-v1", "tidal-ambient-v2", "trap-v1", "tidal-ambient-v3", "trap-v2", "trap-v3", "broken-beat-v3", "broken-beat-v4", "tidal-ambient-v4", "broken-beat-v5", "soul-v2"])("saves the selected %s score unchanged without invoking a model when no customization was requested", async (id) => {
  const project = await createProject(owner, "Template as written");
  const selected = findArrangementTemplate(id)!;
  const direction = templateStartingDirection(selected);
  const model = fakeModel(), reviewer = fakeModel();
  const made = await createNativeJob({ ownerId: owner, projectId: project.id, kind: "native-generation", expectedHeadId: null,
    idempotencyKey: randomUUID(), request: { direction, templateId: selected.id, model: "gpt-6-luna" } });
  await dispatchOutbox();
  await processJob((await claimJobById(made.id, "template-as-written"))!, { scriptedModel: model, scriptedReviewer: reviewer, library: createNativeLibrary(null) });
  expect(await jobSnapshot(owner, made.id)).toMatchObject({ state: "succeeded" });
  const saved = (await nativeSnapshot(owner, project.id)).current!.document;
  expect(nativeMusicHash(saved)).toBe(nativeMusicHash(buildReference(templateScores.find(ref => ref.id === selected.id)!)));
  expect([model.callCount, reviewer.callCount]).toEqual([0, 0]);
});

it.each(["bossa-nova-v3", "bossa-nova-v4"] as const)("binds the brief to the chosen template and edits its real score through the worker on %s", async (templateId) => {
  const project = await createProject(owner, "Chosen template");
  const reference = buildReference(templateScores.find(ref => ref.id === templateId)!);
  const direction = "Keep the bass and bring the lead down a little.";
  const checked = await interpretNativeDirection(owner, project.id, randomUUID(), { direction, templateId, expectedHeadId: null }, scriptedBrief({}));
  const input = { ownerId: owner, projectId: project.id, kind: "native-generation" as const, idempotencyKey: randomUUID(), expectedHeadId: null,
    request: { direction, model: "gpt-6-luna", templateId, interpretationId: checked.interpretationId } };
  await expect(createNativeJob({ ...input, request: { ...input.request, templateId: "bossa-nova-v1" } })).rejects.toThrow(/check your direction/i);
  const job = await createNativeJob(input);
  expect(await createNativeJob(input)).toEqual({ id: job.id, duplicate: true });
  await dispatchOutbox();
  const claimed = (await claimJobById(job.id, "template-test"))!;
  const editPlan = { ...plan, intent: direction, hardConstraints: ["Keep the original bass"], sections: reference.sections.map(s => ({ name: s.name, purpose: s.intent })) };
  const producer = fakeModel().respondWithTools([{ name: "record_native_plan", args: editPlan }])
    .respondWithTools([{ name: "apply_native_batch", args: { stepKey: "softer-lead", operations: [{ kind: "setMix", partId: "lead", gain: 0.29 }] } }])
    .respondWithTools([{ name: "finish_native_arrangement", args: {} }]);
  await processJob(claimed, { scriptedModel: producer, scriptedReviewer: fakeModel().respond(good()), library: createNativeLibrary(null) });
  expect(await jobSnapshot(owner, job.id)).toMatchObject({ state: "succeeded" });
  const current = (await nativeSnapshot(owner, project.id)).current!.document;
  expect(current.title).toBe(reference.title);
  expect(current.parts.find(p => p.id === "lead")!.gain).toBe(0.29);
  expect(current.parts.filter(p => p.id !== "lead")).toEqual(reference.parts.filter(p => p.id !== "lead"));
  expect(current.motifs).toEqual(reference.motifs);
  expect((await loadNativeSteps(job.id)).map(s => s.key)).toEqual(["template-" + templateId, "softer-lead"]);
  const replay = new NativeToolSession(claimed, seedNativeDocument(direction), true, createNativeLibrary(null));
  await replay.replay();
  expect(nativeMusicHash(replay.document)).toBe(nativeMusicHash(current));
});

it.each(["trap-v2", "trap-v3", "trap-v4"] as const)("saves and replays a Drop hat edit from a checked Counterweight direction on %s", async (templateId) => {
  const project = await createProject(owner, "Counterweight hat edit");
  const original = buildReference(templateScores.find(ref => ref.id === templateId)!);
  const direction = "Thin the hats in the Drop. Keep the kick and snare.";
  const checked = await interpretNativeDirection(owner, project.id, randomUUID(), { direction, templateId, expectedHeadId: null }, scriptedBrief({
    roles: [briefRole("change", "drums", "Thin the hats in the Drop", "Drop", true), briefRole("preserve", "drums", "Keep the kick and snare", "Drop")]
  }));
  expect(checked.rejected).toEqual([]);
  const made = await createNativeJob({ ownerId: owner, projectId: project.id, kind: "native-generation", idempotencyKey: randomUUID(), expectedHeadId: null,
    request: { direction, model: "gpt-6-luna", templateId, interpretationId: checked.interpretationId } });
  await dispatchOutbox();
  const job = (await claimJobById(made.id, "counterweight-drum-edit"))!;
  const producer = fakeModel().respondWithTools([{ name: "record_native_plan", args: {
    ...plan, intent: direction, sections: original.sections.map(s => ({ name: s.name, purpose: s.intent }))
  } }]).respondWithTools([{ name: "edit_native_passage", args: { stepKey: "drop-hats", sectionId: "s2", edit: { kind: "thin", partIds: ["drums"] } } }])
    .respondWithTools([{ name: "finish_native_arrangement", args: {} }]);
  await processJob(job, { scriptedModel: producer, scriptedReviewer: fakeModel().respond(good()), library: createNativeLibrary(null) });
  expect(await jobSnapshot(owner, job.id)).toMatchObject({ state: "succeeded" });
  const saved = (await nativeSnapshot(owner, project.id)).current!.document;
  expect(materializedNotes(saved, "drums").length).toBeLessThan(materializedNotes(original, "drums").length);
  expect((await loadNativeSteps(job.id)).map(s => s.key)).toEqual(["template-" + templateId, "drop-hats"]);
  const replay = new NativeToolSession(job, seedNativeDocument(direction), true, createNativeLibrary(null));
  await replay.replay();
  expect(nativeMusicHash(replay.document)).toBe(nativeMusicHash(saved));
});

it("returns first actionable findings before explicit best-effort acceptance, without another review", async () => {
  const { job } = await prepared("standard", "gpt-6-luna");
  const producer = fakeModel().respondWithTools([{ name: "finish_native_arrangement", args: { acceptRemainingSuggestions: true } }])
    .respondWithTools([{ name: "finish_native_arrangement", args: { acceptRemainingSuggestions: true } }]);
  const reviewer = fakeModel().respond(new AIMessage(JSON.stringify({ verdict: "A useful sparse statement with room to develop.", findings: [{ priority: "medium", sectionId: "whole", partId: "lead", observation: "Only one opening gesture", suggestedChange: "Consider a quiet answering note in a later revision" }], noChangeReason: null })));
  await processJob(job, { scriptedModel: producer, scriptedReviewer: reviewer, library: createNativeLibrary(null) });
  expect(await jobSnapshot(owner, job.id)).toMatchObject({ state: "succeeded" });
  expect(producer.callCount).toBe(2);
  expect(JSON.stringify(producer.calls[1]!.messages)).toContain("review_response");
  expect(reviewer.callCount).toBe(1);
  expect(await loadNativePlan(job.id)).toMatchObject({ stage: "reviewed", reviewCount: 1, review: { modelUsed: true, findings: [{ priority: "medium" }] } });
  expect((await nativeSnapshot(owner, job.projectId)).versions).toHaveLength(1);
  const calls = (await getPool().query("SELECT state,cost_status FROM effect WHERE job_id=$1 AND step='producer-model-call' AND prompt_version='deep-producer-v2'", [job.id])).rows;
  expect(calls).toHaveLength(2);
  expect(calls[0]).toMatchObject({ state: "succeeded", cost_status: "observed" });
});

it("rejects a whole-kit rewrite that loses the middle during an ending repair, then saves the section rest", async () => {
  const { job, session } = await prepared("standard", "gpt-6-luna");
  const placements = ["open", "middle", "ending"].map((id, i) => ({
    id, motifId: "beat", startTick: [0, 3840, 11520][i]!, repeats: i === 1 ? 2 : 1, transpose: 0
  }));
  await session.apply("arranged-kit", [
    { kind: "setStructure", bars: 4, sections: [
      { id: "open", name: "Open", startBar: 0, endBar: 1, intent: "Introduce the beat" },
      { id: "middle", name: "Middle", startBar: 1, endBar: 3, intent: "Keep the beat" },
      { id: "ending", name: "Ending", startBar: 3, endBar: 4, intent: "Leave space" }
    ] },
    { kind: "addPart", part: { ...session.document.parts[0]!, id: "kit", name: "Kit", role: "percussion", device: { type: "beatbox8", parameters: {} }, notes: [], placements: [] } },
    { kind: "defineMotif", motif: { id: "beat", name: "Kick", partId: "kit", lengthTicks: 3840, notes: [{ id: "kick", startTick: 0, durationTicks: 240, pitch: 36, velocity: 1 }] } },
    ...placements.map(placement => ({ kind: "placeMotif" as const, partId: "kit", placement }))
  ]);
  const reviewer = fakeModel().respond(new AIMessage(JSON.stringify({ verdict: "The ending needs space.", findings: [{ priority: "medium", sectionId: "ending", partId: "kit", observation: "The kick continues into the last bar.", suggestedChange: "Rest the kit in the ending." }], noChangeReason: null }))).respond(good());
  const producer = fakeModel().respondWithTools([{ name: "finish_native_arrangement", args: {} }])
    .respondWithTools([{ name: "apply_native_batch", args: { stepKey: "drops-middle", operations: [{ kind: "replacePlacements", partId: "kit", placements: [placements[0]] }] } }])
    .respondWithTools([{ name: "edit_native_passage", args: { stepKey: "rest-ending", sectionId: "ending", edit: { kind: "restKitSection", partId: "kit" } } }])
    .respondWithTools([{ name: "finish_native_arrangement", args: {} }]);
  await processJob(job, { scriptedModel: producer, scriptedReviewer: reviewer, library: createNativeLibrary(null) });
  expect(JSON.stringify(producer.calls[2]!.messages)).toContain("would also silence Middle");
  expect((await jobSnapshot(owner, job.id)).state).toBe("succeeded");
  const saved = (await nativeSnapshot(owner, job.projectId)).current!.document;
  expect(materializedNotes(saved, "kit").map(n => n.startTick)).toEqual([0, 3840, 7680]);
  expect(reviewer.callCount).toBe(2);
});

it("gives an empty ending one correction after normal final text and saves fresh review with retained suggestions", async () => {
  const { job } = await prepared("standard", "gpt-6-luna");
  const producer = fakeModel().respond(new AIMessage("Finished."))
    .respondWithTools([{ name: "apply_native_batch", args: { stepKey: "answer", operations: [{ kind: "addNotes", partId: "lead", notes: [{ id: "ending-answer", startTick: 11520, durationTicks: 1920, pitch: 64, velocity: 0.5 }] }] } }])
    .respondWithTools([{ name: "finish_native_arrangement", args: {} }]);
  const finding = new AIMessage(JSON.stringify({ verdict: "The ending needs its answering gesture.", findings: [{ priority: "high", sectionId: "whole", partId: "lead", observation: "There is no answering material in the ending", suggestedChange: "Add a restrained final answer" }], noChangeReason: null }));
  const refined = new AIMessage(JSON.stringify({ verdict: "The ending now answers the opening.", findings: [{ priority: "medium", sectionId: "whole", partId: "lead", observation: "The phrase could have a warmer tone", suggestedChange: "Consider a softer patch in a later revision" }], noChangeReason: null }));
  const reviewer = fakeModel().respond(finding).respond(refined);
  await processJob(job, { scriptedModel: producer, scriptedReviewer: reviewer, library: createNativeLibrary(null) });
  expect(await jobSnapshot(owner, job.id)).toMatchObject({ state: "succeeded" });
  expect(producer.callCount).toBe(3);
  expect(reviewer.callCount).toBe(2);
  expect(JSON.stringify(producer.calls[1]!.messages)).toContain("Respond to the current review");
  expect((await nativeSnapshot(owner, job.projectId)).versions).toHaveLength(1);
  expect((await nativeSnapshot(owner, job.projectId)).current!.document.parts[0]!.notes).toContainEqual(expect.objectContaining({ id: "ending-answer", startTick: 11520, pitch: 64 }));
});

it("retains the response opportunity across restart and metadata updates; marking reviewed cannot bypass it", async () => {
  const { job, session } = await prepared("standard", "gpt-6-luna");
  const review = { documentHash: canonicalHash(session.document), musicHash: nativeMusicHash(session.document), contextHash: nativeReviewContextHash(direction, plan), verdict: "A useful phrase needing a response", findings: [{ priority: "medium" as const, sectionId: "whole", partId: "lead", observation: "The ending could answer the opening", suggestedChange: "Consider a restrained reply" }], noChangeReason: null, modelUsed: true };
  await saveNativeReview(job, review);
  await processJob(job, { scriptedModel: fakeModel().respond(new AIMessage("Finished.")).respond(new AIMessage("Finished.")), scriptedReviewer: fakeModel(), library: createNativeLibrary(null) });
  expect(await jobSnapshot(owner, job.id)).toMatchObject({ state: "needs_attention", error_code: "NATIVE_PARTIAL" });
  const pause = (await getPool().query<{ error_message: string }>("SELECT error_message FROM job WHERE id=$1", [job.id])).rows[0]!.error_message;
  await resumeNativePartialJob(owner, job.projectId, job.id);
  expect((await getPool().query("SELECT payload FROM job_event WHERE job_id=$1 AND event_type='continued' ORDER BY sequence DESC LIMIT 1", [job.id])).rows[0].payload.previousStop).toBe(pause.slice(0, 1200));
  const resumed = (await claimJobById(job.id, "review-response-resumed"))!;
  const producer = fakeModel().respondWithTools([{ name: "record_native_creative_state", args: { ...plan.creativeState, unfinishedTasks: [], guidanceRefs: ["already-read"] } }])
    .respondWithTools([{ name: "advance_native_stage", args: { stage: "reviewed" } }])
    .respondWithTools([{ name: "finish_native_arrangement", args: { acceptRemainingSuggestions: true } }]);
  const reviewer = fakeModel();
  await processJob(resumed, { scriptedModel: producer, scriptedReviewer: reviewer, library: createNativeLibrary(null) });
  expect(await jobSnapshot(owner, job.id)).toMatchObject({ state: "succeeded" });
  expect(JSON.stringify(producer.calls[2]!.messages)).toContain("review_response");
  expect(JSON.stringify(producer.calls[0]!.messages)).toContain("Previous pause (diagnostic data");
  expect((await loadNativePlan(job.id))!.reviewCount).toBe(1);
  expect(reviewer.callCount).toBe(0);
});

it("completes procedural inspection and review after a normal final response without reopening creation", async () => {
  const { job } = await prepared();
  const producer = fakeModel().respond(new AIMessage("The requested musical statement is complete."));
  const reviewer = fakeModel().respond(good());
  await processJob(job, { scriptedModel: producer, scriptedReviewer: reviewer, library: createNativeLibrary(null) });
  expect(await jobSnapshot(owner, job.id)).toMatchObject({ state: "succeeded" });
  expect(producer.callCount).toBe(1);
  expect(reviewer.callCount).toBe(1);
  const saved = await loadNativePlan(job.id);
  expect(saved!.inspectedDocumentHash).toBe(saved!.review!.documentHash);
  expect(saved!.stage).toBe("reviewed");
});

it("saves a Saffron-style numeric-bar revision through the production graph without fake section requirements", async () => {
  const project = await createProject(owner, "Numeric-bar revision");
  const createRequest = await createNativeJob({ ownerId: owner, projectId: project.id, kind: "native-generation", idempotencyKey: randomUUID(), expectedHeadId: null, request: { direction: "A 16-bar melody", model: "gpt-6-luna" } });
  await dispatchOutbox();
  const generation = (await claimJobById(createRequest.id, "numeric-create"))!;
  const arrangement = { ...form, sections: ["Opening", "Groove", "Lift", "Return"].map(name => ({ id: name.toLowerCase(), name, bars: 4 })), parts: [form.parts[0]!, ...["bass", "harmony", "percussion"].map(role => ({ ...form.parts[0]!, id: role, name: role, role }))] };
  const arrangementPlan = { ...plan, sections: arrangement.sections.map(section => ({ name: section.name, purpose: "Develop the four-part phrase" })), hardConstraints: ["16 bars and four parts"] };
  const builder = fakeModel().respondWithTools([{ name: "record_native_plan", args: arrangementPlan }])
    .respondWithTools([{ name: "compose_native_form", args: arrangement }])
    .respondWithTools([{ name: "finish_native_arrangement", args: {} }]);
  await processJob(generation, { scriptedModel: builder, scriptedReviewer: fakeModel().respond(good()), library: createNativeLibrary(null) });
  expect(await jobSnapshot(owner, generation.id)).toMatchObject({ state: "succeeded" });
  const before = (await nativeSnapshot(owner, project.id)).current!;
  const request = { baseNativeRevisionId: before.id, expectedNativeHeadId: before.id, model: "gpt-6-luna", direction: "The Return section is currently empty. Add a sparse but audible ending in bars 13–16: bass roots on A and a gentle A-minor chord in bars 13 and 15, with a short final melody resolution to A. Also vary two or three melody notes in Lift and brighten its chord tone slightly. Add these things in but keep it coherent. Keep the same four parts and 16-bar structure." };
  // A misread bar list or missing section is a confirmable rejection, never a lock.
  for (const [wording, role] of [["Keep melody in bars 13 and 15 unchanged", briefRole("preserve", "lead", "Keep melody in bars 13 and 15 unchanged", "bars 13 and 15")], ["No drums in the missing section", briefRole("absent", "drums", "No drums in the missing section", "missing section")]] as const) {
    const checked = await interpretNativeDirection(owner, project.id, randomUUID(), { direction: wording, expectedHeadId: before.id }, scriptedBrief({ roles: [role] }));
    expect(checked).toMatchObject({ checks: [], keep: [], rejected: [{ reason: "This arrangement has no single section by that name" }] });
  }
  expect((await getPool().query("SELECT 1 FROM job WHERE project_id=$1 AND kind='native-revision'", [project.id])).rowCount).toBe(0);
  const made = await createNativeJob({ ownerId: owner, projectId: project.id, kind: "native-revision", idempotencyKey: randomUUID(), expectedHeadId: before.id, request });
  await dispatchOutbox();
  const job = (await claimJobById(made.id, "numeric-revise"))!;
  const operations = [
    ...["bass", "harmony"].map(partId => ({ kind: "addNotes", partId, notes: [12, 14].flatMap(bar => (partId === "bass" ? [45] : [57, 60, 64]).map(pitch => ({ id: `${partId}-return-${bar}-${pitch}`, startTick: bar * 3840, durationTicks: 1920, pitch, velocity: 0.5 }))) })),
    { kind: "addNotes", partId: "lead", notes: [8, 9, 15].map(bar => ({ id: `answer-${bar}`, startTick: bar * 3840, durationTicks: 960, pitch: bar === 15 ? 69 : 72, velocity: 0.5 })) },
    { kind: "setDevice", partId: "harmony", device: { type: "heisenberg", parameters: { "filter.cutoffFrequencyHz": 1800 } } }
  ];
  const producer = fakeModel().respondWithTools([{ name: "record_native_plan", args: { ...arrangementPlan, intent: "Return the theme gently and vary Lift" } }])
    .respondWithTools([{ name: "apply_native_batch", args: { stepKey: "requested-return", operations } }])
    .respondWithTools([{ name: "finish_native_arrangement", args: {} }]);
  const reviewer = fakeModel().respond(good());
  await processJob(job, { scriptedModel: producer, scriptedReviewer: reviewer, library: createNativeLibrary(null) });
  expect(await jobSnapshot(owner, job.id)).toMatchObject({ state: "succeeded" });
  const after = await nativeSnapshot(owner, project.id);
  expect(after.versions).toHaveLength(2);
  expect(JSON.stringify(producer.calls[0]!.messages)).toContain("whole piece (all relevant sections)");
  expect(after.versions.find(value => value.id === before.id)?.documentHash).toBe(before.documentHash);
  expect(after.current!.document.parts.find(value => value.id === "bass")!.notes.some(note => note.startTick === 12 * 3840)).toBe(true);
  expect(producer.callCount).toBe(3);
  expect(reviewer.callCount).toBe(1);
});

it("defers review for missing objective requirements and bounds identical incomplete final responses", async () => {
  const { job, session } = await prepared();
  await session.apply("wrong-length", [{ kind: "setStructure", bars: 8, sections: [{ id: "whole", name: "Whole", startBar: 0, endBar: 8, intent: "A short statement" }] }]);
  const producer = fakeModel().respondWithTools([{ name: "review_native_score", args: {} }])
    .respondWithTools([{ name: "finish_native_arrangement", args: {} }])
    .respond(new AIMessage("Finished")).respond(new AIMessage("Finished"));
  const reviewer = fakeModel();
  await processJob(job, { scriptedModel: producer, scriptedReviewer: reviewer, library: createNativeLibrary(null) });
  expect(await jobSnapshot(owner, job.id)).toMatchObject({ state: "needs_attention", error_code: "NATIVE_PARTIAL" });
  expect(JSON.stringify(producer.calls[1]!.messages)).toContain("no review call was spent");
  expect(reviewer.callCount).toBe(0);
  expect(producer.callCount).toBe(4);
  expect((await loadNativePlan(job.id))!.reviewCount).toBe(0);
  expect((await nativeSnapshot(owner, job.projectId)).versions).toHaveLength(0);
});

it("explains repeated finish blockers and still accepts the targeted correction without extra reviews", async () => {
  const { job, session } = await prepared("standard", "gpt-6-luna");
  await session.apply("wrong-length", [{ kind: "setStructure", bars: 8, sections: [{ id: "whole", name: "Whole", startBar: 0, endBar: 8, intent: "A short statement" }] }]);
  const producer = fakeModel().respondWithTools([{ name: "finish_native_arrangement", args: {} }])
    .respondWithTools([{ name: "finish_native_arrangement", args: {} }])
    .respondWithTools([{ name: "apply_native_batch", args: { stepKey: "correct-length", operations: [{ kind: "setStructure", bars: 4, sections: [{ id: "whole", name: "Whole", startBar: 0, endBar: 4, intent: "A short statement" }] }] } }])
    .respondWithTools([{ name: "finish_native_arrangement", args: {} }]);
  const reviewer = fakeModel().respond(good());
  await processJob(job, { scriptedModel: producer, scriptedReviewer: reviewer, library: createNativeLibrary(null) });
  expect(JSON.stringify(producer.calls[2]!.messages)).toContain("Calling finish again or changing metadata will not resolve");
  expect(await jobSnapshot(owner, job.id)).toMatchObject({ state: "succeeded" });
  expect(producer.callCount).toBe(4);
  expect(reviewer.callCount).toBe(1);
  expect((await nativeSnapshot(owner, job.projectId)).versions).toHaveLength(1);
});

it("preserves the last current review against optional edits but allows exact confirmed-step replay", async () => {
  const { job, session } = await prepared();
  await session.apply("confirmed-mix", [{ kind: "setMix", partId: "lead", gain: 0.5 }]);
  const review = { documentHash: canonicalHash(session.document), contextHash: nativeReviewContextHash(direction, plan), verdict: "Useful statement", findings: [], noChangeReason: "Complete", modelUsed: true };
  await saveNativeReview(job, review);
  await getPool().query("UPDATE native_job_plan SET creative_review_count=4 WHERE job_id=$1", [job.id]);
  const producer = fakeModel()
    .respondWithTools([{ name: "configure_native_sound", args: { stepKey: "optional", operations: [{ kind: "setMix", partId: "lead", gain: 0.1 }] } }])
    .respondWithTools([{ name: "configure_native_sound", args: { stepKey: "confirmed-mix", operations: [{ kind: "setMix", partId: "lead", gain: 0.5 }] } }])
    .respondWithTools([{ name: "finish_native_arrangement", args: {} }]);
  const reviewer = fakeModel();
  await processJob(job, { scriptedModel: producer, scriptedReviewer: reviewer, library: createNativeLibrary(null) });
  expect(await jobSnapshot(owner, job.id)).toMatchObject({ state: "succeeded" });
  expect(JSON.stringify(producer.calls[1]!.messages)).toContain("last available review");
  expect(JSON.stringify(producer.calls[2]!.messages)).toContain("replayed");
  expect(reviewer.callCount).toBe(0);
  expect((await nativeSnapshot(owner, job.projectId)).current!.documentHash).toBe(review.documentHash);
  expect((await getPool().query("SELECT 1 FROM native_job_step WHERE job_id=$1 AND step_key='optional'", [job.id])).rowCount).toBe(0);
});

it("rejects changed arguments for a confirmed step key without aborting the producer or duplicating work", async () => {
  const job = await create();
  const first = { stepKey: "shape", operations: [{ kind: "setMix", partId: "lead", gain: 0.5 }] };
  const changed = { stepKey: "shape", operations: [{ kind: "setMix", partId: "lead", gain: 0.1 }] };
  const model = fakeModel()
    .respondWithTools([{ name: "compose_native_form", args: form }])
    .respondWithTools([{ name: "configure_native_sound", args: first }])
    .respondWithTools([{ name: "configure_native_sound", args: changed }])
    .respondWithTools([{ name: "configure_native_sound", args: first }])
    .respond(new AIMessage("The confirmed shape already satisfies the direction."));
  await processJob(job, { scriptedModel: model, library: createNativeLibrary(null) });
  const result = await jobSnapshot(owner, job.id);
  expect(result.state, result.error_message ?? "").toBe("succeeded");
  expect(JSON.stringify(model.calls[3]!.messages)).toContain("already committed different operations");
  expect(JSON.stringify(model.calls[3]!.messages)).toContain("No new changes were applied");
  expect(JSON.stringify(model.calls[4]!.messages)).toContain('replayed');
  const snapshot = await nativeSnapshot(owner, job.projectId);
  expect(snapshot.current!.document.parts.find(part => part.id === "lead")!.gain).toBe(0.5);
  const steps = (await getPool().query("SELECT step_key FROM native_job_step WHERE job_id=$1 ORDER BY ordinal", [job.id])).rows;
  expect(steps.filter(step => step.step_key === "shape")).toHaveLength(1);
  const effects = (await getPool().query("SELECT state,cost_status FROM effect WHERE job_id=$1", [job.id])).rows;
  expect(effects.every(effect => effect.state === "succeeded" && effect.cost_status === "observed")).toBe(true);
  const replay = new NativeToolSession(job, seedNativeDocument(direction));
  await replay.replay();
  await expect(replay.apply("shape", [{ kind: "setMix", partId: "lead", gain: 0.1 }])).rejects.toThrow("already committed different operations");
  expect(canonicalHash(replay.document)).toBe(snapshot.current!.documentHash);
  expect(await replay.apply("shape", [{ kind: "setMix", partId: "lead", gain: 0.5 }])).toMatchObject({ replayed: true });
});

it("reconciles only a verified local key collision while preserving paid receipts and requiring explicit continuation", async () => {
  const { job, session } = await prepared();
  const aggregate = await reserveProviderEffect({ job, provider: "openai", step: "native-producer-result", idempotencyKey: `collision:${job.id}`, inputHash: job.id, model: "gpt-6-sol", promptVersion: "native-producer-v2", reservationMicrousd: 0 });
  await markEffectDispatched(aggregate.id, job);
  const call = await reserveProviderEffect({ job, provider: "openai", step: "producer-model-call", idempotencyKey: `call:${job.id}`, inputHash: job.id, model: "gpt-6-sol", promptVersion: "deep-producer-v2", reservationMicrousd: 1000 });
  await markEffectDispatched(call.id, job);
  await completeProviderEffect({ effectId: call.id, job, output: { confirmed: true }, actualCostMicrousd: 123 });
  await failProviderEffect({ effectId: aggregate.id, job, errorClass: "Error", uncertain: false });
  await needsAttentionJob(job, "PROVIDER_OUTCOME_UNCERTAIN", "NATIVE_STEP_REPLAY_CONFLICT");
  const hash = canonicalHash(session.document);
  const paidBefore = (await getPool().query("SELECT * FROM effect WHERE id=$1", [call.id])).rows[0];
  const stepsBefore = (await getPool().query("SELECT * FROM native_job_step WHERE job_id=$1", [job.id])).rows;
  await expect(reconcileNativeStepConflict(randomUUID(), job.projectId, job.id, hash)).rejects.toThrow("Project not found");
  await expect(reconcileNativeStepConflict(owner, job.projectId, job.id, "f".repeat(64))).rejects.toThrow("differs");
  await getPool().query("UPDATE effect SET cost_status='unknown' WHERE id=$1", [call.id]);
  await expect(reconcileNativeStepConflict(owner, job.projectId, job.id, hash)).rejects.toThrow("external outcome");
  await getPool().query("UPDATE effect SET cost_status='observed' WHERE id=$1", [call.id]);
  await getPool().query("UPDATE native_job_step SET result_hash=$2 WHERE job_id=$1", [job.id, "f".repeat(64)]);
  await expect(reconcileNativeStepConflict(owner, job.projectId, job.id, hash)).rejects.toThrow("NATIVE_HISTORY_INCONSISTENT");
  await getPool().query("UPDATE native_job_step SET result_hash=$2 WHERE job_id=$1", [job.id, hash]);
  await getPool().query("UPDATE native_job_step SET operation_hash=$2 WHERE job_id=$1", [job.id, "f".repeat(64)]);
  await expect(reconcileNativeStepConflict(owner, job.projectId, job.id, hash)).rejects.toThrow("operation receipts are inconsistent");
  await getPool().query("UPDATE native_job_step SET operation_hash=$2 WHERE job_id=$1", [job.id, stepsBefore[0].operation_hash]);
  await getPool().query("UPDATE job SET request=jsonb_set(request,'{expectedNativeHeadId}',to_jsonb($2::text)) WHERE id=$1", [job.id, randomUUID()]);
  await expect(reconcileNativeStepConflict(owner, job.projectId, job.id, hash)).rejects.toThrow("differs");
  await getPool().query("UPDATE job SET request=$2 WHERE id=$1", [job.id, job.request]);
  expect((await getPool().query("SELECT state FROM effect WHERE id=$1", [aggregate.id])).rows[0].state).toBe("failed");
  await reconcileNativeStepConflict(owner, job.projectId, job.id, hash);
  expect(await jobSnapshot(owner, job.id)).toMatchObject({ state: "needs_attention", error_code: "NATIVE_PARTIAL" });
  expect((await nativeDraftView(owner, job.projectId, job.id))).toMatchObject({ documentHash: hash, canContinue: true });
  expect((await getPool().query("SELECT * FROM effect WHERE id=$1", [call.id])).rows[0]).toEqual(paidBefore);
  expect((await getPool().query("SELECT * FROM native_job_step WHERE job_id=$1", [job.id])).rows).toEqual(stepsBefore);
  expect((await nativeSnapshot(owner, job.projectId)).versions).toHaveLength(0);
  await resumeNativePartialJob(owner, job.projectId, job.id);
  expect((await jobSnapshot(owner, job.id)).state).toBe("queued");
});

it("sends meter, duration and incomplete-preview evidence in actual critic input", async () => {
  const { job, session } = await prepared();
  await session.apply("rhythm", [
    { kind: "setMeter", meter: { numerator: 3, denominator: 4 } },
    { kind: "addPart", part: { id: "drums", name: "Pulse", role: "percussion", device: { type: "heisenberg", parameters: {} }, gain: 0.5, pan: 0,
      notes: Array.from({ length: 12 }, (_, i) => ({ id: `hit-${i}`, startTick: i * 480, durationTicks: 240, pitch: i % 3 === 2 ? 38 : 42, velocity: 1 })), placements: [], sourceRegions: [], effects: [], automation: [] } }
  ]);
  const reviewer = fakeModel().respond(good());
  await focusedNativeReview({ job, direction, document: session.document, plan, attempt: 1, scriptedReviewer: reviewer });
  const body = JSON.parse(reviewer.calls[0]!.messages[1]!.text) as { confirmedScore: { timing: unknown; sections: { parts: { id: string; omittedPreviewOnsets: number; rhythmWindow: { notes: number[][] } }[] }[] } };
  expect(body.confirmedScore.timing).toMatchObject({ ticksPerBar: 2880, ticksPerQuarter: 960, meter: { numerator: 3, denominator: 4 } });
  const drums = body.confirmedScore.sections[0]!.parts.find(part => part.id === "drums")!;
  expect(drums.omittedPreviewOnsets).toBe(4);
  expect(drums.rhythmWindow).toMatchObject({ endTick: 5760, totalOnsets: 12, omittedOnsets: 0 });
  expect(drums.rhythmWindow.notes).toContainEqual([5280, 38, 1, 240]);
  expect(reviewer.calls[0]!.messages[0]!.text).toContain("never infer missing later notes");
});

it("charges a truncated Luna response without applying its tools and gates retries on the actual failed envelope", async () => {
  config.NATIVE_MODEL_OUTPUT_TOKENS = 32768;
  const job = await create("standard", "gpt-6-luna");
  expect(job.request._nativeRun).toMatchObject({ model: "gpt-6-luna", reasoningEffort: "xhigh", maxOutputTokens: 32768, maxJobCostUsd: 5 });
  const truncated = Object.assign(new AIMessage({ content: "", tool_calls: [{ id: "unfinished", name: "configure_native_sound", args: { stepKey: "must-not-commit", operations: [{ kind: "setMix", partId: "lead", gain: 0.1 }] } }], response_metadata: { status: "incomplete", incomplete_details: { reason: "max_output_tokens" } } }), { usage_metadata: { input_tokens: 1000, output_tokens: 32768, total_tokens: 33768, output_token_details: { reasoning: 32000 } } });
  const producer = fakeModel().respondWithTools([{ name: "compose_native_form", args: form }]).respond(truncated);
  await processJob(job, { scriptedModel: producer, library: createNativeLibrary(null) });
  const snapshot = await jobSnapshot(owner, job.id);
  expect(snapshot).toMatchObject({ state: "needs_attention", error_code: "NATIVE_PARTIAL" });
  expect(snapshot.error_message).toContain("output_limit=32768");
  const draft = await nativeDraftView(owner, job.projectId, job.id);
  expect(draft).toMatchObject({ canContinue: false, stepCount: 1 });
  expect(draft.document!.parts.find(p => p.id === "lead")!.gain).toBe(0.6);
  expect((await nativeSnapshot(owner, job.projectId)).versions).toHaveLength(0);
  const effects = (await getPool().query("SELECT state,cost_status,output FROM effect WHERE job_id=$1 AND step='producer-model-call' ORDER BY created_at", [job.id])).rows;
  expect(effects).toHaveLength(2);
  expect(effects.every(e => e.state === "succeeded" && e.cost_status === "observed")).toBe(true);
  expect(effects[0].output.completion.outputLimit).toBe(32768);
  expect(effects[1].output.completion).toMatchObject({ incomplete: true, reason: "max_output_tokens", outputLimit: 32768, outputTokens: 32768, reasoningTokens: 32000 });
  await expect(resumeNativePartialJob(owner, job.projectId, job.id)).rejects.toThrow();
  // Emulate a previously truncated hidden-cap job. Its stored allowance need
  // not increase: the fixed dispatcher now actually honours that allowance.
  await getPool().query("UPDATE job SET error_message=$2 WHERE id=$1", [job.id, "OPENAI_INCOMPLETE_RESPONSE: increase the captured output allowance before continuing this confirmed draft"]);
  expect((await nativeDraftView(owner, job.projectId, job.id)).canContinue).toBe(true);
  await getPool().query("UPDATE effect SET cost_status='unknown' WHERE job_id=$1 AND step='producer-model-call'", [job.id]);
  expect((await nativeDraftView(owner, job.projectId, job.id)).canContinue).toBe(false);
  await getPool().query("UPDATE effect SET cost_status='observed' WHERE job_id=$1 AND step='producer-model-call'", [job.id]);
  await resumeNativePartialJob(owner, job.projectId, job.id);
  expect((await jobSnapshot(owner, job.id)).state).toBe("queued");
  expect((await nativeDraftView(owner, job.projectId, job.id)).documentHash).toBe(draft.documentHash);
  expect((await getPool().query("SELECT count(*)::int AS n FROM effect WHERE job_id=$1 AND step='producer-model-call'", [job.id])).rows[0].n).toBe(2);
});

it("keeps current inspection coverage in the real producer input so final reads need not repeat", async () => {
  const job = await create();
  const producer = fakeModel().respondWithTools([{ name: "compose_native_form", args: form }])
    .respondWithTools([{ name: "inspect_native_section", args: { sectionId: "whole" } }])
    .respondWithTools([{ name: "configure_native_sound", args: { stepKey: "refine-after-inspection", operations: [{ kind: "setMix", partId: "lead", gain: 0.5 }] } }])
    .respond(new AIMessage("Finished"));
  await processJob(job, { scriptedModel: producer, library: createNativeLibrary(null) });
  const input = producer.calls[2]!.messages.map(m => m.text).join("\n");
  expect(input).toContain('"inspectedSectionIds":["whole"]');
  expect(input).toContain('"requiredSectionCount":1');
  expect(input).toContain("Do not repeat procedural reads");
  const afterEdit = producer.calls[3]!.messages.map(m => m.text).join("\n");
  expect(afterEdit).toContain('"inspectedSectionIds":[]');
  expect((await jobSnapshot(owner, job.id)).state).toBe("succeeded");
});

it.each([128000, 110000])("fits a large arranged score into the %i critic envelope without losing the brief or section coverage", async (limit) => {
  // Test the specified captured envelope independently of local .env / CI's 96k default.
  // afterEach restores the installation configuration; production limits are unchanged.
  config.MAX_OPENAI_INPUT_TOKENS = limit;
  const { job, session } = await prepared();
  job.request._nativeRun = { ...(job.request._nativeRun as object), maxInputTokens: limit };
  const document = nativeDocumentSchema.parse({ ...session.document, bars: 96,
    sections: Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, name: `Section ${i + 1}`, startBar: i * 8, endBar: (i + 1) * 8 })),
    parts: Array.from({ length: 12 }, (_, i) => ({ ...session.document.parts[0]!, id: `p${i}`, name: `Instrument ${i + 1}`,
      notes: Array.from({ length: 384 }, (_, n) => ({ id: `n${n}`, startTick: n * 960, durationTicks: 480, pitch: 48 + i, velocity: 0.6 })),
      automation: ["gain", "pan", "device.filter.cutoffFrequencyHz", "device.filter.resonance"].map((target, j) => ({ id: `curve${j}`, target, points: [{ tick: 0, value: 0.2, interpolation: "linear" }, { tick: 368639, value: 0.8 }] }))
    })) });
  const reviewer = fakeModel().respond(good());
  const exactBrief = "A 96-bar ensemble with a developing middle and altered return. Keep every section." + (limit === 110000 ? " Preserve the theme.".repeat(1600) : "");
  const previousReviews = [{ documentHash: canonicalHash(document), verdict: "The return needs development.", findings: [{ priority: "medium" as const, sectionId: "s11", partId: "p0", observation: "The return repeats the opening.", suggestedChange: "Change its rhythm." }], noChangeReason: null, modelUsed: true }];
  const review = await focusedNativeReview({ job, direction: exactBrief, document, plan, previousReviews, attempt: 1, scriptedReviewer: reviewer });
  expect(review.modelUsed).toBe(true);
  const request = reviewer.calls[0]!;
  expect(boundOpenAiRequest([request.messages], 1600, limit, { response_format: nativeReviewResponseFormat }).inputTokenBound).toBeLessThanOrEqual(limit);
  const body = JSON.parse(request.messages[1]!.text) as { originalBrief: string; previousReviews: { findings: unknown }[]; confirmedScore: { documentHash: string; sections: { id: string; parts: unknown[] }[]; evidenceLayout: { mode: string } } };
  expect(body.originalBrief).toBe(exactBrief);
  expect(body.previousReviews[0]!.findings).toEqual(previousReviews[0]!.findings);
  expect(body.confirmedScore.documentHash).toBe(canonicalHash(document));
  expect(body.confirmedScore.sections.map((s: { id: string }) => s.id)).toEqual(document.sections.map(s => s.id));
  expect(body.confirmedScore.sections.every((s: { parts: unknown[] }) => s.parts.length === 12)).toBe(true);
  expect(body.confirmedScore.evidenceLayout).toBeDefined();
  if (limit === 110000) expect(body.confirmedScore.evidenceLayout.mode).toBe("bounded-tuples");
});

it("tells a revision's reviewer which parts are identical to the version it revises", async () => {
  const { job, session } = await prepared();
  const before = session.document;
  const document = nativeDocumentSchema.parse({ ...before, parts: [...before.parts.map((part) => part.id === "lead" ? { ...part, gain: 0.4 } : part),
    { ...before.parts[0]!, id: "kept", name: "Kept drums", notes: [] }] });
  const previousVersion = nativeDocumentSchema.parse({ ...before, parts: [...before.parts, { ...before.parts[0]!, id: "kept", name: "Kept drums", notes: [] }] });
  const reviewer = fakeModel().respond(good());
  await focusedNativeReview({ job, direction: "Keep the drums unchanged. Make the lead quieter.", document, previousVersion, plan, attempt: 1, scriptedReviewer: reviewer });
  const [system, human] = reviewer.calls[0]!.messages;
  const body = JSON.parse(human!.text) as { previousVersion: { unchangedParts: string[]; changedParts: { partId: string; fields: string[] }[] } };
  expect(body.previousVersion.unchangedParts).toEqual(["kept"]);
  expect(body.previousVersion.changedParts).toEqual([{ partId: "lead", fields: ["gain"] }]);
  expect(system!.text).toContain("not to repetition across sections");
  // A new piece has no previous version to compare against.
  const fresh = fakeModel().respond(good());
  await focusedNativeReview({ job, direction, document, plan, attempt: 2, scriptedReviewer: fresh });
  expect(JSON.parse(fresh.calls[0]!.messages[1]!.text)).not.toHaveProperty("previousVersion");
});

it("rejects irreducible critic input before reserving or dispatching, without shortening the brief", async () => {
  const { job, session } = await prepared();
  const before = (await getPool().query("SELECT id FROM effect WHERE job_id=$1", [job.id])).rows;
  const reviewer = fakeModel().respond(good());
  await expect(focusedNativeReview({ job, direction: "x".repeat(128000), document: session.document, plan, attempt: 1, scriptedReviewer: reviewer })).rejects.toThrow("OPENAI_INPUT_LIMIT_EXCEEDED");
  expect(reviewer.calls).toHaveLength(0);
  expect((await getPool().query("SELECT id FROM effect WHERE job_id=$1", [job.id])).rows).toEqual(before);
});

it("replays a settled same-score critic receipt after evidence formatting changes, without a new paid call", async () => {
  const { job, session } = await prepared();
  const reviewer = fakeModel().respond(good());
  const input = { job, direction, document: session.document, plan, attempt: 0, scriptedReviewer: reviewer };
  const first = await focusedNativeReview(input);
  // Simulate a settled pre-upgrade request envelope. Its semantic identity
  // still binds the same job, score, requirements, model and review attempt.
  await getPool().query("UPDATE effect SET input_hash=$2 WHERE job_id=$1 AND prompt_version='native-symbolic-review-v2'", [job.id, canonicalHash({ earlierEnvelope: true })]);
  const before = (await getPool().query("SELECT * FROM effect WHERE job_id=$1", [job.id])).rows;
  expect(await focusedNativeReview(input)).toEqual(first);
  expect(reviewer.callCount).toBe(1);
  expect((await getPool().query("SELECT * FROM effect WHERE job_id=$1", [job.id])).rows).toEqual(before);
  // A lost earlier attempt is never re-sent; it becomes one counted review attempt.
  await getPool().query("UPDATE effect SET state='uncertain',cost_status='unknown' WHERE job_id=$1 AND prompt_version='native-symbolic-review-v2'", [job.id]);
  await expect(focusedNativeReview(input)).rejects.toMatchObject({ code: "REVIEW_RESPONSE_LOST" });
  expect(reviewer.callCount).toBe(1);
  await getPool().query("UPDATE effect SET state='succeeded',cost_status='observed',output=jsonb_set(output,'{review,contextHash}',to_jsonb($2::text)) WHERE job_id=$1 AND prompt_version='native-symbolic-review-v2'", [job.id, 'f'.repeat(64)]);
  await expect(focusedNativeReview(input)).rejects.toThrow(/INPUT_MISMATCH/);
  expect(reviewer.callCount).toBe(1);
});

it("sends actual shared ambience settings to the focused critic, not only send IDs", async () => {
  const { job, session } = await prepared();
  const bus = { id: "room", name: "Small shared room", roomSize: 0.24, preDelayMs: 26, damp: 0.68 };
  await session.apply("ambience", [{ kind: "setReverbBus", bus }, { kind: "setSend", partId: "lead", busId: "room", gain: 0.09 },
    { kind: "setStructure", bars: 4, tempoBpm: 92, sections: [{ id: "first", name: "First", startBar: 0, endBar: 1, intent: "Start" }, { id: "middle", name: "Middle", startBar: 1, endBar: 2, intent: "Open" }, { id: "end", name: "End", startBar: 2, endBar: 4, intent: "Settle" }] },
    { kind: "addAutomation", partId: "lead", automation: { id: "crossing-tone", target: "gain", points: [{ tick: 0, value: 0.1, interpolation: "linear" }, { tick: 11520, value: 0.7 }] } }
  ]);
  const reviewer = fakeModel().respond(good());
  await focusedNativeReview({ job, direction, document: session.document, plan, attempt: 0, scriptedReviewer: reviewer });
  const payload = JSON.parse(reviewer.calls[0]!.messages.find((message) => message.type === "human")!.text);
  expect(payload.confirmedScore.sharedProcessing).toEqual({ reverbBus: bus, delayBus: null, groups: [], master: null });
  expect(payload.confirmedScore.soundEvidence[0].sends).toEqual([{ busId: "room", gain: 0.09 }]);
  expect(payload.confirmedScore.sections[1].parts[0].automation[0].first).toBeCloseTo(0.3);
  expect(payload.confirmedScore.sections[1].parts[0].automation[0].last).toBeCloseTo(0.5, 3);
  expect(reviewer.calls[0]!.messages.find((message) => message.type === "system")!.text).toContain('"maxLength":300');
  expect(reviewer.calls[0]!.messages.find((message) => message.type === "system")!.text).toContain("absence of listening is a standing limitation, not a defect");
});

it("compacts final system/schema/reasoning input through the real producer before accounting dispatch", async () => {
  const job = await create();
  const model = fakeModel().respondWithTools([{ name: "record_native_plan", args: plan }]);
  for (let i = 0; i < 5; i++) model.respond(new AIMessage({ content: "", response_metadata: { output: [{ type: "reasoning", encrypted_content: `opaque-${i}:` + "x".repeat(24000) }] }, tool_calls: [{ id: `read-${i}`, name: "discover_native_capabilities", args: { query: "heisenberg parameter ranges" } }] }));
  model.respondWithTools([{ name: "compose_native_form", args: form }]).respond(new AIMessage("Finished"));
  await processJob(job, { scriptedModel: model, library: createNativeLibrary(null) });
  const state = await jobSnapshot(owner, job.id);
  expect(state.state, state.error_message ?? "").toBe("succeeded");
  const finalRead = model.calls[6]!.messages;
  expect(JSON.stringify(finalRead)).toContain("opaque-4:");
  expect(JSON.stringify(finalRead)).not.toContain("opaque-0:");
  expect(finalRead.some((message) => message.type === "system")).toBe(true);
  expect(() => boundOpenAiRequest([finalRead], 900, 128000)).not.toThrow();
  const effects = (await getPool().query("SELECT state FROM effect WHERE job_id=$1 AND step='producer-model-call'", [job.id])).rows;
  expect(effects).toHaveLength(model.callCount);
  expect(effects.every((effect) => effect.state === "succeeded")).toBe(true);
}, 30_000);

it("keeps initial creative bookkeeping out of refining in either parallel tool order", async () => {
  for (const creativeFirst of [true, false]) {
    const job = await create();
    await saveNativePlan(job, plan);
    const save = () => saveNativeCreativeState(job, nativeCreativeStateSchema.parse({ identity: "Amber idea", palette: [], decisions: ["Choose a compact ensemble"] }));
    const hash = canonicalHash(seedNativeDocument(direction));
    if (creativeFirst) { await save(); await advanceNativePlan(job, "building", hash); }
    else { await advanceNativePlan(job, "building", hash); await save(); }
    expect((await loadNativePlan(job.id))?.stage).toBe("building");
  }
});

it("retains actual current musical observations when production compaction evicts inspection replay", async () => {
  const job = await create();
  const model = fakeModel().respondWithTools([{ name: "compose_native_form", args: form }])
    .respond(new AIMessage({ content: "", response_metadata: { output: [{ type: "reasoning", encrypted_content: "inspection-opaque:" + "x".repeat(100000) }] }, tool_calls: [
      { id: "part-facts", name: "inspect_native_part", args: { partId: "lead" } },
      { id: "section-facts", name: "inspect_native_section", args: { sectionId: "whole" } }
    ] }))
    .respondWithTools([{ name: "apply_native_batch", args: { stepKey: "refine", operations: [{ kind: "setMix", partId: "lead", gain: 0.55 }] } }])
    .respond(new AIMessage("Finished"));
  await processJob(job, { scriptedModel: model, library: createNativeLibrary(null) });
  const state = await jobSnapshot(owner, job.id);
  expect(state.state, state.error_message ?? "").toBe("succeeded");
  const checklist = checklistIn(model.calls[2]!.messages);
  const context = JSON.parse(checklist.text.slice(checklist.text.indexOf("{"))) as { currentObservations: { tool: string; content: string }[] };
  const partRead = context.currentObservations.find((entry) => entry.tool === "inspect_native_part")!;
  expect(JSON.parse(partRead.content)).toMatchObject({ part: { id: "lead", notes: [{ pitch: 64 }] }, totalMaterializedNotes: 1 });
  expect(JSON.stringify(model.calls[2]!.messages)).not.toContain("inspection-opaque");
  const afterEdit = checklistIn(model.calls[3]!.messages);
  expect(afterEdit.text).toContain('"currentObservations":[]');
  expect((await nativeSnapshot(owner, job.projectId)).current!.document.parts[0]!.gain).toBe(0.55);
}, 30_000);

it.each([96000, 128000])("survives a mixed oversized error exchange before initial music at a %i input ceiling", async (inputCeiling) => {
  config.MAX_OPENAI_INPUT_TOKENS = inputCeiling;
  const job = await create();
  const model = fakeModel().respondWithTools([{ name: "record_native_plan", args: plan }])
    .respond(new AIMessage({ content: "", response_metadata: { output: [{ type: "reasoning", encrypted_content: "x".repeat(60000) }] }, tool_calls: [
      { id: "bad", name: "inspect_native_section", args: { sectionId: "missing" } }, { id: "sound", name: "inspect_editable_sound", args: { partId: "starting-voice" } },
      { id: "skill", name: "read_file", args: { file_path: "/skills/native-arrangement/SKILL.md", limit: 1000 } }
    ] }))
    .respondWithTools([{ name: "select_native_tools", args: { focus: "batch" } }])
    .respondWithTools([{ name: "apply_native_batch", args: { stepKey: "build", operations: nativeFormOperations(nativeFormSchema.parse(form), []) } }])
    .respond(new AIMessage("Finished"));
  await processJob(job, { scriptedModel: model, library: createNativeLibrary(null) });
  const state = await jobSnapshot(owner, job.id);
  expect(state.state, state.error_message ?? "").toBe("succeeded");
  const messages = JSON.stringify(model.calls[3]?.messages);
  expect(messages).toContain("Prior completed tool failures");
  expect(messages).not.toContain("x".repeat(1000));
  expect(messages).toContain("For new music, use compose_native_scene");
  const checklist = checklistIn(model.calls[3]!.messages);
  const guidance = JSON.parse(checklist.text.slice(checklist.text.indexOf("{"))) as { recalledGuidance: number; omittedGuidance: number; omittedStarterGuidance?: boolean };
  // Recalled skill excerpts are optional under input pressure; essential
  // instructions and explicit omission accounting must remain at either cap.
  const recalled = model.calls[3]!.messages.find(message => message.text.startsWith("Previously read local guidance"));
  if (recalled?.text.includes("Prefer `compose_native_scene`")) expect(guidance.recalledGuidance).toBeGreaterThan(0);
  else expect(guidance.omittedGuidance).toBeGreaterThan(0);
  // Starter summaries are now optional too; omission must be explicit, and the
  // exact user direction plus the mandatory system instructions must survive.
  expect(messages.includes("Skill summaries") || guidance.omittedStarterGuidance === true).toBe(true);
  expect(messages).toContain(direction);
  const rows = (await getPool().query("SELECT output->'inputReservationBytes' AS bounds FROM effect WHERE job_id=$1 AND step='producer-model-call'", [job.id])).rows;
  expect(rows.every((row) => row.bounds.envelope < 80000)).toBe(true);
}, 30_000);

it("fits the full batch menu, a thin piece's scorecard and an oversized exchange under the production input ceiling", async () => {
  config.MAX_OPENAI_INPUT_TOKENS = 96000;
  const project = await createProject(owner, "Scorecard ceiling test");
  const text = "An 8-bar groove";
  const checked = await interpretNativeDirection(owner, project.id, randomUUID(), { direction: text, expectedHeadId: null }, scriptedBrief({ totalBars: { value: 8, quote: "An 8-bar groove" } }));
  const made = await createNativeJob({ ownerId: owner, projectId: project.id, kind: "native-generation", idempotencyKey: randomUUID(), request: { direction: text, profile: "extended", model: "gpt-6-luna", interpretationId: checked.interpretationId }, expectedHeadId: null });
  await dispatchOutbox();
  const job = (await claimJobById(made.id, "finishing-test"))!;
  await saveNativePlan(job, plan);
  // Two looping parts on one patch: every gap of the detailed target at once.
  const scene = { stepKey: "sketch", replaceSeed: true, title: "Thin sketch", structure: { bars: 8, sections: [{ id: "a", name: "A", startBar: 0, endBar: 4 }, { id: "b", name: "B", startBar: 4, endBar: 8 }] },
    parts: [{ id: "keys", name: "Keys", role: "harmony", recipe: "lofi-keys", gain: 0.6, pan: 0 }, { id: "lead", name: "Lead", role: "lead", recipe: "lofi-keys", gain: 0.6, pan: 0 }],
    patterns: [{ id: "k", partId: "keys", name: "K", lengthTicks: 3840, events: [[0, 960, 62, 0.7], [1920, 960, 65, 0.7]] }, { id: "l", partId: "lead", name: "L", lengthTicks: 3840, events: [[0, 960, 74, 0.8], [1920, 960, 77, 0.8]] }],
    placements: [{ partId: "keys", placement: { id: "k-all", motifId: "k", startTick: 0, repeats: 8, transpose: 0 } }, { partId: "lead", placement: { id: "l-all", motifId: "l", startTick: 0, repeats: 8, transpose: 0 } }] };
  const producer = fakeModel().respondWithTools([{ name: "compose_native_scene", args: scene }])
    .respondWithTools([{ name: "select_native_tools", args: { focus: "batch" } }])
    .respond(new AIMessage({ content: "", response_metadata: { output: [{ type: "reasoning", encrypted_content: "x".repeat(60000) }] }, tool_calls: [
      { id: "bad", name: "inspect_native_section", args: { sectionId: "missing" } }, { id: "part", name: "inspect_native_part", args: { partId: "keys" } },
      { id: "skill", name: "read_file", args: { file_path: "/skills/native-arrangement/SKILL.md", limit: 1000 } }] }))
    .respondWithTools([{ name: "apply_native_batch", args: { stepKey: "mix", operations: [{ kind: "setMix", partId: "lead", gain: 0.55 }] } }])
    .respondWithTools([{ name: "finish_native_arrangement", args: {} }])
    .respondWithTools([{ name: "finish_native_arrangement", args: {} }])
    .respond(new AIMessage("Finished"));
  await processJob(job, { scriptedModel: producer, scriptedReviewer: fakeModel().respond(good()), library: createNativeLibrary(null), richness: "detailed" });
  const snapshot = await jobSnapshot(owner, job.id);
  expect(snapshot.state, snapshot.error_message ?? "").toBe("succeeded");
  type Sheet = { arrangement?: { peakParts: number }; musicality?: unknown; omittedAdvice?: string[]; omittedStarterGuidance?: boolean };
  const sheetOf = (call: { messages: Array<{ text: string }> }) => { const found = checklistIn(call.messages).text; return JSON.parse(found.slice(found.indexOf("{"))) as Sheet; };
  // The scorecard reports what repeats while leaving instrumentation to the brief.
  const scorecard = sheetOf(producer.calls[1]!).arrangement!;
  expect(scorecard).toEqual({ peakParts: 2, sectionBoundaries: 1, unchangedBoundaries: 1, finalBarRepeatsLoop: true, markedBoundaries: 0, controlCurves: 0, sharedSends: 0 });
  expect(JSON.stringify(scorecard).length).toBeLessThan(420);
  // The turn after the oversized exchange has the batch menu open. Advice is the last
  // thing dropped to fit, and what was dropped is named; the request is never refused for it.
  const pressed = producer.calls[3]!;
  expect(JSON.stringify(pressed.messages)).not.toContain("x".repeat(1000));
  const tight = sheetOf(pressed);
  for (const advice of ["arrangement", "musicality"] as const) expect(Boolean(tight[advice]) || (tight.omittedAdvice ?? []).includes(advice)).toBe(true);
  expect((tight.omittedAdvice ?? []).length > 0 || tight.omittedStarterGuidance === true).toBe(true);
  // Every dispatched request was reserved inside the ceiling (the last reply ends the run without one).
  const rows = (await getPool().query<{ bounds: { envelope: number; messages: number; framing: number } | null }>("SELECT output->'inputReservationBytes' AS bounds FROM effect WHERE job_id=$1 AND step='producer-model-call'", [job.id])).rows.flatMap((row) => row.bounds ? [row.bounds] : []);
  expect(rows.length).toBeGreaterThanOrEqual(5);
  expect(rows.every((bounds) => bounds.envelope + bounds.messages + bounds.framing <= 96000)).toBe(true);
}, 30_000);

it("builds a starter and a new hook in one step, replays it and finishes after a rejected second starter", async () => {
  const job = await create("standard", "gpt-6-luna");
  await saveNativePlan(job, plan);
  const scene = {stepKey:"foundation", title:"Quiet study", structure:{bars:4,sections:[{id:"whole",name:"Whole",startBar:0,endBar:4}]},
    starter:{id:"chamber-waltz-v1",arc:["pocket"],chords:["Cm","Ab"],landing:"Cm",lead:true},
    patterns:[{id:"question",name:"Question",partId:"lead",lengthTicks:2880,events:[[480,1200,75,.64],[2160,480,72,.57]]}],
    placements:[{partId:"lead",placement:{id:"q",motifId:"question",startTick:0,repeats:2,transpose:0}}],
    inspect:{sectionIds:["whole"]}};
  const model = fakeModel().respondWithTools([{name:"compose_native_scene",args:scene}])
    .respondWithTools([{name:"compose_native_scene",args:scene}])
    .respondWithTools([{name:"compose_native_scene",args:{...scene,stepKey:"restart"}}])
    .respondWithTools([{name:"finish_native_arrangement",args:{}}])
    .respond(new AIMessage("Finished"));
  await processJob(job,{scriptedModel:model,scriptedReviewer:fakeModel().respond(good()),library:createNativeLibrary(null)});
  const snapshot = await jobSnapshot(owner,job.id);
  expect(snapshot.state,snapshot.error_message ?? "").toBe("succeeded");
  expect(JSON.stringify(model.calls[2]?.messages)).toContain("replayed");
  expect(JSON.stringify(model.calls[3]?.messages)).toContain("first generation step");
  expect((await nativeDraftView(owner,job.projectId,job.id)).stepCount).toBe(1);
  const result = await nativeSnapshot(owner,job.projectId);
  expect(result.versions).toHaveLength(1);
  expect(result.current?.document.motifs.map(m => m.id)).toEqual(["question"]);
  expect(result.current?.document.meter.numerator).toBe(3);
  const head = result.current!;
  const revision = await createNativeJob({ ownerId:owner, projectId:job.projectId, kind:"native-revision", idempotencyKey:randomUUID(), expectedHeadId:head.id,
    request:{direction:"Let the final lead note settle on G. Keep the bass.",model:"gpt-6-luna",baseNativeRevisionId:head.id,expectedNativeHeadId:head.id,protectedPartIds:["bass"]} });
  await dispatchOutbox();
  const revise = fakeModel()
    .respondWithTools([{name:"record_native_plan",args:plan}])
    .respondWithTools([{name:"select_native_tools",args:{focus:"scene"}}])
    .respondWithTools([{name:"compose_native_scene",args:scene}])
    .respondWithTools([{name:"select_native_tools",args:{focus:"sound"}}])
    .respondWithTools([{name:"edit_native_passage",args:{stepKey:"landing",sectionId:"whole",edit:{kind:"land",voices:[{partId:"lead",pitches:[67]}]}}}])
    .respondWithTools([{name:"finish_native_arrangement",args:{}}])
    .respond(new AIMessage("Finished"));
  await processJob((await claimJobById(revision.id,"starter-revision"))!,{scriptedModel:revise,scriptedReviewer:fakeModel().respond(good()),library:createNativeLibrary(null)});
  expect(await jobSnapshot(owner,revision.id)).toMatchObject({state:"succeeded"});
  const revised = await nativeSnapshot(owner,job.projectId);
  expect(revised.versions).toHaveLength(2);
  expect(revised.versions.find(v => v.id === head.id)?.documentHash).toBe(head.documentHash);
  expect(revised.current?.document.parts.find(p => p.id === "bass")).toEqual(head.document.parts.find(p => p.id === "bass"));
  expect(revised.current?.document.parts.find(p => p.id === "lead")?.notes.at(-1)?.pitch).toBe(67);
  expect(JSON.stringify(revise.calls[3]?.messages)).toContain("first generation step");
}, 30_000);

it("constructs, develops, shapes and inspects through compound tools with replay-safe receipts", async () => {
  const job = await create();
  const scene = { stepKey: "scene", replaceSeed: true, title: "Tick scene", structure: { bars: 4, sections: [{ id: "whole", name: "Whole", startBar: 0, endBar: 4 }] },
    parts: [{ id: "lead", name: "Lead", role: "melody", device: { type: "heisenberg", parameters: {} }, gain: 0.6, pan: 0,
      automation: [{ id: "gain-curve", target: "gain", points: [{ tick: 0, value: 0.5 }, { tick: 15360, value: 0.5 }] }] }],
    patterns: [{ id: "theme", partId: "lead", name: "Theme", lengthTicks: 3840, events: [[691, 1201, 64, 0.7]] }],
    placements: [{ partId: "lead", placement: { id: "first", motifId: "theme", startTick: 0, repeats: 2, transpose: 0 } }, { partId: "lead", placement: { id: "last", motifId: "theme", startTick: 7680, repeats: 2, transpose: 0 } }],
    inspect: { sectionIds: ["not-there"] } };
  const producer = fakeModel().respondWithTools([{ name: "compose_native_scene", args: scene }])
    .respondWithTools([{ name: "compose_native_scene", args: { ...scene, inspect: { sectionIds: ["whole"], soundPartIds: ["lead"] } } }])
    .respondWithTools([{ name: "inspect_editable_sound", args: { partId: "lead" } }, { name: "apply_native_batch", args: { stepKey: "wrong", operations: [{ kind: "setMix", partId: "missing", gain: 0.5 }] } }])
    .respondWithTools([{ name: "develop_native_theme", args: { stepKey: "develop", operations: [{ kind: "varyMotifInstance", partId: "lead", placementId: "last", newMotifId: "answer", name: "Answer", pitchShiftSemitones: 7 }], inspect: { sectionIds: ["whole"] } } }])
    .respondWithTools([{ name: "shape_native_sections", args: { stepKey: "shape", operations: [{ kind: "editSectionAutomation", partId: "lead", sectionId: "whole", automationId: "gain-curve", points: [{ tick: 0, value: 0.5, interpolation: "linear" }, { tick: 15000, value: 0.7 }, { tick: 15360, value: 0.5 }] }], inspect: { sectionIds: ["whole"] } } }])
    .respond(new AIMessage("Finished"));
  await processJob(job, { scriptedModel: producer, library: createNativeLibrary(null) });
  const snapshot = await jobSnapshot(owner, job.id);
  expect(snapshot.state, snapshot.error_message ?? "").toBe("succeeded");
  expect(JSON.stringify(producer.calls[1]?.messages)).toContain('committed');
  expect(JSON.stringify(producer.calls[1]?.messages)).toContain('inspectionError');
  expect(JSON.stringify(producer.calls[2]?.messages)).toContain('replayed');
  expect(JSON.stringify(producer.calls[3]?.messages)).toContain('Unknown part missing');
  expect(JSON.stringify(producer.calls[3]?.messages)).toContain('automationValueRange');
  const current = (await nativeSnapshot(owner, job.projectId)).current!.document;
  expect(current.motifs.find((m) => m.id === "answer")?.notes[0]?.pitch).toBe(71);
  expect(current.motifs.find((m) => m.id === "theme")?.notes[0]?.startTick).toBe(691);
  expect((await nativeDraftView(owner, job.projectId, job.id)).stepCount).toBe(3);
}, 30_000);

it("compiles recipes, chord symbols, in-key moves and feel into explicit stored music, and returns misuse as a correctable reply", async () => {
  const job = await create();
  const scene = { stepKey: "groove", replaceSeed: true, title: "Helper groove", structure: { bars: 4, sections: [{ id: "intro", name: "Intro", startBar: 0, endBar: 2 }, { id: "main", name: "Main", startBar: 2, endBar: 4 }] },
    parts: [{ id: "keys", name: "Keys", role: "harmony", recipe: "lofi-keys", gain: 0.6, pan: 0 }, { id: "bass", name: "Bass", role: "bass", recipe: "dusty-bass", gain: 0.7, pan: 0 },
      { id: "lead", name: "Lead", role: "melody", device: { type: "heisenberg", parameters: {} }, gain: 0.6, pan: 0 }],
    patterns: [{ id: "hook", partId: "lead", name: "Hook", lengthTicks: 3840, events: [[0, 960, 69, 0.7], [1440, 480, 72, 0.6], [1920, 960, 65, 0.7]] }],
    placements: [{ partId: "lead", placement: { id: "first", motifId: "hook", startTick: 0, repeats: 1, transpose: 0 } }, { partId: "lead", placement: { id: "second", motifId: "hook", startTick: 7680, repeats: 1, transpose: 0 } }],
    harmony: [{ sectionIds: ["intro", "main"], key: "D minor", chords: [{ symbol: "Dm9", bars: 1 }, { symbol: "Bbmaj7", bars: 1 }], comp: { partId: "keys", pattern: "broken", extensions: "ninths" }, bass: { partId: "bass", pattern: "syncopated" }, feel: { swing: 0.58, humanizeTicks: 6 } }] };
  const producer = fakeModel().respondWithTools([{ name: "compose_native_scene", args: scene }])
    // A retried scene with the same step key compiles against its predecessor and replays.
    .respondWithTools([{ name: "compose_native_scene", args: scene }])
    // The keys already play in the intro: a correctable reply, nothing committed.
    .respondWithTools([{ name: "apply_native_batch", args: { stepKey: "again", operations: [{ kind: "chordProgression", sectionIds: ["intro"], chords: [{ symbol: "Am", bars: 2 }], comp: { partId: "keys" } }] } }])
    .respondWithTools([{ name: "develop_native_theme", args: { stepKey: "lift", operations: [{ kind: "varyMotifInstance", partId: "lead", placementId: "second", newMotifId: "hook-up", name: "Hook up", key: "D minor", diatonicSteps: 2 }] } }])
    .respondWithTools([{ name: "configure_native_sound", args: { stepKey: "lead-sound", operations: [{ kind: "applyRecipe", partId: "lead", recipeId: "soft-lead" }] } }])
    .respond(new AIMessage("Finished"));
  await processJob(job, { scriptedModel: producer, library: createNativeLibrary(null) });
  const snapshot = await jobSnapshot(owner, job.id);
  expect(snapshot.state, snapshot.error_message ?? "").toBe("succeeded");
  expect(JSON.stringify(producer.calls[2]?.messages)).toMatch(/replayed\\?":\s*true/);
  expect(JSON.stringify(producer.calls[3]?.messages)).toContain("SYMBOLIC_EDIT_INVALID");
  expect(JSON.stringify(producer.calls[3]?.messages)).toContain("already plays in Intro");
  // Once music exists the checklist carries deterministic score facts.
  expect(checklistIn(producer.calls[1]!.messages).text).toContain('"musicality"');
  const current = (await nativeSnapshot(owner, job.projectId)).current!.document;
  const recipe = (id: string) => nativePresetRecipes.find((item) => item.id === id)!;
  const part = (id: string) => current.parts.find((item) => item.id === id)!;
  expect(part("keys").device.type).toBe(recipe("lofi-keys").device.type);
  expect(part("keys").effects.map((effect) => effect.id)).toEqual(recipe("lofi-keys").effects.map((_, i) => `lofi-keys-${i + 1}`));
  expect(part("lead").effects.map((effect) => effect.id)).toEqual(recipe("soft-lead").effects.map((_, i) => `soft-lead-${i + 1}`));
  // Stored as explicit notes: in D minor, swung off the straight eighth grid.
  const dMinor = [2, 4, 5, 7, 9, 10, 0];
  const keys = materializedNotes(current, "keys"), bass = materializedNotes(current, "bass");
  expect(keys.length).toBeGreaterThan(12);
  expect(bass.length).toBeGreaterThan(4);
  expect([...keys, ...bass].every((note) => dMinor.includes(note.pitch % 12))).toBe(true);
  expect(keys.some((note) => note.startTick % 480 !== 0)).toBe(true);
  expect(current.motifs.find((motif) => motif.id === "hook-up")!.notes.map((note) => note.pitch)).toEqual([72, 76, 69]);
  expect((await nativeDraftView(owner, job.projectId, job.id)).stepCount).toBe(3);
}, 30_000);

it("reports recovered written chords on the first scene and replays the same step without duplicating notes", async () => {
  const job = await create();
  const scene = { stepKey: "piano", replaceSeed: true, title: "Answer",
    structure: { bars: 4, sections: [{ id: "a", name: "A", startBar: 0, endBar: 2 }, { id: "b", name: "B", startBar: 2, endBar: 4 }] },
    parts: [{ id: "keys", name: "Keys", role: "harmony", recipe: "lofi-keys" }],
    patterns: [{ id: "chord", name: "F", partId: "keys", lengthTicks: 3840,
      events: [[0, 2400, 53, .6], [0, 2400, 57, .56], [0, 2400, 60, .48], [2880, 1100, 65, .5]] }],
    placements: [{ partId: "keys", placement: { id: "repeat", motifId: "chord", startTick: 0, repeats: 4, transpose: 0 } }],
    harmony: [{ sectionIds: ["a", "b"], chords: [{ symbol: "F", bars: 1 }] }] };
  const step = { name: "compose_native_scene", args: scene };
  const producer = fakeModel().respondWithTools([step]).respondWithTools([step]).respond(new AIMessage("Finished"));
  await processJob(job, { scriptedModel: producer, library: createNativeLibrary(null) });
  const snapshot = await jobSnapshot(owner, job.id);
  expect(snapshot.state, snapshot.error_message ?? "").toBe("succeeded");
  const reply = JSON.stringify(producer.calls[1]?.messages);
  expect(reply).toContain("Unassigned harmony was not applied");
  expect(reply).toContain("Trimmed releases");
  expect(JSON.stringify(producer.calls[2]?.messages)).toMatch(/replayed\\?":\s*true/);
  const current = (await nativeSnapshot(owner, job.projectId)).current!.document;
  const keys = materializedNotes(current, "keys");
  expect(keys).toHaveLength(16);
  expect(keys.at(-1)?.durationTicks).toBe(960);
  expect((await nativeDraftView(owner, job.projectId, job.id)).stepCount).toBe(1);
}, 30_000);

it("pins a GM kit named on a scene part, writes its groove and shared reverb, and replies correctably without a library", async () => {
  // A real Gakki preset from the offline SDK, served by a fake pinned catalog.
  const source = await createOfflineDocument({ validated: true });
  let data: unknown;
  await source.modify((t) => { data = t.createPresetFor(t.create("gakki", { soundfontId: "11111111-1111-4111-8111-111111111111", gain: 0.6 })); });
  const preset = { entityType: "gakki", _presetName: "presets/brush-kit-fixture", data, meta: { name: "presets/brush-kit-fixture", displayName: "Brush Drum Kit", ownerName: "users/audiotool", tags: ["drums"] } };
  const kit = { id: "presets/brush-kit-fixture", slug: "brush-kit", displayName: "Brush Drum Kit", category: "Drums", program: 40, tags: ["drums", "acoustic", "soft"] };
  let fetched = 0;
  const library = createNativeLibrary({ samples: { list: () => Promise.resolve({ samples: [], nextPageToken: "" }), get: () => Promise.resolve(new Error("missing")) },
    presets: { gmInstruments: [], gmDrums: [kit], getDrums: () => { fetched++; return Promise.resolve(preset); }, get: () => Promise.resolve(preset), search: () => Promise.resolve([]) } } as never);
  const scene = { stepKey: "kit-groove", replaceSeed: true, title: "Kit groove", structure: { bars: 4, sections: [{ id: "a", name: "A", startBar: 0, endBar: 2 }, { id: "b", name: "B", startBar: 2, endBar: 4 }] },
    parts: [{ id: "drums", name: "Drums", role: "percussion", kit: "brush-kit", gain: 0.7, pan: 0 }, { id: "keys", name: "Keys", role: "harmony", recipe: "lofi-keys", gain: 0.6, pan: 0 }],
    harmony: [{ sectionIds: ["a", "b"], key: "D minor", chords: [{ symbol: "Dm7", bars: 1 }, { symbol: "Gm7", bars: 1 }], comp: { partId: "keys" }, ending: { symbol: "Dm7", bars: 1 } }],
    grooves: [{ partId: "drums", sectionIds: ["a", "b"], style: "boom-bap", bars: 2 }], space: "room" };
  const job = await create();
  const producer = fakeModel().respondWithTools([{ name: "compose_native_scene", args: scene }]).respond(new AIMessage("Finished"));
  await processJob(job, { scriptedModel: producer, library });
  const snapshot = await jobSnapshot(owner, job.id);
  expect(snapshot.state, snapshot.error_message ?? "").toBe("succeeded");
  expect(fetched).toBe(1);
  const current = (await nativeSnapshot(owner, job.projectId)).current!.document;
  const drums = current.parts.find((item) => item.id === "drums")!;
  expect(drums.device).toMatchObject({ type: "gakki", preset: { name: "presets/brush-kit-fixture", displayName: "Brush Drum Kit" } });
  expect(drums.device.preset!.contentHash).toMatch(/^[a-f0-9]{64}$/);
  const hits = materializedNotes(current, "drums");
  expect(hits.length).toBeGreaterThan(20);
  expect(new Set(hits.map((note) => Math.round(note.velocity * 10))).size).toBeGreaterThanOrEqual(3);
  expect(current.reverbBus).toMatchObject({ id: "shared-room" });
  expect(current.parts.find((item) => item.id === "keys")!.sends).toEqual([{ busId: "shared-room", gain: 0.16 }]);

  const retryJob = await create();
  const unknown = { ...scene, parts: [{ ...scene.parts[0], kit: undefined, instrument: "unknown-sound" }, scene.parts[1]] };
  const retry = fakeModel().respondWithTools([{ name: "compose_native_scene", args: unknown }])
    .respondWithTools([{ name: "select_native_tools", args: { focus: "library" } }])
    .respondWithTools([{ name: "search_gm_sounds", args: { query: "brush", family: "drums" } }])
    .respondWithTools([{ name: "compose_native_scene", args: scene }])
    .respond(new AIMessage("Finished"));
  const menus: string[][] = [];
  const bind = retry.bindTools.bind(retry);
  retry.bindTools = (tools) => { menus.push(tools.flatMap(entry => "name" in entry && typeof entry.name === "string" ? [entry.name] : [])); return bind(tools); };
  await processJob(retryJob, { scriptedModel: retry, library });
  expect(menus[0]).toContain("compose_native_scene");
  expect(JSON.stringify(retry.calls[0]!.messages)).toContain("picked-bass");
  expect(JSON.stringify(retry.calls[0]!.messages)).toContain("Fit chords to the hook");
  expect(JSON.stringify(retry.calls[0]!.messages)).toContain("Check existing inserts and sends");
  expect(JSON.stringify(retry.calls[0]!.messages)).toContain("Never remove the only part separately");
  expect(menus[0]).not.toContain("inspect_gm_sound");
  expect(menus[0]).not.toContain("search_gm_sounds");
  expect(JSON.stringify(retry.calls[1]!.messages)).toContain("select the library menu");
  expect(menus[2]).toEqual(expect.arrayContaining(["search_gm_sounds", "inspect_gm_sound", "compose_native_scene"]));
  expect(JSON.stringify(retry.calls[3]!.messages)).toContain("Brush Drum Kit");
  expect((await jobSnapshot(owner, retryJob.id)).state).toBe("succeeded");
  expect((await nativeDraftView(owner, retryJob.projectId, retryJob.id)).stepCount).toBe(1);

  // Without a library the same scene is a correctable reply and nothing is committed.
  const offline = await create();
  const fallback = { stepKey: "steps", replaceSeed: true, structure: scene.structure, parts: [{ id: "drums", name: "Drums", role: "percussion", recipe: "dry-step-kit", gain: 0.7, pan: 0 }],
    grooves: [{ partId: "drums", sectionIds: ["a", "b"], style: "four-on-the-floor", bars: 2 }] };
  const second = fakeModel().respondWithTools([{ name: "compose_native_scene", args: { ...scene, stepKey: "no-library" } }]).respondWithTools([{ name: "compose_native_scene", args: fallback }]).respond(new AIMessage("Finished"));
  await processJob(offline, { scriptedModel: second, library: createNativeLibrary(null) });
  expect(JSON.stringify(second.calls[1]!.messages)).toContain("REMOTE_LIBRARY_UNAVAILABLE");
  const steps = (await nativeSnapshot(owner, offline.projectId)).current!.document;
  expect(steps.parts.find((item) => item.id === "drums")!.device.type).toBe("beatbox8");
  expect(materializedNotes(steps, "drums").every((note) => note.velocity === 1 && note.startTick % 240 === 0)).toBe(true);
}, 30_000);

it("finishes an intentional two-part loop on its first review and saves the reviewed score", async () => {
  const project = await createProject(owner, "Small ensemble test");
  const text = "An 8-bar groove. Keep just bass and keys, repeating throughout.";
  const checked = await interpretNativeDirection(owner, project.id, randomUUID(), { direction: text, expectedHeadId: null }, scriptedBrief({ totalBars: { value: 8, quote: "An 8-bar groove" } }));
  const made = await createNativeJob({ ownerId: owner, projectId: project.id, kind: "native-generation", idempotencyKey: randomUUID(), request: { direction: text, profile: "standard", model: "gpt-6-luna", interpretationId: checked.interpretationId }, expectedHeadId: null });
  await dispatchOutbox();
  const job = (await claimJobById(made.id, "finishing-test"))!;
  await saveNativePlan(job, plan);
  const scene = { stepKey: "sketch", replaceSeed: true, title: "Thin sketch", structure: { bars: 8, sections: [{ id: "a", name: "A", startBar: 0, endBar: 4 }, { id: "b", name: "B", startBar: 4, endBar: 8 }] },
    parts: [{ id: "keys", name: "Keys", role: "harmony", recipe: "lofi-keys", gain: 0.6, pan: 0 }, { id: "bass", name: "Bass", role: "bass", recipe: "dusty-bass", gain: 0.7, pan: 0 }],
    patterns: [{ id: "k", partId: "keys", name: "K", lengthTicks: 3840, events: [[0, 960, 62, 0.7], [1920, 960, 65, 0.7]] }, { id: "b", partId: "bass", name: "B", lengthTicks: 3840, events: [[0, 960, 38, 0.8], [1920, 960, 45, 0.8]] }],
    placements: [{ partId: "keys", placement: { id: "k-all", motifId: "k", startTick: 0, repeats: 8, transpose: 0 } }, { partId: "bass", placement: { id: "b-all", motifId: "b", startTick: 0, repeats: 8, transpose: 0 } }] };
  const producer = fakeModel().respondWithTools([{ name: "compose_native_scene", args: scene }])
    .respondWithTools([{ name: "finish_native_arrangement", args: {} }])
    .respond(new AIMessage("Finished"));
  const reviewer = fakeModel().respond(good());
  await processJob(job, { scriptedModel: producer, scriptedReviewer: reviewer, library: createNativeLibrary(null), richness: "focused" });
  const snapshot = await jobSnapshot(owner, job.id);
  expect(snapshot.state, snapshot.error_message ?? "").toBe("succeeded");
  expect(checklistIn(producer.calls[1]!.messages).text).toContain('"finalBarRepeatsLoop":true');
  expect(reviewer.calls).toHaveLength(1);
  expect(producer.calls).toHaveLength(2);
  expect((await nativeDraftView(owner, job.projectId, job.id)).stepCount).toBe(1);
  const score = (await nativeSnapshot(owner, job.projectId)).current!.document;
  expect(score.parts.map(p => p.id)).toEqual(["keys", "bass"]);
  expect(await loadNativePlan(job.id)).toMatchObject({ stage: "reviewed", review: { documentHash: canonicalHash(score), modelUsed: true } });
}, 30_000);

it("says when a section pattern joined existing notes, and writes over them with replace", async () => {
  const job = await create("standard", "gpt-6-luna");
  await saveNativePlan(job, plan);
  const scene = { stepKey: "sketch", replaceSeed: true, structure: { bars: 4, sections: [{ id: "whole", name: "Whole", startBar: 0, endBar: 4 }] },
    parts: [{ id: "keys", name: "Keys", role: "harmony", recipe: "lofi-keys", gain: 0.6, pan: 0 }] };
  const chords = (stepKey: string, perBar: number, replace?: boolean) => ({ stepKey, operations: [{ kind: "harmonizeSection", partId: "keys", sectionId: "whole", cycleBars: 1,
    chords: Array.from({ length: perBar }, (_, index) => ({ barOffset: index / perBar, durationBars: 0.125, pitches: [53, 62, 69, 72], velocity: 0.5 })), ...(replace ? { replace } : {}) }] });
  const producer = fakeModel().respondWithTools([{ name: "compose_native_scene", args: scene }])
    .respondWithTools([{ name: "apply_native_batch", args: chords("busy", 4) }])
    .respondWithTools([{ name: "apply_native_batch", args: chords("meant-to-thin", 2) }])
    .respondWithTools([{ name: "apply_native_batch", args: chords("thin", 2, true) }])
    .respondWithTools([{ name: "finish_native_arrangement", args: {} }])
    .respond(new AIMessage("Finished"));
  await processJob(job, { scriptedModel: producer, scriptedReviewer: fakeModel().respond(good()), library: createNativeLibrary(null) });
  const snapshot = await jobSnapshot(owner, job.id);
  expect(snapshot.state, snapshot.error_message ?? "").toBe("succeeded");
  // The first pattern met an empty section: nothing to report.
  expect(JSON.stringify(producer.calls[2]!.messages.at(-1))).not.toContain("layered");
  // The second joined it, and the reply says so and names the way to write over it.
  const joined = JSON.stringify(producer.calls[3]!.messages.at(-1));
  expect(joined).toContain("keys already had 64 notes in whole");
  expect(joined).toContain("replace: true");
  // With replace the section holds only the new chords, and no notice is given.
  expect(JSON.stringify(producer.calls[4]!.messages.at(-1))).not.toContain("layered");
  const saved = (await nativeDraftView(owner, job.projectId, job.id)).document!;
  expect(materializedNotes(saved, "keys")).toHaveLength(32);
}, 30_000);

it("keeps incremental scenes and recent inspection context after music, with focused sound and full edits on demand", async () => {
  const job = await create("standard", "gpt-6-luna");
  const opening = { stepKey: "opening", replaceSeed: true, structure: { bars: 4, sections: [{ id: "whole", name: "Whole", startBar: 0, endBar: 4 }] },
    parts: [{ id: "lead", name: "Lead", role: "melody", device: { type: "heisenberg", parameters: {} }, gain: 0.6, pan: 0 }],
    patterns: [{ id: "opening", partId: "lead", name: "Opening", lengthTicks: 3840, events: [[0, 960, 64, 0.7]] }],
    placements: [{ partId: "lead", placement: { id: "first", motifId: "opening", startTick: 0, repeats: 2, transpose: 0 } }] };
  const sound = { stepKey: "sound", operations: [
    { kind: "setMix", partId: "lead", gain: 0.5 },
    { kind: "addAutomation", partId: "lead", automation: { id: "tone", target: "device.filter.cutoffFrequencyHz", points: [{ tick: 0, value: 0.2, interpolation: "linear" }, { tick: 15360, value: 0.6 }] } }
  ], inspect: { sectionIds: ["whole"], soundPartIds: ["lead"] } };
  const model = fakeModel().respondWithTools([{ name: "compose_native_scene", args: opening }])
    .respond(new AIMessage({ content: "", response_metadata: { output: [{ type: "reasoning", encrypted_content: "recent-inspection:" + "x".repeat(20000) }] }, tool_calls: [
      { id: "part", name: "inspect_native_part", args: { partId: "lead", noteLimit: 12 } },
      { id: "section", name: "inspect_native_section", args: { sectionId: "whole" } }
    ] }))
    .respondWithTools([{ name: "compose_native_scene", args: { stepKey: "answer", patterns: [{ id: "answer", partId: "lead", name: "Answer", lengthTicks: 3840, events: [[480, 1440, 67, 0.6]] }], placements: [{ partId: "lead", placement: { id: "last", motifId: "answer", startTick: 7680, repeats: 2, transpose: 0 } }] } }])
    .respondWithTools([{ name: "select_native_tools", args: { focus: "sound" } }])
    .respondWithTools([{ name: "configure_native_sound", args: sound }])
    .respondWithTools([{ name: "configure_native_sound", args: sound }])
    .respondWithTools([{ name: "select_native_tools", args: { focus: "batch" } }])
    .respondWithTools([{ name: "apply_native_batch", args: { stepKey: "mix", operations: [{ kind: "setMix", partId: "lead", pan: 0.1 }] } }])
    .respondWithTools([{ name: "select_native_tools", args: { focus: "none" } }])
    .respondWithTools([{ name: "select_native_tools", args: { focus: "scene" } }])
    .respond(new AIMessage("Finished"));
  const menus: string[] = [];
  const bind = model.bindTools.bind(model);
  model.bindTools = (tools) => { menus.push(JSON.stringify(tools.map((entry) => "name" in entry ? entry.name : entry))); return bind(tools); };
  await processJob(job, { scriptedModel: model, library: createNativeLibrary(null) });
  const state = await jobSnapshot(owner, job.id);
  expect(state.state, state.error_message ?? "").toBe("succeeded");
  const names = (index: number) => menus[index];
  expect(names(2)).toContain('"search_gm_sounds"');
  expect(names(2)).toContain('"compose_native_scene"');
  expect(names(2)).not.toContain('"apply_native_batch"');
  expect(JSON.stringify(model.calls[2]!.messages)).toContain("recent-inspection:");
  expect(names(4)).toContain('"configure_native_sound"');
  expect(names(4)).toContain('"edit_native_passage"');
  expect(names(2)).not.toContain('"edit_native_passage"');
  expect(names(4)).not.toContain('"compose_native_scene"');
  expect(names(7)).toContain('"apply_native_batch"');
  expect(names(7)).not.toContain('"configure_native_sound"');
  expect(names(9)).toContain('"compose_native_scene"');
  expect(model.calls[4]!.messages.map((message) => message.text).join("\n")).toContain('"activeToolMenu":{"focus":"sound","constructionTools":["configure_native_sound","edit_native_passage"]');
  expect(model.calls[10]!.messages.map((message) => message.text).join("\n")).toContain('"alreadyActive":true');
  const envelopes = (await getPool().query("SELECT output->'inputReservationBytes'->>'envelope' AS bytes FROM effect WHERE job_id=$1 AND step='producer-model-call' ORDER BY created_at", [job.id])).rows;
  expect(Number(envelopes[2]?.bytes)).toBeLessThan(50_000);
  expect(Number(envelopes[4]?.bytes)).toBeLessThan(50_000);
  expect(Number(envelopes[9]?.bytes)).toBeLessThan(50_000);
  const score = (await nativeSnapshot(owner, job.projectId)).current!.document;
  expect(score.parts[0]).toMatchObject({ gain: 0.5, pan: 0.1 });
  expect(score.parts[0]!.automation).toHaveLength(1);
  expect(score.motifs.map((m) => m.id)).toEqual(["opening", "answer"]);
  expect((await nativeDraftView(owner, job.projectId, job.id)).stepCount).toBe(4);
}, 30_000);

it("keeps compound edits atomic, replays the original step, and inspects the new score in one read", async () => {
  const job = await create("standard", "gpt-6-luna");
  const scene = { stepKey: "opening", replaceSeed: true, structure: { bars: 4, sections: [
    { id: "first", name: "Question", startBar: 0, endBar: 2 }, { id: "last", name: "Answer", startBar: 2, endBar: 4 }
  ] }, parts: [{ id: "lead", name: "Lead", role: "melody", device: { type: "heisenberg", parameters: {} } }],
    patterns: [{ id: "hook", partId: "lead", name: "Hook", lengthTicks: 3840, events: [[0, 480, 64, 0.7], [1440, 480, 67, 0.65]] }],
    arrange: [{ partId: "lead", fill: [{ motifId: "hook", sectionIds: ["first", "last"] }] }] };
  const edit = (target: string) => ({ stepKey: "polish", operations: [{ kind: "arrangeParts", parts: [
    { partId: "lead", eq: [{ id: "bite", hz: 2200, db: 1, width: 0.45 }], notes: [[14400, 720, 64, 0.6]],
      curves: [{ id: "lift", target, points: [[0, 0.5], [15360, 0.6]] }] }
  ] }] });
  const read = { name: "inspect_native_score", args: { partIds: ["lead"], sectionIds: ["last"] } };
  const fixed = { name: "apply_native_batch", args: edit("effect.bite.postGainDb") };
  const model = fakeModel().respondWithTools([{ name: "record_native_plan", args: plan }])
    .respondWithTools([{ name: "compose_native_scene", args: scene }])
    .respondWithTools([{ name: "select_native_tools", args: { focus: "batch" } }])
    .respondWithTools([{ name: "apply_native_batch", args: edit("effect.missing.postGainDb") }])
    .respondWithTools([read]).respondWithTools([fixed]).respondWithTools([fixed]).respondWithTools([read])
    .respondWithTools([{ name: "finish_native_arrangement", args: {} }]).respond(new AIMessage("Finished"));
  await processJob(job, { scriptedModel: model, scriptedReviewer: fakeModel().respond(good()), library: createNativeLibrary(null) });
  const snapshot = await jobSnapshot(owner, job.id);
  expect(snapshot.state, snapshot.error_message ?? "").toBe("succeeded");
  const lastReply = (index: number) => model.calls[index]!.messages.at(-1)!.text;
  expect(lastReply(4)).toContain("unsupported or dangling");
  expect(lastReply(5)).toContain('"effects":[]');
  expect(lastReply(5)).not.toContain("14400,720");
  expect(lastReply(7)).toContain('"replayed":true');
  expect(lastReply(8)).toContain("14400,720,64,0.6");
  expect(lastReply(8)).toContain('"omittedEvents":0');
  expect(lastReply(8)).toContain('"inspectedSectionIds":[]');
  const score = (await nativeSnapshot(owner, job.projectId)).current!.document;
  expect(materializedNotes(score, "lead")).toHaveLength(9);
  expect(score.parts[0]!.effects).toHaveLength(1);
  expect(score.parts[0]!.automation).toHaveLength(1);
  expect((await nativeDraftView(owner, job.projectId, job.id)).stepCount).toBe(2);
}, 30_000);

it("projects confirmed draft titles without renaming explicit titles or exposing another owner's work", async () => {
  const { job, session } = await prepared();
  expect((await requireProject(owner, job.projectId)).title).toBe("Finishing recovery test");
  await getPool().query("UPDATE project SET title='Untitled listening room' WHERE id=$1", [job.projectId]);
  expect((await requireProject(owner, job.projectId)).title).toBe(session.document.title);
  expect((await listProjects(owner)).find((p) => p.id === job.projectId)?.title).toBe(session.document.title);
  expect(await listProjects(randomUUID())).toEqual([]);
  await expect(requireProject(randomUUID(), job.projectId)).rejects.toThrow("Project not found");
  await needsAttentionJob(job, "NATIVE_PARTIAL", "OPENAI_INPUT_LIMIT_EXCEEDED:131409:128000");
  await abandonNativePartialJob(owner, job.projectId, job.id);
  expect((await requireProject(owner, job.projectId)).title).toBe("Untitled listening room");
});

it("repairs invalid critic JSON once through production tools, preserves bookkeeping and reuses the review", async () => {
  const job = await create();
  const producer = fakeModel().respondWithTools([{ name: "record_native_plan", args: plan }])
    .respondWithTools([{ name: "compose_native_form", args: form }])
    .respondWithTools([{ name: "review_native_score", args: {} }])
    .respondWithTools([{ name: "record_native_creative_state", args: { ...plan.creativeState, unfinishedTasks: [], guidanceRefs: ["already-read"] } }])
    .respondWithTools([{ name: "record_native_plan", args: plan }])
    .respondWithTools([{ name: "review_native_score", args: {} }]).respond(new AIMessage("Finished"));
  const reviewer = fakeModel().respond(new AIMessage("{ broken JSON")).respond(good());
  await processJob(job, { scriptedModel: producer, scriptedReviewer: reviewer, library: createNativeLibrary(null) });
  expect((await jobSnapshot(owner, job.id)).state).toBe("succeeded");
  expect(reviewer.callCount).toBe(2);
  expect(JSON.stringify(reviewer.calls[1]?.messages)).toContain("invalid_json");
  const saved = await loadNativePlan(job.id);
  expect(saved?.review).toMatchObject({ modelUsed: true, formatRecovery: true });
  expect(saved?.reviewCount).toBe(1);
  const effects = (await getPool().query("SELECT prompt_version,output FROM effect WHERE job_id=$1 AND prompt_version LIKE 'native-symbolic-review%'", [job.id])).rows;
  expect(effects).toHaveLength(2);
  expect(effects.some((row) => row.output.review.diagnostic?.code === "invalid_json")).toBe(true);
  expect((await nativeSnapshot(owner, job.projectId)).current?.document.parts[0]?.notes[0]?.pitch).toBe(64);
}, 30_000);

it("keeps review and inspection on bookkeeping, invalidates changed goals and rejects late stale reviews", async () => {
  const { job, session } = await prepared();
  const review = await focusedNativeReview({ job, direction, document: session.document, plan, attempt: 0, scriptedReviewer: fakeModel().respond(good()) });
  await saveNativeReview(job, review);
  await advanceNativePlan(job, "reviewed", canonicalHash(session.document));
  await saveNativeCreativeState(job, nativeCreativeStateSchema.parse({ ...plan.creativeState, unfinishedTasks: [], guidanceRefs: ["done"] }));
  await saveNativePlan(job, plan);
  expect(await loadNativePlan(job.id)).toMatchObject({ stage: "reviewed", inspectedDocumentHash: review.documentHash, review, reviewCount: 1 });
  await saveNativePlan(job, { ...plan, soundGoals: ["Sharper lead"] });
  expect(await loadNativePlan(job.id)).toMatchObject({ stage: "planned", review: null, reviewCount: 1 });
  await expect(saveNativeReview(job, review)).rejects.toThrow(/stale against current requirements/);
});

it("continues an input-limit draft at its original cap and recovers an exhausted unusable historical critic", async () => {
  const { job, session } = await prepared();
  const operationHash = canonicalHash({ version: "native-producer-v2", jobId: job.id, request: job.request, model: "gpt-6-sol" });
  const aggregate = await reserveProviderEffect({ job, provider: "openai", step: "native-producer-result", idempotencyKey: `native-producer:${operationHash}`, inputHash: operationHash, model: "gpt-6-sol", promptVersion: "native-producer-v2", reservationMicrousd: 0 });
  await markEffectDispatched(aggregate.id, job);
  const unusable = { documentHash: canonicalHash(session.document), verdict: "Only symbolic inspection available", findings: [], noChangeReason: "No model result", modelUsed: false };
  await getPool().query("UPDATE native_job_plan SET creative_review_count=4,creative_review_history=$2::jsonb,creative_review=NULL WHERE job_id=$1", [job.id, JSON.stringify([unusable])]);
  await needsAttentionJob(job, "NATIVE_PARTIAL", "OPENAI_INPUT_LIMIT_EXCEEDED:135036:128000");
  expect((await nativeDraftView(owner, job.projectId, job.id)).canContinue).toBe(true);
  await resumeNativePartialJob(owner, job.projectId, job.id);
  await dispatchOutbox();
  const resumed = (await claimJobById(job.id, "finishing-resumed"))!;
  const reviewer = fakeModel().respond(good());
  const producer = fakeModel().respondWithTools([{ name: "review_native_score", args: {} }]).respond(new AIMessage("Finished"));
  await processJob(resumed, { scriptedModel: producer, scriptedReviewer: reviewer, library: createNativeLibrary(null) });
  expect((await jobSnapshot(owner, job.id)).state).toBe("succeeded");
  expect(reviewer.callCount).toBe(1);
  expect(await loadNativePlan(job.id)).toMatchObject({ reviewCount: 5, review: { modelUsed: true, formatRecovery: true } });
  expect((await nativeDraftView(owner, job.projectId, job.id)).stepCount).toBe(1);
  expect((await getPool().query("SELECT state FROM effect WHERE job_id=$1 AND step='native-producer-result'", [job.id])).rows).toEqual([{ state: "succeeded" }]);
  expect((await getPool().query("SELECT request FROM job WHERE id=$1", [job.id])).rows[0].request._nativeRun).toEqual(job.request._nativeRun);
}, 30_000);

it("retains failed recovery diagnostics, never grants another recovery, and replays a settled result without a new call", async () => {
  const { job, session } = await prepared();
  const reviewer = fakeModel().respond(new AIMessage("bad")).respond(new AIMessage("also bad"));
  const input = { job, direction, document: session.document, plan, attempt: 0, scriptedReviewer: reviewer };
  const review = await focusedNativeReview(input);
  expect(review).toMatchObject({ modelUsed: false, diagnostic: { code: "invalid_json" }, formatRecovery: true, contextHash: nativeReviewContextHash(direction, plan) });
  expect(await nativeFormatRecoveryAvailable(job.id)).toBe(false);
  expect(await focusedNativeReview(input)).toEqual(review);
  expect(reviewer.callCount).toBe(2);
});

it("stops finishing passes when the required review cannot be obtained, preserving the draft", async () => {
  const { job, session } = await prepared();
  const stale = { documentHash: canonicalHash(session.document), verdict: "Earlier substantive review", findings: [], noChangeReason: "Earlier requirements were met", modelUsed: true, contextHash: "0".repeat(64) };
  await getPool().query("UPDATE native_job_plan SET creative_review_count=4,creative_review_history=$2::jsonb,creative_review=NULL WHERE job_id=$1", [job.id, JSON.stringify([stale])]);
  const producer = fakeModel().respond(new AIMessage("The review is unavailable; the draft remains."));
  const reviewer = fakeModel();
  await processJob(job, { scriptedModel: producer, scriptedReviewer: reviewer, library: createNativeLibrary(null) });
  const state = await jobSnapshot(owner, job.id);
  expect(state.state).toBe("needs_attention");
  expect(state.error_message).toContain("REVIEW_EXHAUSTED");
  expect(producer.callCount).toBe(1);
  expect(reviewer.callCount).toBe(0);
  expect((await nativeSnapshot(owner, job.projectId)).current).toBeNull();
  expect((await nativeDraftView(owner, job.projectId, job.id)).document).toEqual(session.document);
});

it.each(["standard", "extended"] as const)("reattaches a settled %s recovery after interruption without another critic call", async (profile) => {
  const { job, session } = await prepared(profile);
  const reviewLimit = profile === "extended" ? 6 : 4;
  const operationHash = canonicalHash({ version: "native-producer-v2", jobId: job.id, request: job.request, model: "gpt-6-sol" });
  const aggregate = await reserveProviderEffect({ job, provider: "openai", step: "native-producer-result", idempotencyKey: `native-producer:${operationHash}`, inputHash: operationHash, model: "gpt-6-sol", promptVersion: "native-producer-v2", reservationMicrousd: 0 });
  await markEffectDispatched(aggregate.id, job);
  const unusable = { documentHash: canonicalHash(session.document), verdict: "Unusable review", findings: [], noChangeReason: "Missing review", modelUsed: false };
  await getPool().query("UPDATE native_job_plan SET creative_review_count=$3,creative_review_history=$2::jsonb,creative_review=NULL WHERE job_id=$1", [job.id, JSON.stringify([unusable]), reviewLimit]);
  // Raising DB capacity must not allow another ordinary review or an unbacked repair.
  const candidate = { ...unusable, modelUsed: true, contextHash: nativeReviewContextHash(direction, plan) };
  await expect(saveNativeReview(job, candidate)).rejects.toThrow(/exhausted/);
  await expect(saveNativeReview(job, { ...candidate, formatRecovery: true })).rejects.toThrow(/exhausted/);
  await focusedNativeReview({ job, direction, document: session.document, plan, attempt: reviewLimit, recovery: { diagnostic: { code: "historical_unusable", paths: [], finishReason: null } }, scriptedReviewer: fakeModel().respond(good()) });
  // Simulate interruption between durable provider settlement and plan save.
  await needsAttentionJob(job, "NATIVE_PARTIAL", "Interrupted after review settlement");
  expect((await nativeDraftView(owner, job.projectId, job.id)).canContinue).toBe(true);
  await resumeNativePartialJob(owner, job.projectId, job.id);
  await dispatchOutbox();
  const resumed = (await claimJobById(job.id, "review-reattach"))!;
  const reviewer = fakeModel();
  await processJob(resumed, { scriptedModel: fakeModel().respondWithTools([{ name: "review_native_score", args: {} }]).respond(new AIMessage("Finished")), scriptedReviewer: reviewer, library: createNativeLibrary(null) });
  expect((await jobSnapshot(owner, job.id)).state).toBe("succeeded");
  expect(reviewer.callCount).toBe(0);
  expect(await loadNativePlan(job.id)).toMatchObject({ reviewCount: reviewLimit + 1, review: { modelUsed: true, formatRecovery: true } });
  expect((await getPool().query("SELECT id FROM effect WHERE job_id=$1 AND prompt_version='native-symbolic-review-repair-v1'", [job.id])).rowCount).toBe(1);
  expect(await nativeFormatRecoveryAvailable(job.id)).toBe(false);
}, 30_000);

it.each([
  ["user", "gpt-6-sol", "openai"],
  ["provider", "gpt-6-sol", "openai"],
  ["provider", "gemini-3.7-flash", "gemini"],
  ["provider", "deepseek/deepseek-v4-pro-0813", "gateway"],
] as const)("blocks continuation for exhausted %s allowance on %s without changing the saved job", async (scope, model, provider) => {
  const { job } = await prepared("standard", model);
  const aggregate = await reserveProviderEffect({ job, provider, step: "native-producer-result", idempotencyKey: `paused:${job.id}`, inputHash: job.id, model, promptVersion: "native-producer-v2", reservationMicrousd: 0 });
  await markEffectDispatched(aggregate.id, job);
  await needsAttentionJob(job, "NATIVE_PARTIAL", "Waiting for allowance");
  expect((await nativeDraftView(owner, job.projectId, job.id)).canContinue).toBe(true);
  const effectsBefore = (await getPool().query("SELECT * FROM effect WHERE job_id=$1", [job.id])).rows;
  const poolKey = provider === "openai" ? "OPENAI_POOL_BUDGET_USD" : provider === "gemini" ? "GEMINI_POOL_BUDGET_USD" : "GATEWAY_POOL_BUDGET_USD";
  if (scope === "user") await getPool().query("INSERT INTO owner_usage_limit(owner_id,limit_microusd) VALUES($1,0)", [owner]);
  else config[poolKey] = 0;
  const reason = scope === "user" ? /user allowance/ : /provider's shared allowance/;
  const draft = await nativeDraftView(owner, job.projectId, job.id);
  expect(draft).toMatchObject({ canContinue: false, canExtend: false, stepCount: 1 });
  expect(draft.continuationReason).toMatch(reason);
  await expect(resumeNativePartialJob(owner, job.projectId, job.id)).rejects.toThrow(reason);
  expect((await jobSnapshot(owner, job.id)).state).toBe("needs_attention");
  expect((await getPool().query("SELECT * FROM effect WHERE job_id=$1", [job.id])).rows).toEqual(effectsBefore);
  Object.assign(config, originalConfig);
  await getPool().query("DELETE FROM owner_usage_limit WHERE owner_id=$1", [owner]);
  expect((await nativeDraftView(owner, job.projectId, job.id)).canContinue).toBe(true);
  await resumeNativePartialJob(owner, job.projectId, job.id);
  expect((await jobSnapshot(owner, job.id)).state).toBe("queued");
  expect((await getPool().query("SELECT * FROM effect WHERE job_id=$1", [job.id])).rows).toEqual(effectsBefore);
});

it("pauses exhausted substantive reviews immediately and rejects a doomed continuation", async () => {
  const { job, session } = await prepared();
  const old = { documentHash: canonicalHash(session.document), verdict: "Needs a real musical edit", findings: [], noChangeReason: "Historical review", modelUsed: true };
  await getPool().query("UPDATE native_job_plan SET creative_review_count=4,creative_review_history=$2::jsonb,creative_review=NULL WHERE job_id=$1", [job.id, JSON.stringify([old])]);
  const reviewer = fakeModel();
  const producer = fakeModel().respondWithTools([{ name: "review_native_score", args: {} }]);
  await processJob(job, { scriptedModel: producer, scriptedReviewer: reviewer, library: createNativeLibrary(null) });
  expect(await jobSnapshot(owner, job.id)).toMatchObject({ state: "needs_attention", error_message: expect.stringContaining("REVIEW_EXHAUSTED") });
  expect(producer.callCount).toBe(1);
  expect(reviewer.callCount).toBe(0);
  expect(await nativeDraftView(owner, job.projectId, job.id)).toMatchObject({ canContinue: false, continuationReason: expect.stringContaining("final review") });
  await expect(resumeNativePartialJob(owner, job.projectId, job.id)).rejects.toThrow(/review allowance/);
});

it("bounds varied inspection loops in real model input and retains the pending musical finding", async () => {
  const job = await create();
  const producer = fakeModel().respondWithTools([{ name: "record_native_plan", args: plan }]).respondWithTools([{ name: "compose_native_form", args: form }]).respondWithTools([{ name: "review_native_score", args: {} }]);
  for (let i = 0; i < 30; i++) producer.respondWithTools([{ name: "inspect_native_part", args: { partId: "lead", noteOffset: i } }]);
  const reviewer = fakeModel().respond(new AIMessage(JSON.stringify({ verdict: "A reply would develop the phrase.", findings: [{ priority: "high", sectionId: "whole", partId: "lead", observation: "Only one opening note", suggestedChange: "Add a quieter lower reply" }], noChangeReason: null })));
  await processJob(job, { scriptedModel: producer, scriptedReviewer: reviewer, library: createNativeLibrary(null) });
  expect(await jobSnapshot(owner, job.id)).toMatchObject({ state: "needs_attention", error_message: expect.stringContaining("REPEATED_NO_PROGRESS") });
  expect(producer.callCount).toBeLessThan(30);
  expect(JSON.stringify(producer.calls.at(-1)?.messages)).toContain("Add a quieter lower reply");
  expect(JSON.stringify(producer.calls.at(-1)?.messages)).toContain("omitted");
  expect((await nativeDraftView(owner, job.projectId, job.id)).stepCount).toBe(1);
}, 30_000);

// The OpenAI SDK reports both cases as "Connection error."; the cause says which.
const connectionError = (code: string) => Object.assign(new Error("Connection error."), { name: "APIConnectionError", cause: Object.assign(new Error(`connect ${code}`), { code }) });

it("retries an interruption once from confirmed work, then pauses for an explicit Continue", async () => {
  const { job } = await prepared("standard", "gpt-6-luna");
  await processJob(job, { scriptedModel: fakeModel().respond(connectionError("ECONNREFUSED")), library: createNativeLibrary(null) });
  // Best effort first: one automatic retry from the same confirmed work.
  expect(await jobSnapshot(owner, job.id)).toMatchObject({ state: "queued", attempts: 1 });
  expect((await getPool().query("SELECT 1 FROM job_event WHERE job_id=$1 AND event_type='retrying'", [job.id])).rowCount).toBe(1);
  await processJob((await claimJobById(job.id, "interrupted-retry"))!, { scriptedModel: fakeModel().respond(connectionError("ECONNREFUSED")), library: createNativeLibrary(null) });
  const paused = await jobSnapshot(owner, job.id);
  expect(paused).toMatchObject({ state: "needs_attention", error_code: "NATIVE_PARTIAL", attempts: 2, issue_code: "PROVIDER_UNAVAILABLE" });
  expect(paused.error_message).toContain("NATIVE_INTERRUPTED");
  // Never sent, so never charged: each refused request settles at no cost.
  const calls = (await getPool().query("SELECT state,cost_status FROM effect WHERE job_id=$1 AND step='producer-model-call'", [job.id])).rows;
  expect(calls).toEqual([{ state: "failed", cost_status: "observed" }, { state: "failed", cost_status: "observed" }]);
  expect((await getPool().query("SELECT state FROM effect WHERE job_id=$1 AND step='native-producer-result'", [job.id])).rows).toEqual([{ state: "dispatched" }]);
  expect(await nativeDraftView(owner, job.projectId, job.id)).toMatchObject({ stepCount: 1, canContinue: true, stopCode: "PROVIDER_UNAVAILABLE" });
  // The person's explicit Continue resumes the same request from confirmed work.
  await resumeNativePartialJob(owner, job.projectId, job.id);
  const resumed = (await claimJobById(job.id, "unsent-resumed"))!;
  await processJob(resumed, { scriptedModel: fakeModel().respond(new AIMessage("The requested musical statement is complete.")), scriptedReviewer: fakeModel().respond(good()), library: createNativeLibrary(null) });
  const finished = await jobSnapshot(owner, job.id);
  expect(finished.state, String(finished.error_message)).toBe("succeeded");
});

it("holds a possibly-sent lost call and resumes with a fresh request instead of stopping the room", async () => {
  const { job } = await prepared("standard", "gpt-6-luna");
  await processJob(job, { scriptedModel: fakeModel().respond(connectionError("ECONNRESET")), library: createNativeLibrary(null) });
  expect(await jobSnapshot(owner, job.id)).toMatchObject({ state: "queued", attempts: 1 });
  const held = (await getPool().query("SELECT state,cost_status,reservation_microusd FROM effect WHERE job_id=$1 AND step='producer-model-call'", [job.id])).rows;
  expect(held).toMatchObject([{ state: "uncertain", cost_status: "unknown" }]);
  expect(Number(held[0].reservation_microusd)).toBeGreaterThan(0);
  const producer = fakeModel().respond(new AIMessage("The requested musical statement is complete.")).respond(new AIMessage("The requested musical statement is complete."));
  await processJob((await claimJobById(job.id, "held-retry"))!, { scriptedModel: producer, scriptedReviewer: fakeModel().respond(good()), library: createNativeLibrary(null) });
  const finished = await jobSnapshot(owner, job.id);
  expect(finished.state, String(finished.error_message)).toBe("succeeded");
  // The resumed request names the lost response rather than repeating its identity.
  expect(JSON.stringify(producer.calls[0]?.messages)).toContain("1 earlier model response was lost");
  const calls = (await getPool().query("SELECT state,cost_status FROM effect WHERE job_id=$1 AND step='producer-model-call' ORDER BY created_at", [job.id])).rows;
  expect(calls[0]).toEqual({ state: "uncertain", cost_status: "unknown" });
  expect(calls.slice(1).every((call) => call.state === "succeeded")).toBe(true);
  // The held worst case is reported separately, never as spent and never dropped.
  const result = (await getPool().query("SELECT output FROM effect WHERE job_id=$1 AND step='native-producer-result'", [job.id])).rows[0]!.output.result;
  expect(result.unknownCostUsd).toBeCloseTo(Number(held[0].reservation_microusd) / 1e6, 6);
  // A held liability does not block the next request in this room.
  const fresh = await createNativeJob({ ownerId: owner, projectId: job.projectId, kind: "native-revision", idempotencyKey: randomUUID(), request: { direction: "Another small change", baseNativeRevisionId: finished.result_native_revision_id, expectedNativeHeadId: finished.result_native_revision_id, sourceAssetIds: [] }, expectedHeadId: finished.result_native_revision_id });
  await cancelJob(owner, fresh.id);
});

it("counts a lost final review as one attempt and reviews again with a fresh request", async () => {
  const { job } = await prepared("standard", "gpt-6-luna");
  const reviewer = fakeModel().respond(connectionError("ECONNRESET")).respond(good());
  const producer = fakeModel().respond(new AIMessage("The requested musical statement is complete.")).respond(new AIMessage("The requested musical statement is complete."));
  await processJob(job, { scriptedModel: producer, scriptedReviewer: reviewer, library: createNativeLibrary(null) });
  const finished = await jobSnapshot(owner, job.id);
  expect(finished.state, String(finished.error_message)).toBe("succeeded");
  expect(reviewer.callCount).toBe(2);
  const reviews = (await getPool().query("SELECT state,cost_status FROM effect WHERE job_id=$1 AND step='producer-model-call' AND prompt_version='native-symbolic-review-v2' ORDER BY created_at", [job.id])).rows;
  expect(reviews).toEqual([{ state: "uncertain", cost_status: "unknown" }, { state: "succeeded", cost_status: "observed" }]);
});


it("directs a revision inspection loop toward its first edit without accepting unchanged music", async () => {
  const seed = await create();
  await processJob(seed);
  const head = (await nativeSnapshot(owner, seed.projectId)).current!;
  const revision = await createNativeJob({ ownerId: owner, projectId: seed.projectId, kind: "native-revision", idempotencyKey: randomUUID(), expectedHeadId: head.id, request: { direction: "dubstep", sourceAssetIds: [], baseNativeRevisionId: head.id, expectedNativeHeadId: head.id } });
  await dispatchOutbox();
  const producer = fakeModel();
  for (let i = 0; i < 30; i++) producer.respondWithTools([{ name: "inspect_native_workspace", args: {} }]);
  await processJob((await claimJobById(revision.id, "revision-loop"))!, { scriptedModel: producer, library: createNativeLibrary(null) });
  expect(await jobSnapshot(owner, revision.id)).toMatchObject({ state: "needs_attention", error_message: expect.stringContaining("REPEATED_NO_PROGRESS") });
  const sent = producer.calls.map((call) => JSON.stringify(call.messages)).join("\n");
  expect(sent).toContain("No revision edit is confirmed");
  expect(sent).toContain("latest revision request is authoritative");
  expect(sent).toContain("dubstep");
  expect(producer.callCount).toBeLessThan(30);
  expect((await nativeSnapshot(owner, seed.projectId)).current!.id).toBe(head.id);
}, 30000);
