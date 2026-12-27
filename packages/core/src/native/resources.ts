import { decodeWav, measureDecodedWav } from "../audio/wav.js";
import { canonicalHash } from "../domain/hash.js";
import type { NativePart } from "./model.js";

export interface NativeSourceSegment { startSeconds: number; endSeconds: number; rms: number; nonSilentRatio: number }
export interface NativeSourceProfile { durationSeconds: number; peak: number; rms: number; nonSilentRatio: number; segments: NativeSourceSegment[]; leadingSilenceSeconds: number; suggestedSlices: Array<{ startSeconds: number; endSeconds: number; reason: string }>; limitations: string }

export function profileOwnedSourceWav(bytes: Buffer): NativeSourceProfile {
  const audio = decodeWav(bytes);
  const whole = measureDecodedWav(audio);
  const segments: NativeSourceSegment[] = [];
  const count = Math.min(8, Math.max(1, Math.ceil(audio.durationSeconds / 2)));
  for (let index = 0; index < count; index++) {
    const first = Math.floor(index * audio.frames / count);
    const last = Math.floor((index + 1) * audio.frames / count);
    const slice = { ...audio, frames: last - first, durationSeconds: (last - first) / audio.sampleRate, channels: audio.channels.map((channel) => channel.subarray(first, last)) };
    const measured = measureDecodedWav(slice);
    segments.push({ startSeconds: first / audio.sampleRate, endSeconds: last / audio.sampleRate, rms: Number(measured.rms.toFixed(5)), nonSilentRatio: Number(measured.nonSilentRatio.toFixed(3)) });
  }
  const windowFrames = Math.max(1, Math.floor(audio.sampleRate / 8));
  const windows: Array<{ start: number; end: number; rms: number }> = [];
  for (let first = 0; first < audio.frames; first += windowFrames) {
    const last = Math.min(audio.frames, first + windowFrames);
    let energy = 0;
    for (const channel of audio.channels) for (let frame = first; frame < last; frame++) energy += channel[frame]! ** 2;
    windows.push({ start: first / audio.sampleRate, end: last / audio.sampleRate, rms: Math.sqrt(energy / ((last - first) * audio.channels.length)) });
  }
  const activityThreshold = Math.max(0.008, whole.rms * 0.35);
  const firstActive = windows.find((window) => window.rms >= activityThreshold);
  const leadingSilenceSeconds = firstActive?.start ?? audio.durationSeconds;
  const ranked = windows.map((window, index) => ({ ...window, score: window.rms - (windows[index - 1]?.rms ?? 0) * 0.4 })).filter((window) => window.rms >= activityThreshold).sort((a, b) => b.score - a.score);
  const suggestedSlices: NativeSourceProfile["suggestedSlices"] = [];
  for (const window of ranked) {
    const startSeconds = Number(window.start.toFixed(3));
    if (suggestedSlices.some((slice) => Math.abs(slice.startSeconds - startSeconds) < 0.35)) continue;
    suggestedSlices.push({ startSeconds, endSeconds: Number(Math.min(audio.durationSeconds, window.end + 0.25).toFixed(3)), reason: "Measured activity/onset candidate; inspect before placement" });
    if (suggestedSlices.length === 6) break;
  }
  suggestedSlices.sort((a, b) => a.startSeconds - b.startSeconds);
  return { durationSeconds: audio.durationSeconds, peak: Number(whole.peak.toFixed(5)), rms: Number(whole.rms.toFixed(5)), nonSilentRatio: Number(whole.nonSilentRatio.toFixed(3)), segments, leadingSilenceSeconds: Number(leadingSilenceSeconds.toFixed(3)), suggestedSlices, limitations: "Energy-based candidates only; tempo, pitch, instrument identity and rights are not inferred." };
}

// Versioned, inspectable parameter hypotheses. These are executable SDK
// settings, not Audiotool presets or evidence that anyone has heard them.
/** The eight General MIDI drum kits in the pinned Audiotool catalog, by slug. */
export const gmDrumKits = ["standard-kit", "room-kit", "power-kit", "electronic-kit", "analog-kit", "jazz-kit", "brush-kit", "orchestra-kit"] as const;
/** A short palette of GM instrument slugs to offer by name; the catalog has 128. */
export const gmInstrumentPalette = ["acoustic-piano", "electronic-piano-1", "vibraphone", "marimba", "celesta", "nylon-guitar", "clean-guitar", "overdriven-guitar", "acoustic-bass", "fingered-bass", "picked-bass", "fretless-bass", "string-ensemble", "pizzicato-strings", "harp", "choir-aahs", "flute", "muted-trumpet", "tenor-sax", "jazz-organ"] as const;
export const NATIVE_RECIPE_VERSION = "local-palette-v4";
const foundationRecipes = [
  { id: "soft-glass", styles: ["ambient", "lo-fi", "cinematic"], name: "Soft glass", character: "Rounded sustained keys with a long attack", role: "harmony", provenance: "Pocket Producer original parameter recipe; unheard", device: { type: "heisenberg", parameters: { "operatorA.gain": 0.5, "operatorB.gain": 0.16, "operatorB.modulationFactorA": 0.18, "filter.cutoffFrequencyHz": 1700, "envelopeMain.attackTimeNormalized": 0.34, "envelopeMain.sustainFactor": 0.72 } }, effects: [{ type: "stompboxReverb", parameters: { roomSizeFactor: 0.58, mix: 0.23 } }] },
  { id: "low-hollow", styles: ["ambient", "lo-fi", "downtempo"], name: "Low hollow", character: "Restrained low pluck with a soft edge; each note fades within half a second", role: "bass", provenance: "Pocket Producer original parameter recipe; unheard", device: { type: "pulverisateur", parameters: { "filter.cutoffFrequencyHz": 640, "filter.resonance": 0.38 } }, effects: [{ type: "stompboxCompressor", parameters: { thresholdDb: -12, ratio: 0.4 } }] },
  { id: "short-echo", styles: ["pop", "synth", "downtempo"], name: "Short echo", character: "Dry phrase with a restrained rhythmic reply", role: "lead", provenance: "Pocket Producer original parameter recipe; unheard", device: { type: "heisenberg", parameters: { "filter.cutoffFrequencyHz": 3200, "envelopeMain.sustainFactor": 0.42 } }, effects: [{ type: "stompboxDelay", parameters: { feedbackFactor: 0.22, mix: 0.18, stepCount: 2 } }] },
  { id: "rubber-pulse", styles: ["disco", "funk", "synth"], name: "Rubber pulse", character: "Short syncopated bass with upper harmonics", role: "bass", provenance: "Pocket Producer original parameter recipe; unheard", device: { type: "heisenberg", parameters: { "operatorA.gain": 0.65, "operatorB.gain": 0.2, "operatorB.modulationFactorA": 0.32, "filter.cutoffFrequencyHz": 1100, "envelopeMain.decayTimeNormalized": 0.19, "envelopeMain.sustainFactor": 0.32 } }, effects: [{ type: "stompboxCompressor", parameters: { thresholdDb: -16, ratio: 0.45 } }] },
  { id: "bright-stabs", styles: ["disco", "house", "funk"], name: "Bright stabs", character: "Brief chord accents that can open during a build", role: "harmony", provenance: "Pocket Producer original parameter recipe; unheard", device: { type: "heisenberg", parameters: { "operatorA.gain": 0.55, "operatorB.gain": 0.24, "operatorB.modulationFactorA": 0.25, "filter.cutoffFrequencyHz": 3900, "envelopeMain.decayTimeNormalized": 0.17, "envelopeMain.sustainFactor": 0.27 } }, effects: [{ type: "stompboxChorus", parameters: { delayTimeMs: 28, lfoFrequencyHz: 0.65, lfoModulationDepth: 0.23 } }] },
  { id: "airline", styles: ["synth", "pop", "ambient"], name: "Airline", character: "A higher sustained counterline with room to breathe", role: "lead", provenance: "Pocket Producer original parameter recipe; unheard", device: { type: "heisenberg", parameters: { "operatorA.gain": 0.51, "operatorB.gain": 0.11, "filter.cutoffFrequencyHz": 4800, "envelopeMain.attackTimeNormalized": 0.11, "envelopeMain.sustainFactor": 0.68 } }, effects: [{ type: "stompboxReverb", parameters: { roomSizeFactor: 0.46, mix: 0.17 } }] },
  { id: "dry-step-kit", styles: ["minimal", "synth"], name: "Dry step kit", character: "Four fixed drum voices for a simple, editable pulse; steps are on/off", role: "drums", provenance: "Pocket Producer original parameter recipe; not a Gakki kit and unheard", device: { type: "beatbox8", parameters: { "bassdrum.gain": 0.82, "bassdrum.decay": 0.28, "snaredrum.gain": 0.66, "snaredrum.snappy": 0.57, "openHihat.decay": 0.24 } }, effects: [] },
  { id: "lofi-keys", styles: ["lo-fi", "chillhop", "neo-soul", "jazz"], name: "Lo-fi keys", character: "Soft electric-piano chords with gentle wobble and warm saturation", role: "harmony", provenance: "Pocket Producer original parameter recipe; unheard", device: { type: "heisenberg", parameters: { "operatorA.gain": 0.6, "operatorB.gain": 0.28, "operatorB.modulationFactorA": 0.3, "filter.cutoffFrequencyHz": 2400, velocityFactor: 0.7, "envelopeMain.attackTimeNormalized": 0.04, "envelopeMain.decayTimeNormalized": 0.42, "envelopeMain.sustainFactor": 0.38, "envelopeMain.releaseTimeNormalized": 0.36 } }, effects: [{ type: "stompboxChorus", parameters: { delayTimeMs: 26, feedbackFactor: 0.1, lfoFrequencyHz: 0.7, lfoModulationDepth: 0.32, spreadFactor: 0.6 } }, { type: "stompboxTube", parameters: { drive: 1.6, tone: -3, postGain: 0.85 } }, { type: "stompboxReverb", parameters: { roomSizeFactor: 0.42, preDelayTimeMs: 18, feedbackFactor: 0.4, mix: 0.18 } }] },
  { id: "warm-pad", styles: ["ambient", "cinematic", "lo-fi", "chill"], name: "Warm pad", character: "Wide, slowly blooming sustained chords", role: "harmony", provenance: "Pocket Producer original parameter recipe; unheard", device: { type: "heisenberg", parameters: { unisonoCount: 3, unisonoDetuneSemitones: 0.12, unisonoStereoSpreadFactor: 0.6, "operatorA.gain": 0.55, "operatorB.gain": 0.12, "operatorB.modulationFactorA": 0.1, "filter.cutoffFrequencyHz": 1500, "envelopeMain.attackTimeNormalized": 0.58, "envelopeMain.sustainFactor": 0.86, "envelopeMain.releaseTimeNormalized": 0.62 } }, effects: [{ type: "stompboxChorus", parameters: { delayTimeMs: 34, lfoFrequencyHz: 0.25, lfoModulationDepth: 0.4, spreadFactor: 0.8 } }, { type: "stompboxReverb", parameters: { roomSizeFactor: 0.72, preDelayTimeMs: 40, feedbackFactor: 0.6, mix: 0.32 } }] },
  { id: "glass-bell", styles: ["ambient", "lullaby", "cinematic", "lo-fi"], name: "Glass bell", character: "Clear struck bell tones with a soft echo", role: "lead", provenance: "Pocket Producer original parameter recipe; unheard", device: { type: "heisenberg", parameters: { "operatorA.gain": 0.5, "operatorB.gain": 0.3, "operatorB.modulationFactorA": 0.46, "filter.cutoffFrequencyHz": 6000, "envelopeMain.attackTimeNormalized": 0.01, "envelopeMain.decayTimeNormalized": 0.55, "envelopeMain.sustainFactor": 0.08, "envelopeMain.releaseTimeNormalized": 0.5 } }, effects: [{ type: "stompboxDelay", parameters: { feedbackFactor: 0.32, mix: 0.2, stepCount: 3, stepLengthIndex: 2 } }, { type: "stompboxReverb", parameters: { roomSizeFactor: 0.6, mix: 0.24 } }] },
  { id: "sub-round", styles: ["house", "techno", "hip-hop", "pop", "ambient"], name: "Round sub", character: "Deep low pluck that leaves room above; each note fades within half a second", role: "bass", provenance: "Pocket Producer original parameter recipe; unheard", device: { type: "pulverisateur", parameters: { "filter.cutoffFrequencyHz": 380, "filter.resonance": 0.12, "audio.drive": 0.08 } }, effects: [{ type: "stompboxCompressor", parameters: { thresholdDb: -14, ratio: 0.45, attackMs: 12, releaseMs: 160, makeupGainDb: 3 } }] },
  { id: "held-bass", styles: ["pop", "soul", "ambient", "lo-fi", "cinematic"], name: "Held bass", character: "A rounded bass that sustains for the whole note", role: "bass", provenance: "Pocket Producer original parameter recipe; unheard", device: { type: "heisenberg", parameters: { "operatorA.gain": 0.7, "operatorB.gain": 0.14, "operatorB.modulationFactorA": 0.1, "filter.cutoffFrequencyHz": 620, "envelopeMain.attackTimeNormalized": 0.01, "envelopeMain.decayTimeNormalized": 0.35, "envelopeMain.sustainFactor": 0.82, "envelopeMain.releaseTimeNormalized": 0.14 } }, effects: [{ type: "stompboxCompressor", parameters: { thresholdDb: -14, ratio: 0.45, attackMs: 12, releaseMs: 160, makeupGainDb: 2 } }] },
  { id: "dusty-bass", styles: ["lo-fi", "hip-hop", "boom-bap", "soul"], name: "Dusty bass", character: "Rounded, slightly saturated bass pluck with a soft knock; each note fades within half a second", role: "bass", provenance: "Pocket Producer original parameter recipe; unheard", device: { type: "pulverisateur", parameters: { "filter.cutoffFrequencyHz": 820, "filter.resonance": 0.28, "audio.drive": 0.3 } }, effects: [{ type: "stompboxTube", parameters: { drive: 2.4, tone: -2, postGain: 0.8 } }, { type: "stompboxCompressor", parameters: { thresholdDb: -16, ratio: 0.5, attackMs: 8, releaseMs: 140 } }] },
  { id: "pluck-arp", styles: ["synthwave", "house", "pop", "ambient"], name: "Pluck arp", character: "Short bright plucks for arpeggios and rhythmic chords", role: "texture", provenance: "Pocket Producer original parameter recipe; unheard", device: { type: "heisenberg", parameters: { "operatorA.gain": 0.55, "operatorB.gain": 0.22, "operatorB.modulationFactorA": 0.34, "filter.cutoffFrequencyHz": 3400, "envelopeMain.attackTimeNormalized": 0, "envelopeMain.decayTimeNormalized": 0.14, "envelopeMain.sustainFactor": 0.04, "envelopeMain.releaseTimeNormalized": 0.2 } }, effects: [{ type: "stompboxDelay", parameters: { feedbackFactor: 0.34, mix: 0.22, stepCount: 3, stepLengthIndex: 1 } }, { type: "stompboxReverb", parameters: { roomSizeFactor: 0.4, mix: 0.14 } }] },
  { id: "string-swell", styles: ["cinematic", "orchestral", "ambient"], name: "String swell", character: "Slow ensemble-like swells for long chords", role: "harmony", provenance: "Pocket Producer original parameter recipe; unheard", device: { type: "heisenberg", parameters: { unisonoCount: 4, unisonoDetuneSemitones: 0.18, unisonoStereoSpreadFactor: 0.8, "operatorA.gain": 0.5, "operatorB.gain": 0.18, "operatorB.modulationFactorA": 0.14, "filter.cutoffFrequencyHz": 2600, "envelopeMain.attackTimeNormalized": 0.72, "envelopeMain.sustainFactor": 0.9, "envelopeMain.releaseTimeNormalized": 0.7 } }, effects: [{ type: "autoFilter", parameters: { cutoffFrequencyHz: 2800, mix: 0.35, filterModulationDepth: 0.2 } }, { type: "stompboxReverb", parameters: { roomSizeFactor: 0.8, preDelayTimeMs: 50, mix: 0.34 } }] },
  { id: "soft-lead", styles: ["pop", "synthwave", "lo-fi", "house"], name: "Soft lead", character: "A singing mono-style lead with a little grit and echo", role: "lead", provenance: "Pocket Producer original parameter recipe; unheard", device: { type: "heisenberg", parameters: { glideMs: 60, "operatorA.gain": 0.58, "operatorB.gain": 0.16, "operatorB.modulationFactorA": 0.2, "filter.cutoffFrequencyHz": 3600, "envelopeMain.attackTimeNormalized": 0.06, "envelopeMain.sustainFactor": 0.66, "envelopeMain.releaseTimeNormalized": 0.3 } }, effects: [{ type: "stompboxTube", parameters: { drive: 1.2, tone: 1, postGain: 0.9 } }, { type: "stompboxDelay", parameters: { feedbackFactor: 0.26, mix: 0.16, stepCount: 3, stepLengthIndex: 2 } }] },
  { id: "house-stab", styles: ["house", "disco", "garage"], name: "House stab", character: "Punchy short chord stabs for off-beat grooves", role: "harmony", provenance: "Pocket Producer original parameter recipe; unheard", device: { type: "heisenberg", parameters: { "operatorA.gain": 0.6, "operatorB.gain": 0.3, "operatorB.modulationFactorA": 0.38, "filter.cutoffFrequencyHz": 3000, "envelopeMain.attackTimeNormalized": 0, "envelopeMain.decayTimeNormalized": 0.2, "envelopeMain.sustainFactor": 0.15, "envelopeMain.releaseTimeNormalized": 0.18 } }, effects: [{ type: "stompboxChorus", parameters: { delayTimeMs: 22, lfoFrequencyHz: 0.9, lfoModulationDepth: 0.25 } }, { type: "stompboxReverb", parameters: { roomSizeFactor: 0.35, mix: 0.14 } }] },
  { id: "drifting-haze", styles: ["ambient", "lo-fi", "cinematic"], name: "Drifting haze", character: "A soft moving background texture for long held notes", role: "texture", provenance: "Pocket Producer original parameter recipe; unheard", device: { type: "heisenberg", parameters: { "operatorA.gain": 0.42, "operatorB.gain": 0.2, "operatorB.modulationFactorA": 0.22, "filter.cutoffFrequencyHz": 1200, "envelopeMain.attackTimeNormalized": 0.45, "envelopeMain.sustainFactor": 0.75, "envelopeMain.releaseTimeNormalized": 0.55 } }, effects: [{ type: "autoFilter", parameters: { cutoffFrequencyHz: 1400, mix: 0.6, filterModulationDepth: 0.45 } }, { type: "stompboxReverb", parameters: { roomSizeFactor: 0.75, preDelayTimeMs: 60, mix: 0.4 } }] },
  { id: "punchy-step-kit", styles: ["house", "techno", "electro"], name: "Punchy step kit", character: "Tighter Beatbox8 voices for straight four-on-the-floor patterns; steps are on/off", role: "drums", provenance: "Pocket Producer original parameter recipe; not a Gakki kit and unheard", device: { type: "beatbox8", parameters: { gain: 0.85, "bassdrum.tone": 0.45, "bassdrum.decay": 0.42, "snaredrum.tone": 0.5, "snaredrum.snappy": 0.68, "openHihat.decay": 0.32 } }, effects: [{ type: "stompboxCompressor", parameters: { thresholdDb: -12, ratio: 0.5, attackMs: 6, releaseMs: 120 } }] },
  { id: "legato-808", styles: ["trap", "hip-hop"], name: "Legato 808", character: "Held low fundamental with a little grit; overlap two pitches for a slide", role: "bass", provenance: "Pocket Producer original parameter recipe; unheard",
    device: { type: "heisenberg", parameters: { playModeIndex: 2, glideMs: 90, "operatorA.waveformIndex": 1, "operatorA.gain": .82, "operatorB.gain": 0, "operatorC.gain": 0, "operatorD.gain": 0,
      "filter.cutoffFrequencyHz": 1400, "envelopeMain.attackTimeNormalized": .015, "envelopeMain.decayTimeNormalized": .32, "envelopeMain.sustainFactor": .82, "envelopeMain.releaseTimeNormalized": .12 } },
    effects: [{ type: "stompboxTube", parameters: { drive: 1.8, tone: -1, postGain: .78 } }] }
] as const;

// Keep every existing patch stable. Each variation inherits a compatible
// instrument, effects and playing guidance, with its own voicing and envelope.
type BasePatch = (typeof foundationRecipes)[number];
function variation<const Id extends string>(base: BasePatch["id"], id: Id, name: string, character: string,
  styles: string[], settings: Record<string, number>) {
  const patch = foundationRecipes.find(r => r.id === base)!;
  return { ...patch, id, name, character, styles, base,
    device: { type: patch.device.type, parameters: { ...patch.device.parameters, ...settings } } };
}
function tone(hz: number, wave: number, ratio: number, modulation: number, attack: number, decay: number, sustain: number, release: number) {
  return { "filter.cutoffFrequencyHz": hz, "operatorA.waveformIndex": wave, "operatorB.detuneFactor": ratio,
    "operatorB.modulationFactorA": modulation, "envelopeMain.attackTimeNormalized": attack,
    "envelopeMain.decayTimeNormalized": decay, "envelopeMain.sustainFactor": sustain, "envelopeMain.releaseTimeNormalized": release };
}
type SoundRecipe = {
  id: string; name: string; character: string; styles: readonly string[]; base?: BasePatch["id"];
  role: BasePatch["role"]; provenance: string;
  device: { type: BasePatch["device"]["type"]; parameters: Record<string, number> };
  effects: ReadonlyArray<{ type: NativePart["effects"][number]["type"]; parameters: Record<string, number> }>;
};
export const referenceRecipes: readonly SoundRecipe[] = [...foundationRecipes,
  variation("lofi-keys", "smoke-tines", "Smoked tines", "Soft electric piano with a woody bite", ["neo-soul","r&b"], tone(1860,1,3,.21,.02,.51,.35,.25)),
  variation("lofi-keys", "worn-tape", "Tape keys", "Rolled-off triangle keys with a lingering tail", ["lo-fi","chill"], tone(1270,4,2,.08,.09,.46,.52,.42)),
  variation("house-stab", "clav-cut", "Clav cut", "A bright, percussive chord with a short release", ["funk","disco"], tone(5100,4,3,.47,0,.12,.08,.09)),
  variation("house-stab", "hollow-organ", "Hollow organ", "A round organ with a strong upper fifth", ["dub","afro house"], tone(2350,1,3,.16,.02,.23,.76,.13)),
  variation("warm-pad", "silk-pad", "Silk pad", "Muted sustained chords with a slow bloom", ["soul","liquid"], tone(1540,4,1.008,.09,.42,.45,.69,.54)),
  variation("string-swell", "film-strings", "Wide strings", "A slow bow with an octave shimmer", ["cinematic","ambient"], tone(3100,5,2,.08,.47,.52,.82,.62)),
  variation("held-bass", "reese-low", "Rolling Reese", "Low saw with a beating upper partial", ["dnb","jungle"], tone(510,5,1.013,.13,.02,.33,.83,.08)),
  variation("held-bass", "finger-low", "Finger bass", "Round plucked attack with a short body", ["r&b","soul"], tone(875,4,2,.18,0,.33,.32,.09)),
  variation("held-bass", "muted-low", "Muted octave", "Damped triangle bass with a tight octave", ["house","afro"], tone(685,4,2,.05,0,.21,.25,.08)),
  variation("legato-808", "slide-low", "Velvet slide", "A dark sliding sub with a softer edge", ["drill","trap"], { ...tone(770,1,2,.12,.01,.37,.88,.12), glideMs: 125 }),
  variation("soft-lead", "ember-reed", "Ember reed", "Soft triangle lead with a nasal overtone", ["soul","jazz"], tone(2400,4,3,.19,.07,.4,.62,.21)),
  variation("soft-lead", "high-arc", "Arc lead", "An airy saw that opens over sustained notes", ["liquid","trance"], tone(4600,5,2,.07,.11,.28,.61,.36)),
  variation("soft-lead", "low-brass", "Low brass", "A broad, gently swelling horn", ["cinematic","soul"], tone(1480,5,1.007,.11,.21,.34,.66,.23)),
  variation("glass-bell", "rain-bell", "Rain bell", "An off-harmonic bell with a soft decay", ["ambient","drill"], tone(2590,1,2.72,.28,0,.36,.06,.34)),
  variation("glass-bell", "wood-bell", "Wooden bell", "Short mallet notes with a hollow knock", ["afro house","marimba"], tone(2900,4,3,.17,0,.16,.03,.1)),
  variation("pluck-arp", "wire", "Wire pluck", "A high, metallic attack with a quick decay", ["garage","techno"], tone(5600,1,4,.46,0,.13,.06,.08)),
  variation("pluck-arp", "reed-pulse", "Reed pulse", "Rounded syncopated plucks", ["dub","funk"], tone(1960,4,2,.21,.025,.18,.16,.12)),
  variation("pluck-arp", "frost", "Frost", "A bright arpeggio with a trailing upper partial", ["cinematic","synthwave"], tone(3700,1,3.01,.24,.08,.27,.26,.38)),
  variation("dry-step-kit", "rim-kit", "Rim kit", "A short kick and a woody, tight snare", ["afro","minimal"], { "bassdrum.decay": .22, "snaredrum.tone": .86, "snaredrum.snappy": .14, "openHihat.decay": .17, "closedHihat.gain": .54, "openHihat.gain": .46 }),
  variation("punchy-step-kit", "break-kit", "Break kit", "A crisp snare and bright short hats", ["dnb","breakbeat"], { "bassdrum.decay": .29, "snaredrum.snappy": .89, "snaredrum.tone": .62, "openHihat.decay": .21, "snaredrum.gain": .63, "closedHihat.gain": .48, "openHihat.gain": .42 })
] as const;

const recipeGuidance: Record<(typeof foundationRecipes)[number]["id"], { register: string; articulation: string; usefulMotion: string; failureMode: string }> = {
  "legato-808": { register: "Low bass, roughly E1–E2", articulation: "Hold single roots; overlap a pickup into its answer to glide", usefulMotion: "Leave space after the kick, then slide once on a turnaround", failureMode: "Overlapping every attack blurs the rhythm" },
  "soft-glass": { register: "Middle register, roughly C4–C6", articulation: "Long notes with gaps; avoid stacking every beat", usefulMotion: "Bring the filter forward gradually only after a quiet opening", failureMode: "A long attack can blur fast chord changes" },
  "low-hollow": { register: "Low register, roughly C2–C4", articulation: "Short bass responses and held roots", usefulMotion: "Modest cutoff movement rather than a full-range sweep", failureMode: "Low cutoff can hide pitch definition" },
  "short-echo": { register: "Middle to upper lead register", articulation: "Short calls with deliberate rests", usefulMotion: "Increase echo send for a phrase ending", failureMode: "Repeated replies may crowd the next downbeat" },
  "rubber-pulse": { register: "Bass register, roughly C2–C4", articulation: "Syncopated notes with varied lengths", usefulMotion: "Open the filter on a later return", failureMode: "Very low notes or long sustains can muddy the groove" },
  "bright-stabs": { register: "Middle chord register", articulation: "Brief offbeat voicings with unplayed beats", usefulMotion: "A bounded filter rise over several phrases", failureMode: "Dense voicings plus chorus can mask the lead" },
  airline: { register: "Upper melodic register", articulation: "Spaced call and response", usefulMotion: "Bring in the shared reverb on selected phrases", failureMode: "Sustained high notes can dominate a sparse texture" },
  "dry-step-kit": { register: "Four mapped drum voices only", articulation: "On/off kick, snare and hats; do not claim velocity expression", usefulMotion: "Add/remove steps or a brief gap before an arrival", failureMode: "This is not a resolved Gakki drum kit or humanized performance" },
  "lofi-keys": { register: "Chords around C3–C5; voice 4 notes with 7ths or 9ths", articulation: "Comped or held chords; let notes overlap a little", usefulMotion: "Open the filter slightly for a later section; swing comping lightly", failureMode: "Low dense voicings get muddy under the saturation" },
  "warm-pad": { register: "Middle register, roughly C3–C5", articulation: "Long held chords that change with the harmony", usefulMotion: "Raise the filter or the reverb send across a build", failureMode: "The slow attack blurs quick chord changes" },
  "glass-bell": { register: "Upper register, roughly C5–C7", articulation: "Sparse single notes with space for the echo", usefulMotion: "Thin out or add echo toward an ending", failureMode: "Dense phrases turn the echo into clutter" },
  "held-bass": { register: "Low register, roughly E1–E3", articulation: "Long roots, ties across the bar and slow lines; the note lasts as written", usefulMotion: "Hold under a pad in an intro, then move with the chords", failureMode: "Busy sixteenth lines blur; use a plucked bass for those" },
  "sub-round": { register: "Low register, roughly E1–E3", articulation: "Roots and simple rhythms that lock with the kick", usefulMotion: "Hold back in an intro, enter at the first arrival", failureMode: "Fast lines above C3 lose the sub weight" },
  "dusty-bass": { register: "Bass register, roughly E1–C3", articulation: "Rounded notes with a little space between them", usefulMotion: "Add a pickup note before a section change", failureMode: "Drive plus long notes can smear the low end" },
  "pluck-arp": { register: "Middle to upper register", articulation: "Arpeggios or short rhythmic chords", usefulMotion: "Raise the echo mix or the cutoff in a build", failureMode: "Constant 16ths with echo can blur the groove" },
  "string-swell": { register: "Wide chords from about C3 upward", articulation: "Slow swells on chord changes", usefulMotion: "Let the swells arrive with the section changes", failureMode: "Too slow for short chords; keep changes at a bar or longer" },
  "soft-lead": { register: "Melodic register, roughly C4–C6", articulation: "Legato phrases with rests between them", usefulMotion: "Raise the echo mix at phrase ends", failureMode: "Continuous playing leaves no room for other parts" },
  "house-stab": { register: "Middle chord register", articulation: "Short off-beat chord hits", usefulMotion: "Open the filter over a build; drop out before a return", failureMode: "Stabs on every 8th crowd the hats" },
  "drifting-haze": { register: "Low-middle to middle register", articulation: "Long held notes or soft clusters", usefulMotion: "Let it fade in under a section and out at the end", failureMode: "Too loud, it washes out the melody" },
  "punchy-step-kit": { register: "Four mapped drum voices only", articulation: "On/off steps at one fixed velocity; vary density, not dynamics", usefulMotion: "Change the pattern between sections; drop the kick for a break", failureMode: "Still fixed velocity and straight timing; a Gakki kit is better for swing" }
};

// The preview synth takes Hz. Nexus HeisenbergFilter.cutoffFrequencyHz instead
// stores linear knob travel across 6.897131 octaves (see the SDK descriptor).
// Invert its displayed frequency, saturating bright patches at fully open.
// Only convert our own authored tones, never raw edits, presets or automation.
export function heisenbergCutoff(hz: number) {
  const travel = Math.log2(hz / (261.625565301 / 8)) / 6.897131;
  return Math.round(33 + (22050 - 33) * Math.min(1, Math.max(0, travel)));
}

export const nativePresetRecipes: readonly SoundRecipe[] = referenceRecipes.map(recipe => {
  const { device } = recipe;
  const hz = device.parameters["filter.cutoffFrequencyHz"];
  if (device.type !== "heisenberg" || hz === undefined) return recipe;
  return { ...recipe, device: { ...device, parameters: { ...device.parameters, "filter.cutoffFrequencyHz": heisenbergCutoff(hz) } } };
});

// v4 had calibrated static patches and the original performance curves.
export type SoundPalette = "reference" | "studio-v4" | "studio";
export function recipePatch(id: string, palette: SoundPalette) {
  const recipe = (palette === "reference" ? referenceRecipes : nativePresetRecipes).find(item => item.id === id);
  if (!recipe) throw new Error("Unknown local sound recipe; search resources first");
  return recipe;
}

function recipeEvidence(recipe: (typeof nativePresetRecipes)[number]) {
  return { version: NATIVE_RECIPE_VERSION, configurationHash: canonicalHash({ version: NATIVE_RECIPE_VERSION, device: recipe.device, effects: recipe.effects }), usageTerms: "Original Pocket Producer parameter settings; Audiotool device/use terms still apply", auditionStatus: "unheard" as const, guidance: recipeGuidance[recipe.base ?? recipe.id as BasePatch["id"]] };
}

const localRecipeByPatch = new Map([...referenceRecipes, ...nativePresetRecipes].map(recipe => [
  canonicalHash([recipe.device.type, recipe.device.parameters, recipe.effects]), recipe.id
]));

/** Exact base patch and serial chain, independent of effect IDs or subsequent automation. */
export function matchingLocalRecipe(part: Pick<NativePart, "device" | "effects">) {
  if (part.device.preset) return undefined;
  return localRecipeByPatch.get(canonicalHash([
    part.device.type, part.device.parameters, part.effects.map(({ type, parameters }) => ({ type, parameters }))
  ]));
}

export function readNativeRecipe(id: string) {
  const recipe = recipePatch(id, "studio");
  return { ...recipe, ...recipeEvidence(recipe), verified: "canonical-to-offline-Nexus mapping only", heard: false, applyWith: "Name it as a scene part's recipe, or use applyRecipe in a sound or batch edit; it sets the device and adds the effect chain. Adapt to the brief and inspect the mapped result" };
}

export function searchNativeResources(query: string, sources: Array<{ assetId: string; name?: string; assetHash: string; durationSeconds: number; rights: string; profile?: NativeSourceProfile }>) {
  const normalized = query.trim().toLowerCase();
  const terms = [...new Set(normalized.match(/[a-z0-9]+/g) ?? [])].filter((term) => !["a", "the", "for", "with", "and", "sound", "sounds", "synth"].includes(term));
  const score = (text: string) => { const haystack = text.toLowerCase(); return (normalized && haystack.includes(normalized) ? 10 : 0) + terms.filter((term) => haystack.includes(term)).length; };
  const recipes = nativePresetRecipes.map((value) => ({ value, score: score(`${value.name} ${value.id} ${value.character} ${value.role} ${value.device.type} ${value.styles.join(" ")}`) })).filter((item) => !terms.length || item.score > 0).sort((a, b) => b.score - a.score || a.value.id.localeCompare(b.value.id)).slice(0, 6);
  return {
    ownedSamples: sources.filter((value) => !normalized || `${value.name ?? ""} ${value.assetId}`.toLowerCase().includes(normalized)).slice(0, 16).map((value) => ({ ...value, provenance: "selected owned source", state: "local-ready/remote-unverified" as const })),
    presetRecipes: recipes.map(({ value }) => ({ ...value, ...recipeEvidence(value), heard: false })),
    guidance: recipes.length ? "Choose one relevant recipe, adapt its mapped settings and construct. Recipes are not heard evidence." : "No matching local recipe. Try bass, harmony, lead or drums; built-in devices remain available.",
    remoteLibrary: "not queried; an Audiotool catalogue result is not an owned or selected source"
  };
}
