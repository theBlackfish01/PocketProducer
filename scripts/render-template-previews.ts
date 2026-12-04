// Authoring only. Bake reference performances into static media for the picker.
// No part of this program is loaded by the application or worker.
import { spawnSync } from "node:child_process";
import { mkdir, rename, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { barTicks, materializedNotes, nativeMusicHash, type NativeDocument } from "@pocket/core";
import { buildReference, starterReferences } from "@pocket/core/test-support";
import { starterFamilyId, type StarterFamilyId } from "@pocket/core/templates";

const rate = 32_000, tau = Math.PI * 2;
type Voice = "round" | "octave" | "bow" | "pad" | "tine" | "bell" | "pluck" | "reed" | "lead" | "stab";
const voices: Record<StarterFamilyId, [Voice | "808", Voice, Voice, Voice]> = {
  "trap-v1": ["808", "stab", "bell", "pluck"],
  "two-step-v1": ["round", "stab", "pluck", "tine"],
  "dub-v1": ["round", "stab", "reed", "pluck"],
  "french-house-v1": ["octave", "stab", "lead", "pluck"],
  "broken-beat-v1": ["round", "tine", "bell", "lead"],
  "chamber-waltz-v1": ["bow", "pad", "bell", "bow"],
  "synthwave-v1": ["octave", "pad", "lead", "pluck"],
  "bossa-nova-v1": ["round", "pluck", "reed", "pluck"],
  "tidal-ambient-v1": ["bow", "pad", "bell", "reed"]
};
// Attack, decay, sustain and release, in seconds and linear amplitude.
const envelope: Record<Voice, [number, number, number, number]> = {
  round: [.007, .19, .44, .08], octave: [.007, .14, .47, .06], bow: [.17, .34, .76, .27],
  pad: [.22, .40, .74, .54], tine: [.005, .48, .22, .25], bell: [.006,.62,.12,.48], pluck: [.005, .24, .18, .13],
  reed: [.04, .23, .71, .14], lead: [.019, .17, .62, .17], stab: [.006, .115, .19, .12]
};
function color(voice: Voice, phase: number, time: number) {
  const fundamental = Math.sin(phase);
  switch (voice) {
    case "round": return fundamental + .30 * Math.sin(2 * phase) * Math.exp(-time * 6);
    case "octave": return .82 * fundamental + .34 * Math.sin(2 * phase) + .17 * Math.sin(3 * phase) * Math.exp(-time * 5);
    case "bow": {
      const bowed = phase + .13 * Math.min(1, time * 3) * Math.sin(tau * 5.1 * time);
      return .74 * Math.sin(bowed) + .34 * Math.sin(2 * bowed) + .21 * Math.sin(3 * bowed) + .12 * Math.sin(5 * bowed + .22);
    }
    case "pad": return .46 * fundamental + .32 * Math.sin(phase * 1.003) + .18 * Math.sin(phase * .997 + .8) + .12 * Math.sin(2 * phase);
    case "tine": return Math.sin(phase + 1.12 * Math.exp(-time * 6) * Math.sin(2 * phase)) + .15 * Math.sin(phase * 4.01) * Math.exp(-time * 3);
    case "bell": return .78 * fundamental + .31 * Math.exp(-time * 2.3) * Math.sin(phase * 2.71) + .19 * Math.exp(-time * 5.6) * Math.sin(phase * 4.08);
    case "pluck": return .84 * fundamental + .25 * Math.sin(2 * phase) + Math.exp(-time * 8) * (.33 * Math.sin(3 * phase) + .14 * Math.sin(5 * phase) + .07 * Math.sin(7 * phase));
    case "reed": return Math.sin(phase + .085 * Math.sin(tau * 4.9 * time)) + .22 * Math.sin(2 * phase) + .10 * Math.sin(3 * phase);
    case "lead": return .76 * fundamental + .29 * Math.sin(phase * 1.002) + .26 * Math.sin(2 * phase) + .14 * Math.sin(3 * phase);
    case "stab": return .62 * fundamental + .31 * Math.sin(2 * phase) + .21 * Math.sin(3 * phase) + .095 * Math.sin(5 * phase);
  }
}
function pitched(track: Float32Array, start: number, held: number, pitch: number, level: number, voice: Voice) {
  const [attack, decay, sustain, release] = envelope[voice];
  const frequency = 440 * 2 ** ((pitch - 69) / 12);
  const body = (t: number) => Math.min(t / attack, 1) * (sustain + (1 - sustain) * Math.exp(-Math.max(0, t - attack) / decay));
  const endLevel = body(held);
  const length = Math.min(track.length - start, Math.ceil((held + release * 5) * rate));
  for (let i = 0; i < length; i++) {
    const t = i / rate;
    const amplitude = t <= held ? body(t) : endLevel * Math.exp(-(t - held) / release);
    track[start + i]! += level * amplitude * color(voice, t * tau * frequency, t);
  }
}
// Keep one oscillator for this legato part. Only overlapping notes bend
// into their successor, following the written performance and patch glide.
function subBass(track: Float32Array, notes: ReturnType<typeof materializedNotes>, secondsPerTick: number, glideMs: number) {
  const framesPerTick = secondsPerTick * rate;
  const glideFrames = Math.max(1, Math.round(glideMs * rate / 1000));
  let phase = 0, hz = 0, targetHz = 0, ratio = 1, glideEnd = 0;
  let gain = 0, velocity = 0, release = 0;
  let next = 0, onset = Math.round((notes[0]?.startTick ?? Infinity) * framesPerTick);
  const attack = 1 - Math.exp(-1 / (.004 * rate)), decay = 1 - Math.exp(-1 / (.034 * rate));
  for (let frame = 0; frame < track.length; frame++) {
    if (frame === onset) {
      const note = notes[next++]!;
      targetHz = 440 * 2 ** ((note.pitch - 69) / 12);
      const legato = frame < release;
      if (!legato) hz = targetHz;
      ratio = legato ? (targetHz / hz) ** (1 / glideFrames) : 1;
      glideEnd = legato ? frame + glideFrames : frame;
      release = Math.round((note.startTick + note.durationTicks) * framesPerTick);
      velocity = .78 * note.velocity ** 1.4;
      onset = Math.round((notes[next]?.startTick ?? Infinity) * framesPerTick);
    }
    hz = frame < glideEnd ? hz * ratio : targetHz;
    phase = (phase + tau * hz / rate) % tau;
    gain += frame < release ? (velocity - gain) * attack : -gain * decay;
    track[frame] = gain * Math.tanh(1.45 * Math.sin(phase));
  }
}
function drum(track: Float32Array, start: number, pitch: number, style: StarterFamilyId, controls: Record<string, number>) {
  const rim = style === "bossa-nova-v1";
  const level = .83 * (pitch === 36 ? controls["bassdrum.gain"] ?? 1 : pitch === 38 ? controls["snaredrum.gain"] ?? 1 : 1);
  const kickHz = 39 + 23 * (controls["bassdrum.tone"] ?? .45);
  const kickDecay = 30 - 24 * (controls["bassdrum.decay"] ?? .4);
  const snareTone = controls["snaredrum.tone"] ?? .5, snappy = controls["snaredrum.snappy"] ?? .55;
  const hatDecay = pitch === 46 ? 29 - 24 * (controls["openHihat.decay"] ?? .25) : 80;
  const length = Math.min(track.length - start, Math.ceil((pitch === 46 ? .38 : .32) * rate));
  let state = (start + 32003 * pitch) | 1, previous = 0, band = 0;
  for (let i = 0; i < length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const t = i / rate, noise = state / 2147483648 - 1, high = (noise - previous) * .5;
    previous = noise;
    band += .25 * (noise - band);
    let sample: number;
    if (pitch === 36) sample = .98 * Math.sin(tau * (kickHz * t + 2.4 * (1 - Math.exp(-t * 38)))) * Math.exp(-t * kickDecay) + high * .13 * Math.exp(-t * 160);
    else if (pitch === 38) sample = rim
      ? .49 * (Math.sin(tau * (570 + 210 * snareTone) * t) + .42 * Math.sin(tau * 1217 * t)) * Math.exp(-t * 83) + high * snappy * Math.exp(-t * 67)
      : .36 * Math.sin(tau * (145 + 78 * snareTone) * t) * Math.exp(-t * 37)
        + (noise - band) * (.22 + .5 * snappy + (style === "french-house-v1" && t < .028 ? .60 * Math.sin(tau * 64 * t) ** 2 : 0))
          * Math.exp(-t * (34 - 24 * snappy));
    else sample = (high + .14 * Math.sin(tau * 5131 * t) * Math.sin(tau * 3179 * t)) * (pitch === 46 ? .20 : .14) * Math.exp(-t * hatDecay);
    track[start + i]! += level * sample;
  }
}
// The authored editions use step and linear points. Sample the same lane
// through sustained notes and releases as well as at note attacks.
function automation(part: NativeDocument["parts"][number], target: string, fallback: number) {
  const points = part.automation.find(curve => curve.target === target)?.points ?? [];
  let index = -1;
  return (tick: number) => {
    while (points[index + 1] && points[index + 1]!.tick <= tick) index++;
    const a = points[index], b = points[index + 1];
    if (!a) return fallback;
    if (!b || a.interpolation !== "linear") return a.value;
    return a.value + (b.value - a.value) * (tick - a.tick) / (b.tick - a.tick);
  };
}

function mix(score: NativeDocument, id: StarterFamilyId) {
  const secondsPerTick = 60 / (score.tempoBpm * score.ppq);
  const frames = Math.ceil((score.bars * barTicks(score) * secondsPerTick + (score.reverbBus?.id === "shared-hall" ? 3.1 : 1.7)) * rate);
  const stereo = new Float32Array(frames * 2);
  const send = new Float32Array(frames);
  for (const part of score.parts) {
    const track = new Float32Array(frames);
    const [bass, keys, lead, answer] = voices[id];
    const voice = part.id === "bass" ? bass : part.id === "keys" ? keys : part.id === "lead" ? lead : answer;
    const notes = materializedNotes(score, part.id);
    if (voice === "808") subBass(track, notes, secondsPerTick, part.device.parameters.glideMs!);
    else for (const note of notes) {
      const start = Math.round(note.startTick * secondsPerTick * rate);
      if (part.role === "percussion") drum(track, start, note.pitch, id, part.device.parameters);
      else pitched(track, start, note.durationTicks * secondsPerTick, note.pitch,
        note.velocity ** 1.4 * (part.id === "keys" ? .32 : .78), voice);
    }
    const pan = (part.pan + 1) * Math.PI / 4;
    const left = Math.cos(pan), right = Math.sin(pan);
    const wet = part.sends?.find(s => s.busId === score.reverbBus?.id)?.gain ?? 0;
    const volume = automation(part, "device.gain", part.device.parameters.gain ?? 1);
    const filter = automation(part, "device.filter.cutoffFrequencyHz", -1);
    let low = 0, coefficient = 1, gain = part.gain;
    for (let i = 0; i < frames; i++) {
      if (i % 32 === 0) {
        const tick = i / (rate * secondsPerTick), position = filter(tick);
        const hz = position < 0 ? part.device.parameters["filter.cutoffFrequencyHz"] : 35 * (16_000 / 35) ** position;
        coefficient = hz === undefined ? 1 : 1 - Math.exp(-tau * hz / rate);
        gain = part.gain * volume(tick);
      }
      low += coefficient * (track[i]! - low);
      const dry = gain * low;
      stereo[2 * i]! += left * dry;
      stereo[2 * i + 1]! += right * dry;
      send[i]! += wet * dry;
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

const directory = resolve("apps/web/public/templates");
await mkdir(directory, { recursive: true });
const requested = process.argv[2];
const references = requested ? starterReferences.filter(ref => ref.id === requested) : starterReferences;
if (requested && !references.length) throw new Error("Unknown current template: " + requested);
for (const ref of references) {
  const score = buildReference(ref), pcm = mix(score, starterFamilyId(ref.id));
  const destination = resolve(directory, ref.id + ".mp3");
  const tempFile = resolve(directory, "." + ref.id + "-" + randomUUID() + ".mp3");
  try {
    const ffmpeg = process.env.TEMPLATE_FFMPEG ?? "ffmpeg", input = Buffer.from(pcm.buffer);
    const raw = ["-f", "f32le", "-ar", String(rate), "-ac", "2", "-i", "pipe:0"];
    const measured = spawnSync(ffmpeg, [...raw, "-af", "loudnorm=print_format=json", "-f", "null", "-"], { input, encoding: "utf8" });
    if (measured.error || measured.status !== 0) throw new Error(measured.error?.message ?? measured.stderr);
    const meter = JSON.parse(measured.stderr.slice(measured.stderr.lastIndexOf("{"), measured.stderr.lastIndexOf("}") + 1)) as {input_i: string; input_tp: string};
    const gainDb = Math.min(-17 - Number(meter.input_i), -1.8 - Number(meter.input_tp));
    if (!Number.isFinite(gainDb)) throw new Error("Missing loudness measurement for " + ref.title);
    const encoded = spawnSync(ffmpeg, [
      "-v", "error", "-y", ...raw,
      "-af", "volume=" + gainDb.toFixed(3) + "dB", "-ar", "44100", "-codec:a", "libmp3lame", "-q:a", "4",
      "-metadata", "title=" + ref.title, "-metadata", "comment=Pocket Producer reference " + nativeMusicHash(score), tempFile
    ], { input, encoding: "utf8" });
    if (encoded.error || encoded.status !== 0) throw new Error(encoded.error?.message ?? encoded.stderr);
    await rename(tempFile, destination);
  } finally {
    await rm(tempFile, { force: true });
  }
  console.log(ref.title, String(Math.round(pcm.length / (2 * rate))) + "s");
}
