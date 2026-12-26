import { words } from "../domain/words.js";

// Pitches refer to the supported GM/Beatbox8 mappings, never arbitrary sample lanes.
const voices: Record<string, number[]> = {
  kick: [35, 36], snare: [38, 40], hat: [42, 44, 46], "closed hat": [42], "pedal hat": [44], "open hat": [46],
  clap: [39], tom: [41, 43, 45, 47, 48, 50], cymbal: [49, 51, 52, 53, 55, 57, 59],
  ride: [51, 53, 59], crash: [49, 57], rimshot: [37], shaker: [70, 82]
};

/** Read the named objects of a keep instruction. "In the kit" describes
 * their location. "Keep the whole kit, including the kick" names the kit. */
export function keptDrumPitches(quote: string): number[] | undefined {
  const subject = words(quote).join(" ").replace(/^(?:(?:keep|preserve|leave|retain|protect|lock) )/, "")
    .replace(/\b(?:kick|bass) drums?\b/g, "kick").replace(/\bsnare drums?\b/g, "snare").replace(/\bhi ?hats?\b/g, "hat");
  const pitches = new Set<number>();
  // Coordinated keeps can name a melodic part first. Only skip explicit
  // non-kit nouns, so a whole-kit request still protects the entire track.
  let rest = subject.replace(/^(?:(?:the )?(?:slide|sliding 808|808|bass|bassline|lead|melody|chords|piano|pads?|hook) (?:and|plus) )+/, "");
  while (rest) {
    const match = /^(?:(?:the|both|all|its|my|our|these|those|original|existing|current) )*((?:(?:closed|pedal|open) )?hat|kick|snare|clap|tom|cymbal|ride|crash|rimshot|shaker)(?:es|s)?\b */.exec(rest);
    if (!match) break;
    for (const pitch of voices[match[1]!]!) pitches.add(pitch);
    rest = rest.slice(match[0].length).replace(/^(?:and|plus) /, "");
  }
  // A list that also explicitly names the whole kit still requests a full keep.
  if (/^(?:the )?(?:(?:whole|entire|full) )?(?:drums|kit|percussion|backing)\b/.test(rest)) return;
  return pitches.size ? [...pitches].sort((a, b) => a - b) : undefined;
}
