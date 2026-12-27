import { barTicks, materializedNotes, type NativeDocument, type NativeOperation, type NativePart } from "./model.js";
import { heisenbergCutoff, type SoundPalette } from "./resources.js";
import { sendGain } from "./automation-values.js";
import { backingEdition, originalArrangementTemplates, previousArrangementTemplates, type CalibratedId, type performanceTemplates, type ArrangementTemplateId } from "./template-catalog.js";

// Keep the calibration boundary stable when current editions leave the picker.
const preCalibrationIds = new Set<ArrangementTemplateId>([
  ...originalArrangementTemplates.map(t => t.id), ...previousArrangementTemplates.map(t => t.id),
  "broken-beat-v3", "trap-v2"
]);
export function starterPalette(id: ArrangementTemplateId): SoundPalette {
  return preCalibrationIds.has(id) ? "reference" : "studio";
}

// Only the specified editions opt in. A later edition must keep this mix for
// saved selections and their step replays. Echo steps are sixteenths in 4/4.
type Mix = {
  keys: number; lead: number; kit?: number; snare?: number; room: number;
  echo?: { steps: number; feedback: number; send: number };
};
type MixedEdition = CalibratedId | (typeof performanceTemplates)[number]["id"];
const mixes: Record<MixedEdition, Mix> = {
  "soul-v1": { keys: .56, lead: .67, kit: .57, snare: .53, room: .12, echo: { steps: 3, feedback: .14, send: .14 } },
  "liquid-v1": { keys: .56, lead: .75, kit: .58, snare: .55, room: .14, echo: { steps: 3, feedback: .27, send: .22 } },
  "drill-v1": { keys: .42, lead: .68, kit: .65, snare: .61, room: .14, echo: { steps: 4, feedback: .26, send: .25 } },
  "afro-v1": { keys: .48, lead: .68, kit: .65, snare: .50, room: .08, echo: { steps: 3, feedback: .28, send: .22 } },
  "score-v1": { keys: .42, lead: .56, room: .24 },
  "broken-beat-v4": { keys: .52, lead: .49, kit: .74, snare: .81, room: .09, echo: { steps: 3, feedback: .17, send: .16 } },
  "trap-v3": { keys: .39, lead: .58, kit: .81, snare: .72, room: .21, echo: { steps: 3, feedback: .25, send: .23 } },
  "french-house-v3": { keys: .43, lead: .63, kit: .68, snare: .64, room: .06, echo: { steps: 3, feedback: .22, send: .21 } },
  "broken-beat-v3": { keys: .41, lead: .66, kit: .52, room: .10, echo: { steps: 2, feedback: .16, send: .13 } },
  "chamber-waltz-v3": { keys: .42, lead: .62, room: .17 },
  "synthwave-v3": { keys: .40, lead: .62, kit: .61, snare: .66, room: .09, echo: { steps: 3, feedback: .26, send: .23 } },
  "bossa-nova-v3": { keys: .44, lead: .60, kit: .46, room: .09 },
  "tidal-ambient-v3": { keys: .43, lead: .63, room: .23 },
  "two-step-v2": { keys: .38, lead: .63, kit: .56, room: .06, echo: { steps: 3, feedback: .23, send: .24 } },
  "dub-v2": { keys: .40, lead: .61, kit: .53, room: .11, echo: { steps: 3, feedback: .42, send: .37 } },
  "trap-v2": { keys: .25, lead: .68, kit: .68, snare: .74, room: .05, echo: { steps: 4, feedback: .21, send: .19 } }
};

export function starterMix(id: ArrangementTemplateId): Mix | undefined {
  id = backingEdition(id);
  return Object.hasOwn(mixes, id) ? mixes[id as keyof typeof mixes] : undefined;
}

// Nexus Heisenberg operator shapes 1, 4 and 5 are sine, triangle and rising saw.
// The frequency factor is a ratio. C supports the high melody an octave down,
// so the second register follows edits to the hook without another MIDI lane.
const leadVoices: Record<keyof typeof mixes, [wave: number, second: number, ratio: number, body: number, detune: number]> = {
  "soul-v1": [4, 1, 3, .17, .04],
  "liquid-v1": [5, 4, 1.007, .21, .075],
  "drill-v1": [1, 1, 2.72, .15, .028],
  "afro-v1": [4, 1, 3, .13, 0],
  "score-v1": [5, 5, 1.004, .20, .1],
  "broken-beat-v4": [1, 4, 2, .13, .035],
  "trap-v3": [1, 1, 2.015, .21, .105],
  "french-house-v3": [4, 5, 2, .23, .064],
  "broken-beat-v3": [4, 1, 3, .21, 0],
  "chamber-waltz-v3": [1, 4, 2, .19, .035],
  "synthwave-v3": [5, 5, 1.004, .28, .11],
  "bossa-nova-v3": [4, 5, 1, .13, 0],
  "tidal-ambient-v3": [1, 1, 2.003, .21, .05],
  "two-step-v2": [4, 5, 2, .23, .05],
  "dub-v2": [4, 5, 1, .20, .04],
  "trap-v2": [4, 1, 2.71, .24, .038]
};

function spread(detune: number, width: number) {
  return { unisonoCount: 3, unisonoDetuneSemitones: detune, unisonoStereoSpreadFactor: width };
}

// Operate on the starter's parsed copies only. Keep the recipes shared by
// older documents and the player's own patches unchanged.
export function voiceEnsemble(id: ArrangementTemplateId, bass: NativePart, keys: NativePart, lead: NativePart | undefined, palette: SoundPalette) {
  id = backingEdition(id);
  if (!starterMix(id)) return;
  const [wave, second, ratio, body, detune] = leadVoices[id as keyof typeof mixes];
  const dance = id === "french-house-v3" || id === "synthwave-v3";
  const tine = id === "soul-v1" || id === "broken-beat-v3" || id === "broken-beat-v4";
  if (lead) {
    Object.assign(lead.device.parameters, {
      "operatorA.waveformIndex": wave, "operatorA.gain": dance ? .52 : .56,
      "operatorB.waveformIndex": second, "operatorB.gain": dance ? .22 : .14,
      "operatorB.detuneFactor": ratio, "operatorB.modulationFactorA": dance ? .06 : .15,
      "operatorC.waveformIndex": 4, "operatorC.detuneFactor": .5, "operatorC.gain": body,
      ...(detune ? spread(detune, dance ? .66 : .34) : {})
    });
    if (id === "french-house-v3") Object.assign(lead.device.parameters, {
      "envelopeMain.attackTimeNormalized": .015, "envelopeMain.sustainFactor": .39
    });
    if (id === "trap-v3") Object.assign(lead.device.parameters, {
      "operatorB.gain": .21, "unisonoStereoSpreadFactor": .62, "filter.cutoffFrequencyHz": palette !== "reference" ? heisenbergCutoff(2350) : 2350,
      "envelopeMain.decayTimeNormalized": .22, "envelopeMain.releaseTimeNormalized": .27
    });
    lead.pan = .04;
  }
  keys.pan = -.20;
  Object.assign(keys.device.parameters, {
    "operatorA.waveformIndex": 4, "operatorB.waveformIndex": tine ? 1 : 5,
    "operatorB.detuneFactor": tine ? 2 : 1,
    "operatorB.modulationFactorA": .12,
    ...(!keys.device.parameters.unisonoCount && !keys.effects.some(f => f.type === "stompboxChorus")
      ? spread(.06, .72) : {})
  });
  if (id === "trap-v3") Object.assign(keys.device.parameters, {
    "operatorB.waveformIndex": 1, "operatorB.detuneFactor": 2, "operatorB.gain": .17,
    "envelopeMain.decayTimeNormalized": .36, "envelopeMain.sustainFactor": .44
  });
  if (id === "broken-beat-v4") bass.device.parameters["filter.cutoffFrequencyHz"] = 565;
  if (bass.device.type === "heisenberg") {
    // Keep the fundamental mono. Some upper partials carry the pulse on
    // small speakers, including under the second half of a long 808 slide.
    Object.assign(bass.device.parameters, {
      "operatorB.waveformIndex": dance ? 5 : 4, "operatorB.detuneFactor": id === "liquid-v1" ? 1.013 : 2,
      "operatorB.gain": dance ? .27 : id === "trap-v3" ? .29 : id === "trap-v2" ? .23 : .16, "operatorB.modulationFactorA": .08
    });
  }
}

// Use a shared room instead of stacking the recipe's own room and a send.
// Keep the patch's character inserts (filter, chorus, saturation, compression).
export function isCharacterEffect(fx: { type: string }) {
  return fx.type !== "stompboxReverb" && fx.type !== "stompboxDelay";
}

// Raise the send on a phrase ending, then leave the return to decay on its
// own. Read actual lead onsets so a silent foundation gains no empty lanes.
export function phraseReturns(score: NativeDocument, mix: Pick<Mix, "room" | "echo">, partId: string, palette: SoundPalette): NativeOperation[] {
  if (!score.reverbBus || score.delayBus) return [];
  const notes = materializedNotes(score, partId);
  const bar = barTicks(score), echo = mix.echo;
  const busId = echo ? "phrase-echo" : score.reverbBus.id;
  if (echo && busId === score.reverbBus.id) return [];
  const base = echo ? 0 : mix.room;
  const points: NativePart["automation"][number]["points"] = [{ tick: 0, value: base, interpolation: "linear" }];
  for (const section of score.sections) {
    const start = section.startBar * bar, end = section.endBar * bar;
    const index = notes.findLastIndex(note => note.startTick < end);
    const last = notes[index];
    if (!last || last.startTick < start) continue;
    const off = last.startTick + last.durationTicks;
    const next = notes[index + 1]?.startTick ?? bar * score.bars;
    if (next - off < (echo ? echo.steps * 240 : 240) || off > end) continue;
    const rise = last.startTick - 60;
    if (rise <= points.at(-1)!.tick) continue;
    const peak = echo ? echo.send : mix.room + .15;
    points.push({ tick: rise, value: base, interpolation: "linear" },
      { tick: last.startTick, value: peak, interpolation: "linear" },
      { tick: off, value: peak, interpolation: "linear" },
      { tick: off + 120, value: base, interpolation: "linear" });
  }
  if (points.length === 1) return [];
  if (palette === "studio") for (const point of points) point.value = sendGain.toAutomationValue(point.value);
  const ops: NativeOperation[] = [];
  if (echo) ops.push(
    { kind: "setDelayBus", bus: { id: busId, name: "Phrase echo", stepCount: echo.steps, stepLengthIndex: 1, feedbackFactor: echo.feedback } },
    { kind: "setSend", partId, busId, gain: base });
  ops.push({ kind: "addAutomation", partId, automation: { id: "phrase-space", target: `send.${busId}.gain`, points } });
  return ops;
}
