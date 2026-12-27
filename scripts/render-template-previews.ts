// Authoring only. Bake reference performances into static media for the picker.
// No part of this program is loaded by the application or worker.
import { spawnSync } from "node:child_process";
import { subBass } from "./template-sub-bass.js";
import { mkdir, rename, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { barTicks, materializedNotes, nativeMusicHash, type NativeDocument } from "@pocket/core";
import { buildReference, referenceRecipes, starterReferences, numericControl, keysFilter, sendGain } from "@pocket/core/test-support";
import { backingEdition, starterFamilyId, type ArrangementTemplateId, type StarterFamilyId } from "@pocket/core/templates";

const rate = 32_000, tau = Math.PI * 2;
type Voice = "round" | "octave" | "bow" | "pad" | "tine" | "bell" | "pluck" | "reed" | "lead" | "ribbon" | "stab" | "muted";
const voices: Record<StarterFamilyId, [Voice | "808", Voice, Voice, Voice]> = {
  "trap-v1": ["808", "stab", "bell", "pluck"],
  "two-step-v1": ["round", "stab", "pluck", "tine"],
  "dub-v1": ["round", "stab", "reed", "pluck"],
  "french-house-v1": ["octave", "stab", "ribbon", "pluck"],
  "broken-beat-v1": ["round", "tine", "bell", "lead"],
  "chamber-waltz-v1": ["bow", "pad", "bell", "bow"],
  "synthwave-v1": ["octave", "pad", "lead", "pluck"],
  "bossa-nova-v1": ["round", "pluck", "reed", "pluck"],
  "tidal-ambient-v1": ["bow", "pad", "bell", "reed"]
};
// Attack, decay, sustain and release, in seconds and linear amplitude.
const envelope: Record<Voice, [number, number, number, number]> = {
  muted: [.012, .32, .44, .19],
  round: [.007, .19, .44, .08], octave: [.007, .14, .47, .06], bow: [.17, .34, .76, .27],
  pad: [.22, .40, .74, .54], tine: [.005, .48, .22, .29], bell: [.006,.62,.12,.59], pluck: [.005, .24, .18, .19],
  reed: [.04, .23, .71, .18], lead: [.019, .17, .62, .18], ribbon: [.006, .095, .39, .11], stab: [.006, .115, .19, .15]
};
// An offline instrument bank, not a model of Studio's audio engine. Approximate
// the written operator shapes and octaves. Roll the upper partials off both as
// each note decays and as its pitch approaches the sample rate's upper limit.
const tableSize = 2048;
const tables = new Map<string, Float32Array>();
function oscillator(shape: number, hz: number) {
  const count = Math.max(1, Math.min(shape === 1 ? 1 : 18, Math.floor(.45 * rate / hz)));
  const key = `${shape}/${count}`;
  let table = tables.get(key);
  if (!table) {
    table = new Float32Array(tableSize + 1);
    for (let k = 1; k <= count; k++) {
      const level = shape === 5 ? .8 / k : shape === 4 ? Math.sin(k * Math.PI / 2) / (k*k) : 1;
      for (let i = 0; i < tableSize; i++) table[i]! += level * Math.sin(k * tau * i / tableSize);
    }
    tables.set(key, table);
  }
  const wave = table;
  return (cycles: number) => {
    const position = (cycles - Math.floor(cycles)) * tableSize;
    const i = Math.floor(position);
    return wave[i]! + (position - i) * (wave[i+1]! - wave[i]!);
  };
}

function pitched(track: Float32Array, side: Float32Array | undefined, start: number, held: number, pitch: number,
    level: number, voice: Voice, patch: Record<string, number>, shortBell: boolean) {
  const [attack, decay, sustain, release] = shortBell ? [.004, .21, .08, .22] as const : envelope[voice];

  const hz = 440 * 2 ** ((pitch - 69) / 12);
  const body = (t: number) => Math.min(t / attack, 1) * (sustain + (1 - sustain) * Math.exp(-Math.max(0, t - attack) / decay));
  const endLevel = body(held);
  const length = Math.min(track.length - start, Math.ceil((held + release * 5) * rate));
  const a = oscillator(patch["operatorA.waveformIndex"] ?? (voice === "bow" || voice === "round" ? 4 : 1), hz);
  const ratio = patch["operatorB.detuneFactor"] ?? (voice === "pluck" ? 2 : 1);
  const b = oscillator(patch["operatorB.waveformIndex"] ?? 5, hz * ratio);
  const lower = oscillator(4, hz/2);
  const mixB = (patch["operatorB.gain"] ?? .18) / (patch["operatorA.gain"] ?? .60);
  const mixC = (patch["operatorC.gain"] ?? 0) / (patch["operatorA.gain"] ?? .60);
  const width = patch.unisonoStereoSpreadFactor ?? 0;
  const drift = 2 ** ((patch.unisonoDetuneSemitones ?? 0) / 24) - 1;
  const brass = voice === "lead" || voice === "ribbon" || voice === "reed", string = voice === "bow" || voice === "pad";
  const vibrato = brass ? .052 : string ? .021 : 0;
  const rateHz = 4.7 + (pitch % 5) * .16;
  const attackTone = voice === "bell" ? 4.08 : voice === "tine" ? 4.01 : voice === "reed" ? 3 : 5;
  const strike = oscillator(1, hz * attackTone);
  const colorDecay = voice === "bell" ? 3.6 : voice === "tine" ? 5.5 : 12;
  let low = 0;
  for (let i = 0; i < length; i++) {
    const t = i / rate, bright = Math.exp(-colorDecay * t);
    const amplitude = level * (t <= held ? body(t) : endLevel * Math.exp(-(t - held) / release));
    const phase = hz*t + vibrato * Math.min(1, 3*t) * Math.sin(tau*rateHz*t);
    const center = a(phase);
    const transient = voice === "bell" ? .28 + .72 * bright : 1;
    let tone = center + mixB * transient * b(phase * ratio + (voice === "tine" ? .22 : .045) * center * bright)
      + mixC * lower(phase * .5);
    if (!string && hz * attackTone < rate * .45) tone += (voice === "pluck" ? .38 : .28) * bright * strike(phase * attackTone);
    if (side) {
      const offset = phase * drift + .093;
      const l = a(phase - offset), r = a(phase + offset);
      tone = .79 * tone + .21 * (l + r);
      side[start+i]! += amplitude * width * .37 * (l - r);
    }
    low += (.49 + .43 * bright) * (tone - low);
    track[start+i]! += amplitude * low;
  }
}

function drum(track: Float32Array, start: number, pitch: number, style: StarterFamilyId, controls: Record<string, number>) {
  const rim = style === "bossa-nova-v1";
  const level = 1.04 * (pitch === 36 ? controls["bassdrum.gain"] ?? 1 : pitch === 38 ? controls["snaredrum.gain"] ?? 1 : controls[pitch === 46 ? "openHihat.gain" : "closedHihat.gain"] ?? 1);
  const kickHz = 39 + 23 * (controls["bassdrum.tone"] ?? .45);
  const kickDecay = 22 - 20 * (controls["bassdrum.decay"] ?? .4);
  const snareTone = controls["snaredrum.tone"] ?? .5, snappy = controls["snaredrum.snappy"] ?? .55;
  const hatDecay = pitch === 46 ? 29 - 24 * (controls["openHihat.decay"] ?? .25) : 56;
  const length = Math.min(track.length - start, Math.ceil((pitch === 46 ? .38 : .32) * rate));
  let state = (start + 32003 * pitch) | 1, previous = 0, band = 0, body = 0;
  const dance = style === "french-house-v1" || style === "synthwave-v1";
  const clap = style === "trap-v1" || dance;
  for (let i = 0; i < length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const t = i / rate, noise = state / 2147483648 - 1, high = (noise - previous) * .5;
    previous = noise;
    band += .25 * (noise - band);
    let sample: number;
    if (pitch === 36) {
      const sweep = tau * (kickHz * t + 2.45 * (1 - Math.exp(-t * 46)) + .65 * (1 - Math.exp(-t * 265)));
      sample = Math.tanh(1.7 * Math.sin(sweep)) * Math.exp(-t * kickDecay)
        + (.22 * Math.sin(2*sweep) + .29 * high) * Math.exp(-t * 99);
    }
    else if (pitch === 38) sample = rim
      ? .49 * (Math.sin(tau * (570 + 210 * snareTone) * t) + .42 * Math.sin(tau * 1217 * t)) * Math.exp(-t * 83) + high * snappy * Math.exp(-t * 67)
      : .54 * Math.sin(tau * ((145 + 78 * snareTone) * t + .51 * (1 - Math.exp(-72 * t)))) * Math.exp(-t * 27)
        + .21 * Math.sin(tau * (313 + 40 * snareTone) * t) * Math.exp(-t * 39)
        + (noise - band) * (.15 + .39 * snappy + (clap && t < .032 ? .47 * Math.sin(tau * 49 * t) ** 2 : 0))
          * Math.exp(-t * (35 - 25 * snappy));
    else {
      body += .64 * (noise - body);
      const metal = Math.sin(tau*6131*t) * Math.sin(tau*2419*t) + .63 * Math.sin(tau*9337*t);
      sample = (.73*high + .48*(body-band) + .21*metal) * (pitch === 46 ? .34 : .28) * Math.exp(-t * hatDecay);
    }
    track[start + i]! += level * sample;
  }
}
// The authored editions use step and linear points. Sample the same lane
// through sustained notes and releases as well as at note attacks.
// Interpolate in lane space, then decode. A fixed setting is already raw.
function automation(part: NativeDocument["parts"][number], target: string, fallback: number, decode: (lane: number) => number) {
  const points = part.automation.find(curve => curve.target === target)?.points ?? [];
  let index = -1;
  return (tick: number) => {
    while (points[index + 1] && points[index + 1]!.tick <= tick) index++;
    const a = points[index], b = points[index + 1];
    if (!a) return fallback;
    if (!b || a.interpolation !== "linear") return decode(a.value);
    return decode(a.value + (b.value - a.value) * (tick - a.tick) / (b.tick - a.tick));
  };
}

// An approximation of the authored chorus insert. The two taps drift apart
// slowly while the dry signal keeps the attack in place.
function chorusTap(track: Float32Array, index: number) {
  if (index < 0) return 0;
  const i = Math.floor(index);
  return track[i]! + (index - i) * (track[i + 1]! - track[i]!);
}

function mix(score: NativeDocument, edition: ArrangementTemplateId) {
  const id = starterFamilyId(edition);
  const secondsPerTick = 60 / (score.tempoBpm * score.ppq);
  const frames = Math.ceil((score.bars * barTicks(score) * secondsPerTick + (score.reverbBus?.id === "shared-hall" ? 3.1 : 1.7)) * rate);
  const stereo = new Float32Array(frames * 2);
  const send = new Float32Array(frames);
  const echo = score.delayBus ? new Float32Array(frames) : null;
  for (const part of score.parts) {
    const track = new Float32Array(frames);
    const studio: Partial<Record<ArrangementTemplateId, typeof voices[StarterFamilyId]>> = {
      "soul-v1": ["round", "tine", "reed", "lead"], "drill-v1": ["808", "tine", "bell", "tine"],
      "liquid-v1": ["round", "pad", "lead", "pluck"], "afro-v1": ["octave", "stab", "pluck", "pluck"],
      "score-v1": ["bow", "bow", "lead", "pluck"]
    };
    const [bass, keyboard, lead, answer] = studio[edition] ?? voices[id];
    const keys = edition === "trap-v3" ? "muted" : keyboard;
    const patch = part.device.parameters;
    const side = (patch.unisonoCount ?? 1) > 1 ? new Float32Array(frames) : undefined;
    const voice = part.id === "bass" ? bass : part.id === "keys" ? keys : part.id === "lead" ? lead
      : part.id === "sustain" ? (id === "bossa-nova-v1" ? "tine" : id === "synthwave-v1" ? "lead" : "pad") : answer;
    const notes = materializedNotes(score, part.id);
    if (voice === "808") subBass(track, notes, secondsPerTick, patch.glideMs!, rate,
      (patch["operatorB.gain"] ?? 0) / patch["operatorA.gain"]!);
    else for (const note of notes) {
      const start = Math.round(note.startTick * secondsPerTick * rate);
      if (part.role === "percussion") drum(track, start, note.pitch, id, part.device.parameters);
      else pitched(track, side, start, note.durationTicks * secondsPerTick, note.pitch,
        note.velocity ** 1.4 * (part.id === "keys" ? .49 : part.id === "lead" ? .64 : .76), voice, patch,
        edition === "trap-v3" && part.id === "lead");
    }
    const pan = (part.pan + 1) * Math.PI / 4;
    const left = Math.cos(pan), right = Math.sin(pan);
    const sendLevel = (busId: string | undefined) => automation(part, `send.${busId}.gain`,
      part.sends?.find(s => s.busId === busId)?.gain ?? 0, x => sendGain.fromAutomationValue(x));
    const roomLevel = sendLevel(score.reverbBus?.id), echoLevel = sendLevel(score.delayBus?.id);
    const level = numericControl(part.device.type, "gain");
    const volume = automation(part, "device.gain", part.device.parameters.gain ?? 1, x => level.fromAutomationValue(x));
    const cutoff = part.device.parameters["filter.cutoffFrequencyHz"];
    const filter = automation(part, "device.filter.cutoffFrequencyHz", cutoff ?? -1, x => keysFilter.fromAutomationValue(x));
    const chorus = part.effects.find(fx => fx.type === "stompboxChorus")?.parameters;
    const delay = (chorus?.delayTimeMs ?? 25) * rate / 1000;
    const depth = delay * .22 * (chorus?.lfoModulationDepth ?? .3), speed = tau * (chorus?.lfoFrequencyHz ?? .5) / rate;
    let low = 0, sideLow = 0, coefficient = 1, gain = part.gain, wet = 0, repeat = 0;
    for (let i = 0; i < frames; i++) {
      if (i % 32 === 0) {
        const tick = i / (rate * secondsPerTick), position = filter(tick);
        const hz = position >= 0 && part.device.type === "heisenberg" ? Number(keysFilter.toText(position)) : position;
        coefficient = hz < 0 ? 1 : 1 - Math.exp(-tau * hz / rate);
        gain = part.gain * volume(tick);
        wet = roomLevel(tick);
        repeat = echoLevel(tick);
      }
      low += coefficient * (track[i]! - low);
      const dry = gain * low;
      if (side) {
        sideLow += coefficient * (side[i]! - sideLow);
        stereo[2 * i]! += left * gain * sideLow;
        stereo[2 * i + 1]! -= right * gain * sideLow;
      }
      if (chorus) {
        track[i] = dry;
        const drift = depth * Math.sin(i * speed);
        stereo[2 * i]! += left * (.92 * dry + .23 * chorusTap(track, i - delay + drift));
        stereo[2 * i + 1]! += right * (.92 * dry + .23 * chorusTap(track, i - delay - drift));
      } else {
        stereo[2 * i]! += left * dry;
        stereo[2 * i + 1]! += right * dry;
      }
      send[i]! += wet * dry;
      if (echo) echo[i]! += repeat * dry;
    }
  }
  // The send controls which notes enter the return. Muting it must leave
  // earlier repeats ringing. This approximates Studio's tempo-synced delay.
  if (echo && score.delayBus) {
    const { stepCount, stepLengthIndex, feedbackFactor } = score.delayBus;
    const stepBeats = { 1: 1/4, 2: 1/3, 3: 1/2 }[stepLengthIndex];
    const lag = Math.round(stepCount * stepBeats * rate * 60 / score.tempoBpm);
    for (let i = lag; i < frames; i++) {
      const tap = echo[i - lag]!;
      echo[i]! += feedbackFactor * tap;
      stereo[2 * i]! += Math.SQRT1_2 * tap;
      stereo[2 * i + 1]! += Math.SQRT1_2 * tap;
    }
  }
  const room = score.reverbBus;
  if (room) {
    const pre = Math.round(room.preDelayMs * rate / 1000);
    // A small shared diffuse tail. Use the score's sends, predelay, size and damping.
    for (const [k, seconds] of [.031, .037, .043, .053].entries()) {
      const delay = new Float32Array(Math.round(seconds * (1 + room.roomSize) * rate));
      let cursor = 0, damped = 0;
      for (let i = pre; i < frames; i++) {
        const tap = delay[cursor]!;
        damped += (1 - .72 * room.damp) * (tap - damped);
        delay[cursor] = send[i - pre]! + damped * (.34 + .49 * room.roomSize);
        stereo[2 * i + k % 2]! += .46 * tap;
        cursor = (cursor + 1) % delay.length;
      }
    }
  }
  // Bring the last 120 ms of the reverb tail to zero before the MP3 ends.
  const fadeFrames = Math.round(.12 * rate);
  for (let i = 0; i < fadeFrames; i++) {
    const sample = 2 * (frames - fadeFrames + i), gain = 1 - i / (fadeFrames - 1);
    stereo[sample]! *= gain;
    stereo[sample + 1]! *= gain;
  }
  return stereo;
}

// Short, approximate patch studies using the same offline synth as the template previews.
// These are build assets only. A submitted score is never rendered on the server.
function study(recipe: typeof referenceRecipes[number]) {
  const track = new Float32Array(rate * 4), patch: Record<string, number> = recipe.device.parameters;
  if (recipe.role === "drums") {
    for (const cell of [0, 3, 4, 6, 8, 10, 12, 14, 15, 16, 20, 22, 24]) {
      drum(track, Math.round(cell * .125 * rate), cell % 8 === 4 ? 38 : [0, 6, 10, 16, 22].includes(cell) ? 36 : cell === 14 ? 46 : 42, "broken-beat-v1", patch);
    }
  } else {
    const voice: Voice = recipe.role === "bass" ? "round" : recipe.role === "texture" ? "pluck"
      : recipe.role === "harmony" ? (patch["envelopeMain.attackTimeNormalized"]! > .2 ? "pad" : "tine")
      : recipe.id.includes("bell") ? "bell" : "lead";
    const events = recipe.role === "harmony" ? [[0,1.2,55,62,65,70],[1.5,1.45,58,62,65,69]]
      : recipe.role === "bass" ? [[0,.6,31],[.75,.24,43],[1.125,.29,38],[1.5,.48,34],[2.25,.7,36]]
      : [[0,.36,67],[.5,.44,70],[1.25,.2,74],[1.5,.6,77],[2.5,.53,74]];
    for (const [at, length, ...pitches] of events) for (const midi of pitches)
      pitched(track, undefined, Math.round(at! * rate), length!, midi, .5, voice, patch, false);
  }
  const stereo = new Float32Array(track.length * 2);
  let filtered = 0;
  const coefficient = 1 - Math.exp(-tau * (patch["filter.cutoffFrequencyHz"] ?? 12000) / rate);
  for (let i = 0; i < track.length; i++) {
    filtered += (track[i]! - filtered) * coefficient;
    stereo[i*2] = stereo[i*2+1] = filtered * Math.min(1,(track.length-i)/4800);
  }
  return stereo;
}

const requested = process.argv[2];
// Only a Studio export of the exact performance can replace a published preview.
// The reference synth remains available for local writing and the sound drawer.
const studioDir = requested === "sounds" ? undefined : process.env.TEMPLATE_STUDIO_WAV_DIR;
const directory = requested === "sounds" ? resolve("apps/web/public/sounds")
  : studioDir ? resolve("apps/web/public/templates") : resolve(".local/reference-previews");
await mkdir(directory, { recursive: true });
const references = requested === "sounds" ? referenceRecipes.map(recipe => ({ id: recipe.id, title: recipe.name, recipe }))
  : requested === "studio" ? starterReferences.slice(-5)
  : requested ? starterReferences.filter(ref => ref.id === requested) : starterReferences;
if (requested && !references.length) throw new Error("Unknown current template: " + requested);
for (const ref of references) {
  const score = "recipe" in ref ? null : buildReference(ref);
  const hash = score ? nativeMusicHash(score) : ref.id;
  const ffmpeg = process.env.TEMPLATE_FFMPEG ?? "ffmpeg";
  let input: Buffer, sampleRate = rate;
  if (studioDir && score) {
    sampleRate = 44_100;
    const path = resolve(studioDir, ref.id + "." + hash + ".wav");
    const decoded = spawnSync(ffmpeg, ["-v", "error", "-i", path, "-ar", String(sampleRate), "-ac", "2", "-f", "f32le", "pipe:1"],
      { maxBuffer: 96 * 1024 * 1024 });
    if (decoded.error || decoded.status !== 0) throw new Error(decoded.error?.message ?? decoded.stderr.toString());
    input = decoded.stdout;
    const seconds = score.bars * barTicks(score) * 60 / (score.ppq * score.tempoBpm);
    const length = input.length / (8 * sampleRate);
    if (length < seconds - .05 || length > seconds + 3) throw new Error("Unexpected Studio export duration for " + ref.title);
  } else {
    const pcm = "recipe" in ref ? study(ref.recipe) : mix(score!, backingEdition(ref.id));
    input = Buffer.from(pcm.buffer);
  }
  const destination = resolve(directory, ref.id + ".mp3");
  const tempFile = resolve(directory, "." + ref.id + "-" + randomUUID() + ".mp3");
  try {
    const raw = ["-f", "f32le", "-ar", String(sampleRate), "-ac", "2", "-i", "pipe:0"];
    const measured = spawnSync(ffmpeg, [...raw, "-af", "loudnorm=print_format=json", "-f", "null", "-"], { input, encoding: "utf8" });
    if (measured.error || measured.status !== 0) throw new Error(measured.error?.message ?? measured.stderr);
    const meter = JSON.parse(measured.stderr.slice(measured.stderr.lastIndexOf("{"), measured.stderr.lastIndexOf("}") + 1)) as {input_i: string; input_tp: string};
    const gainDb = Math.min(-17 - Number(meter.input_i), -1.8 - Number(meter.input_tp));
    if (!Number.isFinite(gainDb)) throw new Error("Missing loudness measurement for " + ref.title);
    const encoded = spawnSync(ffmpeg, [
      "-v", "error", "-y", ...raw,
      "-af", "volume=" + gainDb.toFixed(3) + "dB", "-ar", "44100", "-codec:a", "libmp3lame", "-q:a", "4",
      ...(studioDir ? ["-metadata", "album=Pocket Producer / Audiotool Studio"] : []),
      "-metadata", "title=" + ref.title, "-metadata", "comment=Pocket Producer reference " + hash, tempFile
    ], { input, encoding: "utf8" });
    if (encoded.error || encoded.status !== 0) throw new Error(encoded.error?.message ?? encoded.stderr);
    await rename(tempFile, destination);
  } finally {
    await rm(tempFile, { force: true });
  }
  console.log(ref.title, String(Math.round(input.length / (8 * sampleRate))) + "s");
}
