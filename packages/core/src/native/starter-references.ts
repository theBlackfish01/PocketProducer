import { studioReferences } from "./studio-scores.js";
import { sceneOperations } from "./construction-tools.js";
import { applyNativeOperations, type NativeDocument } from "./model.js";
import { seedNativeDocument } from "./seed.js";
import type { Starter } from "./starters.js";
import { arrangementTemplates, calibratedTemplates, newArrangementTemplates, performanceTemplates, revisedArrangementTemplates, type OriginalFamilyId } from "./template-catalog.js";
import { developTheme } from "./phrase-editions.js";
import { recipePatch, type SoundPalette } from "./resources.js";
import { isCharacterEffect, starterMix, starterPalette } from "./starter-mix.js";

// Original reference melodies. The producer can load their notes without copying them into its prompt.
// Positions and lengths are in quarter notes, including the waltz.
type Event = [beat: number, length: number, pitch: number, velocity: number];
type Statement = { id: string; name: string; bars: number; at: number[]; events: Event[]; parent?: string; part?: string };
export type Reference<Id extends Starter["id"] = Starter["id"]> = {
  id: Id; projectKey?: string; title: string; direction: string; bpm: number; beats: number;
  chords: string[]; landing: string; sections: [name: string, bars: number, energy: Starter["arc"][number], intent: string][];
  statements: Statement[]; countervoice?: { name: string; recipe: string };
  sustain?: { name: string; recipe: string; gain: number };
};

export const originalStarterReferences: Reference<OriginalFamilyId>[] = [
  {
    id: "french-house-v1", title: "Mercury Arcade", bpm: 118, beats: 4,
    direction: "A clipped D-Dorian disco groove. A rising three-note pickup keeps interrupting the bass, disappears in the tunnel, then returns an octave higher over a second plucked voice.",
    chords: ["Dm9", "G13", "Fmaj7", "Am7"], landing: "Dm9",
    sections: [
      ["Shutters", 4, "open", "Let one unaccompanied pickup peek through the filtered stabs."],
      ["Arcade floor", 8, "pocket", "Alternate the skipping call with a low reply. Keep the first downbeat open."],
      ["Underpass", 4, "break", "Pull the kick and bass away. Stretch the pickup into a single hanging question."],
      ["Neon return", 6, "lift", "Bright octave answer on top. Short plucks occupy its rests."],
      ["Last token", 2, "close", "Bring the melody down to D and leave the final chord ringing."]
    ],
    countervoice: { name: "Token pluck", recipe: "pluck-arp" },
    statements: [
      { id: "coin", name: "Three coins", bars: 2, at: [2, 4, 8, 16], events: [[.75, .2, 69, .81], [1.25, .2, 72, .65], [1.75, .62, 74, .88], [3.5, .32, 72, .64], [4.75, .45, 71, .76], [5.5, .7, 69, .68], [7, .38, 67, .69]] },
      { id: "change", parent: "coin", name: "Change returned", bars: 2, at: [6, 10], events: [[.75, .2, 69, .79], [1.25, .2, 72, .68], [1.75, .65, 76, .82], [3, .38, 74, .72], [4.5, .8, 72, .73], [6.25, .35, 69, .63], [7.5, .25, 67, .59]] },
      { id: "tunnel", parent: "coin", name: "Signal through glass", bars: 2, at: [14], events: [[.75, .36, 69, .51], [1.75, 1.85, 74, .57], [6, .85, 71, .51]] },
      { id: "ceiling", parent: "coin", name: "Up an octave", bars: 2, at: [18, 20], events: [[.75, .2, 81, .75], [1.25, .2, 84, .67], [1.75, .9, 86, .82], [3.5, .3, 81, .66], [4.75, .4, 79, .74], [5.5, .68, 76, .72], [7, .45, 74, .68]] },
      { id: "tokens", part: "answer", name: "In the gaps", bars: 2, at: [16, 18, 20], events: [[.25, .16, 62, .61], [2.75, .16, 65, .53], [3.25, .17, 69, .65], [4.25, .16, 67, .56], [6.5, .18, 71, .58]] },
      { id: "last", parent: "coin", name: "Pocket change", bars: 2, at: [22], events: [[.75, .38, 69, .70], [1.75, .88, 65, .65], [3.5, .28, 64, .52], [4, 2.8, 62, .72]] }
    ]
  },
  {
    id: "broken-beat-v1", title: "Last Table", bpm: 86, beats: 4,
    direction: "An after-hours broken beat in E-flat. Put the bass on the front of the beat and let the keys answer late. A little falling tine melody leaves room for a second voice to finish its sentences.",
    chords: ["Ebmaj9", "Cm9", "Fm9", "Bb13"], landing: "Eb6/9",
    sections: [
      ["Chairs up", 2, "open", "Introduce the falling tine figure softly."],
      ["Back booth", 6, "pocket", "Let uneven kick gaps and behind-the-beat keys trade space."],
      ["Streetlight", 4, "break", "Hang a fragment over the empty bass register."],
      ["One more", 6, "lift", "Answer the original phrase from the left with a second voice."],
      ["Lights out", 2, "close", "Land on the tonic sixth/ninth without the kit."]
    ],
    countervoice: { name: "Left-hand reply", recipe: "soft-lead" },
    statements: [
      { id: "tine", name: "Falling thirds", bars: 2, at: [0, 4, 12, 16], events: [[.5625, .68, 79, .74], [1.625, .32, 75, .57], [2.5625, 1.18, 72, .71], [4.625, .48, 75, .67], [5.5625, .28, 74, .54], [6.125, 1.18, 70, .69]] },
      { id: "booth", parent: "tine", name: "Over the turnaround", bars: 2, at: [2, 6, 14], events: [[.5625, .68, 77, .73], [1.625, .32, 72, .55], [2.5625, 1.24, 68, .65], [4.625, .48, 74, .68], [5.5625, .28, 72, .54], [6.125, .9, 68, .63], [7.625, .22, 70, .49]] },
      { id: "window", parent: "tine", name: "Across the window", bars: 2, at: [10], events: [[1.625, 1.4, 72, .54], [4.625, 1.9, 74, .56]] },
      { id: "whisper", part: "answer", name: "Answer from the left", bars: 2, at: [12, 16], events: [[3.8125, .22, 63, .62], [4.0625, .32, 67, .55], [7.5625, .32, 63, .58]] },
      { id: "lights", parent: "tine", name: "Leave the ninth", bars: 2, at: [18], events: [[.5625, .64, 77, .69], [1.625, .33, 72, .57], [2.5625, .92, 68, .62], [4.0625, 2.5, 67, .65]] }
    ]
  },
  {
    id: "chamber-waltz-v1", title: "The Paper Observatory", bpm: 76, beats: 3,
    direction: "A drumless miniature in three. The glass melody measures a small staircase above strings, turns back on itself, then leaves its final note suspended above an A-minor chord.",
    chords: ["Amadd9", "Fmaj7", "C/G", "Esus4"], landing: "Amadd9",
    sections: [
      ["Fold", 4, "open", "A glass pickup appears out of a slowly opening string chord."],
      ["Stairs", 6, "pocket", "A four-note staircase alternates with its descending reflection."],
      ["Lens", 2, "break", "Take away the bass and allow one isolated high tone."],
      ["Constellation", 6, "lift", "Reach a higher summit before giving the figure back to its first register."],
      ["Paper sky", 2, "close", "Hold the fifth while the bass settles on A."]
    ],
    statements: [
      { id: "stair", name: "Four paper steps", bars: 2, at: [2, 4, 8, 16], events: [[.5, .65, 69, .60], [1.75, .78, 72, .66], [3, 1.2, 76, .73], [4.75, .8, 77, .64]] },
      { id: "mirror", parent: "stair", name: "Reflection", bars: 2, at: [6, 14], events: [[.5, .8, 79, .69], [1.75, .82, 76, .63], [3, 1.18, 74, .66], [4.75, .88, 71, .59]] },
      { id: "pin", parent: "stair", name: "One pin of light", bars: 2, at: [10], events: [[2.5, 2.3, 76, .52]] },
      { id: "zenith", parent: "stair", name: "Zenith", bars: 2, at: [12], events: [[.5, .66, 76, .65], [1.75, .78, 79, .69], [3, 1.48, 81, .76], [5, .63, 77, .62]] },
      { id: "settle", parent: "stair", name: "Paper sky", bars: 2, at: [18], events: [[.5, .67, 72, .64], [1.75, .82, 71, .58], [3, 2.6, 76, .64]] }
    ]
  },
  {
    id: "synthwave-v1", title: "Violet Overpass", bpm: 104, beats: 4,
    direction: "A night drive in F-sharp minor. A low eighth-note motor keeps running under a broad lead. Let it coast during the break, then answer the opening higher with a little arpeggio between its phrases.",
    chords: ["F#m9", "Dmaj7", "Aadd9", "E6"], landing: "F#m9",
    sections: [
      ["On-ramp", 2, "open", "Bring the call in before the bass motor catches."],
      ["Cruise", 6, "pocket", "Let the low eighths carry two alternating phrases."],
      ["Underpass", 4, "break", "Open a long gap beneath a descending echo."],
      ["Passing lights", 6, "lift", "Take the lead higher and answer its held notes with short plucks."],
      ["Daybreak", 2, "close", "Bring the answering voice back to F-sharp and hold the ninth underneath."]
    ],
    countervoice: { name: "Dash lights", recipe: "pluck-arp" },
    statements: [
      { id: "headlight", name: "Headlight call", bars: 2, at: [0, 4, 12], events: [[.5,.38,69,.70],[1,.65,73,.77],[2,1.4,76,.80],[3.75,.22,73,.57],[4.5,1.2,69,.73],[6,1.4,66,.65]] },
      { id: "merge", parent: "headlight", name: "Merge left", bars: 2, at: [2, 6], events: [[.5,.38,69,.72],[1,.72,73,.75],[2,1.25,76,.77],[3.5,.36,78,.67],[4.75,.62,76,.70],[5.75,1.6,71,.68]] },
      { id: "coast", parent: "headlight", name: "Coasting", bars: 2, at: [10], events: [[1,1.8,76,.49],[4.5,1.4,71,.49],[6.5,.75,68,.42]] },
      { id: "passing", parent: "headlight", name: "Passing lights", bars: 2, at: [14, 16], events: [[.5,.38,81,.72],[1,.68,85,.78],[2,1.45,83,.77],[4.25,.4,80,.64],[5,.70,78,.66],[6,1.65,76,.71]] },
      { id: "dash", part: "answer", name: "Dashboard flicker", bars: 2, at: [12, 14, 16], events: [[3.5,.15,61,.55],[3.75,.16,66,.50],[4,.2,69,.59],[7.5,.16,64,.56],[7.75,.16,68,.49]] },
      { id: "home", parent: "headlight", name: "Home stretch", bars: 2, at: [18], events: [[.5,.4,73,.65],[1.25,.6,71,.60],[2.5,1.1,69,.56],[4,2.8,66,.65]] }
    ]
  },
  {
    id: "bossa-nova-v1", title: "Patio Radio", bpm: 112, beats: 4,
    direction: "A small bossa in D. Keep the plucked chords nimble against the bass on one and three. Let the lead start just before the bar turns, leave a little silence, and answer the question lower.",
    chords: ["Dmaj9", "Bm7", "Em9", "A13"], landing: "D6/9",
    sections: [
      ["Open window", 2, "open", "Let the lead hang across the bar line."],
      ["Conversation", 4, "pocket", "Trade an upward question with a falling answer."],
      ["Breeze", 2, "break", "Give the bass a rest while one brief phrase floats above."],
      ["Across the patio", 6, "lift", "Move the melody up, then bring its answer back down over the offbeats."],
      ["Sign-off", 2, "close", "Anticipate the last chord, then let the tonic settle."]
    ],
    statements: [
      { id: "question", name: "Open question", bars: 2, at: [0, 4, 8], events: [[.75,.43,66,.66],[1.5,.45,69,.69],[2.25,.84,71,.72],[3.75,.86,73,.75],[5.25,.45,71,.61],[6,.84,69,.66]] },
      { id: "reply", parent: "question", name: "A lower reply", bars: 2, at: [2, 10], events: [[.75,.44,67,.67],[1.5,.50,71,.69],[2.5,.92,74,.74],[3.75,.9,73,.69],[5.25,.40,69,.63],[6,1.12,66,.64]] },
      { id: "breeze", parent: "question", name: "Across the sill", bars: 2, at: [6], events: [[2.25,1.1,71,.52],[3.75,1.25,69,.55],[6.25,.46,64,.45]] },
      { id: "upstairs", parent: "question", name: "Upstairs reply", bars: 2, at: [12], events: [[.75,.43,74,.66],[1.5,.45,78,.72],[2.25,.84,76,.74],[3.75,.92,73,.68],[5,.45,71,.63],[5.75,.55,69,.60],[6.75,.65,66,.64]] },
      { id: "goodnight", parent: "question", name: "Last word", bars: 2, at: [14], events: [[.75,.66,67,.61],[2,.64,69,.63],[3.5,.42,66,.52],[3.95,2.75,62,.64]] }
    ]
  },
  {
    id: "tidal-ambient-v1", title: "Tide Almanac", bpm: 66, beats: 4,
    direction: "A drumless coastal miniature in D. Let each chord arrive a note at a time, with a barely moving bass. A high bell gives two short signals and one long one, then leaves a whole stretch of water empty.",
    chords: ["Dadd9", "Asus4", "Bm7", "Gmaj7"], landing: "Dadd9",
    sections: [
      ["Low water", 2, "open", "Introduce three bell tones over a slowly opening chord."],
      ["Incoming", 4, "pocket", "Let the bell climb while the bass moves once per bar."],
      ["Slack tide", 4, "break", "Drop the bass, leave two bars of space, then hold one high signal."],
      ["High water", 4, "lift", "Broaden the answer and let it descend through the chord."],
      ["Soundings", 2, "close", "Return to the opening register and let the final D fade."]
    ],
    statements: [
      { id: "beacon", name: "Two short, one long", bars: 2, at: [0, 4], events: [[.75,.42,76,.59],[1.75,.51,78,.48],[3.5,2.5,81,.65],[6.75,.62,76,.43]] },
      { id: "current", parent: "beacon", name: "Incoming current", bars: 2, at: [2], events: [[.75,.48,74,.58],[1.75,.60,78,.54],[3.5,2.4,83,.62],[6.5,.87,81,.47]] },
      { id: "far", parent: "beacon", name: "Distant signal", bars: 2, at: [8], events: [[2.5,3.25,81,.43]] },
      { id: "crest", parent: "beacon", name: "Crest and answer", bars: 2, at: [10, 12], events: [[.75,.52,83,.65],[1.75,.67,81,.54],[3.25,1.6,78,.63],[5,.78,76,.50],[6.5,1,74,.57]] },
      { id: "ebb", parent: "beacon", name: "Last sounding", bars: 2, at: [14], events: [[.75,.66,78,.54],[2,.70,76,.47],[4,3.1,74,.56]] }
    ]
  }
];

// Returning calls keep their original families. The new takes replace only
// the named player's statement at those bars, leaving room for a real reply.
const performances: Record<OriginalFamilyId, Pick<Reference, "chords" | "statements" | "countervoice">> = {
  "french-house-v1": {
    chords: ["Dm9","G13","Fmaj7","Am7","Dm9","G13","Em7","A7sus4"],
    statements: [
      { id: "one-coin", parent: "coin", name: "Coin in the slot", bars: 2, at: [0], events: [[.72,.19,69,.59],[1.24,.18,72,.50],[1.77,.45,74,.74],[7.50,.17,67,.46]] },
      { id: "cutaway", parent: "coin", name: "Stop, catch the pickup", bars: 2, at: [20], events: [[.73,.18,81,.84],[1.24,.20,84,.68],[1.76,.73,86,.92],[3.46,.18,81,.63],[3.74,.18,79,.59],[4,.90,76,.79],[6.5,.19,72,.56],[6.78,.26,74,.72]] },
      { id: "change-drawer", part: "answer", parent: "tokens", name: "Pluck between the stabs", bars: 2, at: [18,20], events: [[.21,.15,62,.60],[2.72,.18,69,.66],[3.04,.15,65,.48],[4.98,.18,67,.62],[5.45,.28,71,.55],[7.23,.14,69,.50]] }
    ]
  },
  "broken-beat-v1": {
    chords: ["Ebmaj9","Cm9","Fm9","Bb13","Abmaj9","Gm7","Fm9","Bb7sus4"],
    statements: [
      { id: "last-call", parent: "tine", name: "Last call, behind the snare", bars: 2, at: [14], events: [[.61,.48,77,.72],[1.67,.22,72,.53],[2.57,1.26,68,.77],[4.64,.49,74,.63],[5.53,.21,72,.45],[6.08,.59,70,.68],[7.31,.17,65,.47],[7.59,.24,68,.57]] },
      { id: "pass-it", parent: "tine", name: "Pass the last two notes", bars: 2, at: [16], events: [[.56,.69,79,.78],[1.63,.31,75,.58],[2.59,1.08,72,.72],[4.65,.46,75,.66]] },
      { id: "booth-answer", part: "answer", parent: "whisper", name: "Finish the sentence", bars: 2, at: [16], events: [[3.78,.20,63,.54],[5.55,.40,67,.71],[6.13,.88,63,.69],[7.48,.31,62,.49]] }
    ]
  },
  "chamber-waltz-v1": {
    chords: ["Amadd9","Fmaj7","C/G","Esus4","Am","Dm9","Fmaj7","E7"],
    countervoice: { name: "Desk viola", recipe: "string-swell" },
    statements: [
      { id: "hinge", part: "answer", name: "Inner string answers", bars: 2, at: [4,8], events: [[2.30,.55,64,.49],[3.16,1.13,65,.61],[4.63,.94,62,.50]] },
      { id: "inner-stair", part: "answer", parent: "hinge", name: "The staircase in the viola", bars: 2, at: [14], events: [[.47,.71,57,.66],[1.72,.83,60,.72],[3.02,1.29,64,.78],[4.77,.90,65,.66]] },
      { id: "roof", parent: "stair", name: "Glass holds above the viola", bars: 2, at: [14], events: [[0,2.28,81,.70],[3.04,1.71,79,.61],[5.12,.52,76,.51]] },
      { id: "folded", parent: "stair", name: "Fold down to the fifth", bars: 2, at: [18], events: [[.48,.74,72,.62],[1.72,.62,71,.54],[2.69,.20,74,.45],[3.07,2.65,76,.60]] }
    ]
  },
  "synthwave-v1": {
    chords: ["F#m9","Dmaj7","Aadd9","E6","Bm7","Dmaj7","Eadd9","C#7sus4"],
    statements: [
      { id: "tach", part: "answer", name: "Motor catches before the return", bars: 2, at: [10], events: [[4.5,.20,64,.38],[5,.22,68,.44],[5.5,.19,71,.49],[6,.21,73,.54],[6.5,.18,76,.61],[7,.24,80,.68]] },
      { id: "passing-gear", part: "answer", parent: "dash", name: "Passing gear", bars: 2, at: [14,16], events: [[.25,.18,61,.57],[.76,.17,66,.51],[1.25,.21,69,.65],[2.75,.19,73,.59],[3.26,.18,69,.49],[4.27,.22,64,.57],[5.75,.18,68,.60],[6.24,.20,71,.65],[7.26,.18,68,.49]] },
      { id: "wide-turn", parent: "headlight", name: "Wide turn into daylight", bars: 2, at: [16], events: [[.47,.37,81,.77],[1,.68,85,.81],[2.02,1.46,88,.88],[4.02,.71,85,.70],[5,.65,81,.72],[6.03,.55,78,.62],[6.96,.44,76,.55]] }
    ]
  },
  "bossa-nova-v1": {
    chords: ["Dmaj9","Bm7","Em9","A13","F#m7","B7b9","Em9","A13"],
    countervoice: { name: "Thumb-picked reply", recipe: "pluck-arp" },
    statements: [
      { id: "patio-gap", parent: "question", name: "Leave a chair for the guitar", bars: 2, at: [8], events: [[.72,.39,66,.64],[1.48,.46,69,.71],[2.21,.81,71,.77],[3.72,1.03,73,.73]] },
      { id: "thumb", part: "answer", name: "Thumb-picked reply", bars: 2, at: [8,12], events: [[5.21,.33,62,.62],[5.75,.22,66,.52],[6.02,.72,64,.67],[7.45,.30,61,.48]] },
      { id: "under-the-vine", parent: "question", name: "A reply below the question", bars: 2, at: [10], events: [[.72,.45,64,.63],[1.49,.42,67,.68],[2.47,.82,69,.66],[3.72,.81,67,.69],[5.26,.37,64,.57],[6.02,1.18,61,.59]] }
    ]
  },
  "tidal-ambient-v1": {
    chords: ["Dadd9","Asus4","Bm7","Gmaj7","D/F#","Em7","Gmaj7","Asus4"],
    countervoice: { name: "Low horizon", recipe: "airline" },
    statements: [
      { id: "sounding-line", part: "answer", name: "A low answering breath", bars: 2, at: [10], events: [[2.82,1.37,59,.48],[4.46,2.40,62,.61]] },
      { id: "near-shore", part: "answer", parent: "sounding-line", name: "Sounding the shore", bars: 2, at: [12], events: [[.62,1.54,62,.58],[2.61,1.92,66,.63],[5.20,2.16,64,.52]] },
      { id: "last-crest", parent: "beacon", name: "One long light", bars: 2, at: [12], events: [[.71,.53,83,.66],[1.79,.70,81,.57],[3.34,2.52,78,.71],[7.12,.52,76,.42]] }
    ]
  }
};

const revisedReferences = revisedArrangementTemplates.map(template => {
  const original = originalStarterReferences.find(ref => ref.id === template.foundationId)!;
  const take = performances[template.foundationId];
  const statements = original.statements.map(s => ({ ...s, at: s.at.filter(bar =>
    !take.statements.some(next => next.part === s.part && next.at.includes(bar))) }));
  // Some parents supply a phrase family even when their placements were replaced.
  return { ...original, ...take, id: template.id, statements: [...statements, ...take.statements] };
});

const newReferences = [
  {
    ...newArrangementTemplates[0],
    direction: "A clipped three-note pluck signals across a two-step groove in F minor. The bass answers in the spaces. Cut the floor away before the signal comes back in a higher register.",
    chords: ["Fm9","Dbmaj7","Abmaj7","Eb6","Fm7","Bbm9","Dbmaj7","C7"], landing: "Fm9",
    sections: [
      ["Pilot light",2,"open","Introduce the signal alone over clipped chords."],
      ["Crossing",6,"pocket","Set the short high call against a skipping low reply."],
      ["Power cut",4,"break","Take out the low end and stretch the last signal."],
      ["Both lines",6,"lift","Pass the pickup to the keys as the two-step returns."],
      ["Last train",2,"close","Land on F and leave the last beat clear."]
    ],
    countervoice: { name: "Platform tines", recipe: "lofi-keys" },
    statements: [
      { id:"signal", name:"Three flashes", bars:2, at:[0,2,6,12], events:[[.57,.21,72,.76],[1.31,.15,75,.61],[1.61,.55,77,.85],[3.55,.19,72,.58],[4.57,.31,68,.75],[5.60,.58,65,.65],[7.31,.15,68,.52]] },
      { id:"crossing", parent:"signal", name:"Crossing answer", bars:2, at:[4], events:[[.58,.20,72,.68],[1.33,.17,75,.57],[1.61,.71,79,.80],[3.57,.26,75,.62],[4.60,.33,72,.62],[6.03,.85,70,.73]] },
      { id:"outage", parent:"signal", name:"Single lamp", bars:2, at:[9], events:[[1.58,1.50,77,.55],[5.55,.82,75,.48]] },
      { id:"high-line", parent:"signal", name:"High line", bars:2, at:[14,16], events:[[.58,.19,84,.84],[1.32,.16,82,.71],[1.61,.75,80,.85],[3.60,.17,77,.56],[4.58,.37,75,.72],[5.58,.92,72,.69]] },
      { id:"platform", part:"answer", name:"Below the signal", bars:2, at:[4,12,16], events:[[2.55,.32,65,.62],[3.04,.19,68,.52],[6.32,.35,63,.56],[7.01,.41,65,.68]] },
      { id:"last", parent:"signal", name:"Last train", bars:2, at:[18], events:[[.58,.24,72,.72],[1.32,.18,68,.62],[1.61,.80,67,.67],[4,2.72,65,.61]] }
    ]
  },
  {
    ...newArrangementTemplates[1],
    direction: "A slow one-drop dub in G minor. Leave the first beat open on the kit, clip the organ chords short, and let a second player throw the reed phrase back from across the room.",
    chords: ["Gm9","Cm7","Gm7","D7","Ebmaj7","Cm9","D7sus4","D7"], landing: "Gm9",
    sections: [
      ["Sound check",2,"open","Pose the reed call with air after it."],
      ["Courtyard",4,"pocket","Keep the kick and rim together on beat three."],
      ["Echo chamber",2,"break","Let the echo play where the reed falls silent."],
      ["Full stack",6,"lift","Bring the low line back under a wider descending call."],
      ["Lights low",2,"close","Hand the last G to the bass."]
    ],
    countervoice: { name: "Tape reply", recipe: "short-echo" },
    statements: [
      { id:"lantern", name:"Three lanterns", bars:2, at:[0,2,8], events:[[.48,.92,67,.76],[1.85,.30,70,.61],[2.48,.97,74,.80],[4.52,.60,72,.65],[5.50,1.10,70,.71]] },
      { id:"turn", parent:"lantern", name:"Turn into the yard", bars:2, at:[4], events:[[.46,.95,67,.74],[1.86,.34,70,.61],[2.51,.98,75,.79],[4.50,.52,74,.67],[5.51,1.18,72,.64]] },
      { id:"echo", part:"answer", name:"Tape shadows", bars:2, at:[2,6,8,12], events:[[3.32,.43,74,.55],[4.06,.32,74,.40],[6.87,.35,70,.49],[7.63,.19,70,.31]] },
      { id:"full-stack", parent:"lantern", name:"Over the wall", bars:2, at:[10,12], events:[[.50,1.18,79,.79],[1.98,.36,77,.63],[2.58,.96,74,.75],[4.51,.65,72,.69],[5.58,.56,70,.60],[6.53,.86,67,.66]] },
      { id:"last-light", parent:"lantern", name:"Last light", bars:2, at:[14], events:[[.5,1.10,72,.67],[2.47,.87,69,.57],[4,2.90,67,.66]] }
    ]
  },
  {
    ...newArrangementTemplates[2],
    direction: "Half-time trap in G minor. Start with a bell, a pocket of silence and two dry hat taps. Let the low 808 answer the kick. Strip back to one suspended phrase, then bring the hook back higher with a bass slide underneath.",
    chords: ["Gm", "Ebmaj7", "Gm", "Fadd9", "Cm7", "Eb", "Gm/D", "Dsus4"], landing: "Gm",
    sections: [
      ["Still air", 2, "open", "State the bell hook before the kick arrives."],
      ["Drop", 6, "pocket", "Let the snare sit on three. The bass answers the kick, with a slide at the tail of the phrase."],
      ["Suspended", 4, "break", "Take out the bass. Let one bell ring, then make space for the pickup."],
      ["Counterweight", 6, "lift", "Return the hook higher. Trade its last two notes with a lower pluck."],
      ["Settle", 2, "close", "Thin the kit, then release the bass under the final G."]
    ],
    countervoice: { name: "Low reply", recipe: "pluck-arp" },
    statements: [
      { id: "weight", name: "Hang and fall", bars: 2, at: [0, 2, 6, 12],
        events: [[.75,.22,74,.77],[1.5,.20,77,.63],[1.875,1.13,79,.84],[4.75,.26,74,.68],[5.5,.78,70,.73],[7.25,.20,67,.50]] },
      { id: "catch", parent: "weight", name: "Catch the upbeat", bars: 2, at: [4],
        events: [[.75,.22,74,.72],[1.5,.16,77,.65],[1.875,.88,79,.81],[3.75,.18,82,.51],[4.75,.42,79,.66],[6,1.12,77,.70]] },
      { id: "hang", parent: "weight", name: "Suspended fifth", bars: 2, at: [9],
        events: [[1.875,2.5,74,.56],[5.5,1.5,70,.46]] },
      { id: "high-wire", parent: "weight", name: "Above the drop", bars: 2, at: [14, 16],
        events: [[.75,.22,79,.82],[1.5,.20,82,.64],[1.875,1.33,86,.85],[4.75,.30,84,.73],[5.5,.58,82,.66]] },
      { id: "reply", part: "answer", name: "Under the bell", bars: 2, at: [12, 14, 16],
        events: [[3.25,.26,62,.64],[3.75,.17,67,.49],[6.25,.32,65,.57],[7,.28,62,.55]] },
      { id: "ground", parent: "weight", name: "Back to ground", bars: 2, at: [18],
        events: [[.75,.26,74,.68],[1.5,.20,70,.58],[1.875,.95,69,.63],[4,2.70,67,.67]] }
    ]
  }
] satisfies Reference[];
const earlyReferences = [...revisedReferences, ...newReferences];

// One harmony per bar. A twelve-bar rotation puts the returning motif back on
// its home chord after the four-bar break in the twenty-bar arrangements.
// The final downbeat is always the reference's landing, outside the loop.
const progressions: Record<(typeof performanceTemplates)[number]["id"], string[]> = {
  "french-house-v3": ["Dm9","G9","Dm7","G9/F", "Dm9","G9","Fmaj7","Am7", "Dm9","G9","Bbmaj7","A7sus4"],
  "broken-beat-v3": ["Eb6/9","Cm9","Fm9","Bb9", "Ebmaj7/G","Cm9","Fm9","Bb7", "Abmaj7","Gm7","Fm9","Bb7"],
  "chamber-waltz-v3": ["Amadd9","Fmaj7","Am","Dm9", "Am","Fmaj7","Cmaj7","E7", "Am","Fmaj7","Dm9","E7"],
  "synthwave-v3": ["F#m7","Dmaj7","Aadd9","E6", "F#m9","Dmaj7","Bm9","C#7sus4", "Bm7","Dmaj7","A/E","E6"],
  "bossa-nova-v3": ["Dmaj9","Bm9","Em9","A6", "Dmaj7","B7","Em9","A7", "Dmaj9","Bm7","Em7","A9","Dmaj7","Bm7","A7sus4"],
  "tidal-ambient-v3": ["Dadd9","Asus4","Bm7","Gmaj7", "D/F#","Asus4","Em7","Gmaj7", "D/A","Asus4","Bm7","Gmaj7","D/F#","Em9","Gmaj7"],
  "two-step-v2": ["Fm9","Dbmaj7","Fm7","Bbm7", "Abmaj7","Bbm9","Fm9","Dbmaj7", "Bbm9","Dbmaj7","Eb6","C7sus4"],
  "dub-v2": ["Gm9","Cm7","Gm7","Cm9", "Ebmaj7","Cm9","D7sus4","D7", "Gm9","Cm7","Gm7","Ebmaj7","Gm7","Cm9","D7sus4"],
  "trap-v2": ["Gm","Ebmaj7","Gm7","Ebmaj7", "Cm9","Bb6","Gm7","Bb6", "Cm7","Ebmaj7","Gm/D","D7"]
};
// These phrases belong to the written arrangements only. A free composition
// using the backing with other chords must never inherit fixed pitches.
const transitions: Record<(typeof performanceTemplates)[number]["id"], Pick<Reference, "statements" | "sustain"> & { intent: string }> = {
  "french-house-v3": {
    intent: "The kick drops away. Keep the clipped chords dancing under a string line and pass the pickup back to the pluck.",
    sustain: { name: "Disco strings", recipe: "string-swell", gain: .34 },
    statements: [
      { id: "sweep", part: "sustain", name: "Strings climb under the high answer", bars: 4, at: [18],
        events: [[.42,3.35,60,.72],[1.44,2.33,57,.61],[3.89,3.66,64,.69],[5.37,2.04,60,.58],
          [8,3.69,69,.74],[8.45,3.03,57,.63],[11.96,2.21,67,.66],[13.95,1.46,59,.58]] },
      { id: "foil", part: "sustain", name: "Strings catch the upbeat", bars: 2, at: [0,4,16],
        events: [[2.5,2.83,57,.52],[3.5,2.42,53,.48],[6,1.85,59,.59]] },
      { id: "canopy", part: "sustain", name: "Under the last clap", bars: 1, at: [11],
        events: [[1.52,2.35,62,.55],[2.48,1.41,55,.54]] },
      { id: "arc", part: "sustain", name: "Strings across the break", bars: 4, at: [12],
        events: [[0,5.83,57,.57],[.06,7.6,53,.43],[5.97,1.91,59,.52],[8,3.78,60,.54],[8.15,4.72,57,.37],[12,3.45,59,.60],[13,2.8,55,.46]] },
      { id: "rattle", part: "answer", name: "Turn the coins over", parent: "tokens", bars: 2, at: [12],
        events: [[.73,.24,69,.59],[1.27,.23,72,.49],[1.76,.60,74,.65],[3.27,.17,72,.43],[3.54,.27,69,.49],[4.25,.37,67,.59],[5.26,.26,71,.52],[5.77,.31,69,.57],[6.51,.43,67,.61],[7.73,.21,62,.50]] },
      { id: "flick", part: "answer", name: "Upbeat into the turn", parent: "tokens", bars: 1, at: [1,3,15],
        events: [[.24,.22,67,.55],[1,.32,59,.66],[1.51,.23,57,.53],[2.57,.19,62,.51],[3.23,.22,65,.62]] }
    ]
  },
  "broken-beat-v3": {
    intent: "Pass the falling bell figure to the left hand before the bass drops out. Let the late keys carry the groove back.",
    sustain: { name: "Muted brass", recipe: "warm-pad", gain: 0.34 },
    statements: [
      { id: "horns", part: "sustain", name: "Fall behind the keys", bars: 4, at: [12],
        events: [[.62,2.76,58,.65],[1.68,1.65,63,.54],[4.16,2.43,55,.63],[5.72,1.34,58,.54],
          [8.18,3.57,60,.73],[9.56,2.03,65,.59],[12.19,2.16,62,.70],[14.49,1.17,58,.61]] },
      { id: "low-call", part: "answer", name: "Pick up the falling third", bars: 2, at: [0,4,18],
        events: [[3.59,.43,63,.56],[4.12,.35,60,.54],[7.43,.47,55,.48]] },
      { id: "takeover", part: "answer", name: "Sing through the break", bars: 4, at: [8],
        events: [[.09,.98,63,.62],[1.18,.31,67,.57],[1.62,.56,70,.70],[2.62,1.96,72,.71],[4.68,.54,70,.66],[5.58,.37,67,.54],[6.14,1.15,65,.72],[7.67,.23,62,.54],[8.05,1.27,60,.68],[11.25,1.14,65,.59],[14.67,.42,65,.58],[15.24,.61,62,.72]] }
    ]
  },
  "chamber-waltz-v3": {
    intent: "Let the viola carry the waltz underneath the suspended glass note, then hand it back on the upbeat.",
    sustain: { name: "High strings", recipe: "string-swell", gain: 0.32 },
    statements: [
      { id: "upper-arch", part: "sustain", name: "Contrary bow above the viola", bars: 4, at: [12],
        events: [[.41,2.42,72,.58],[2.97,2.95,69,.65],[5.89,3.07,64,.72],[8.87,1.89,69,.63],[10.77,1.16,72,.52]] },
      { id: "first-bow", part: "answer", name: "First bow", bars: 2, at: [0],
        events: [[.04,1.42,57,.65],[1.68,.85,64,.57],[2.62,1.65,69,.66],[4.52,1.28,60,.60]] },
      { id: "inner-turn", part: "answer", name: "Turn beneath the glass", parent: "hinge", bars: 2, at: [10],
        events: [[0,1.23,57,.72],[1.32,.83,60,.62],[2.29,1.66,62,.69],[4.05,.83,59,.59],[5.02,.93,56,.67]] }
    ]
  },
  "synthwave-v3": {
    intent: "Leave the bass out. Hand its eighth notes to a quieter pluck under the falling lead, then climb into the pickup.",
    sustain: { name: "Brake lights", recipe: "soft-lead", gain: 0.33 },
    statements: [
      { id: "overdrive", part: "sustain", name: "Climb against the pulse", bars: 4, at: [14],
        events: [[.49,1.24,57,.69],[2.49,1.22,61,.72],[4.49,2.93,64,.78],[7.52,.41,59,.55],
          [8.48,1.29,61,.74],[10.5,1.29,64,.71],[12.48,1.19,66,.78],[13.98,1.45,57,.68]] },
      { id: "odometer", part: "answer", name: "Motor in the distance", parent: "dash", bars: 2, at: [8],
        events: [[0,.42,59,.63],[.5,.26,66,.52],[1,.34,69,.61],[1.5,.28,66,.46],[2,.64,73,.73],[3,.40,69,.56],[3.5,.22,66,.51],[4,.42,57,.61],[4.5,.26,66,.54],[5,.34,69,.67],[5.5,.26,73,.53],[6,.54,76,.69],[7,.41,73,.57],[7.5,.28,69,.64]] },
      { id: "dashboard", part: "answer", name: "Unfinished arpeggio", parent: "dash", bars: 1, at: [0,10],
        events: [[.05,.33,57,.55],[.5,.26,61,.47],[1.5,.30,64,.61],[2.50,.21,69,.58],[3,.3,64,.61],[3.50,.29,61,.53]] }
    ]
  },
  "bossa-nova-v3": {
    intent: "Let the thumb take over from the bass. Keep the guitar moving quietly underneath the reed.",
    sustain: { name: "Soft electric piano", recipe: "lofi-keys", gain: 0.35 },
    statements: [
      { id: "patio-keys", part: "sustain", name: "Late thirds behind the guitar", bars: 4, at: [10],
        events: [[.55,1.07,52,.66],[.59,1.21,59,.60],[2.78,1.06,55,.53],[3.79,1.72,57,.68],[3.82,1.68,61,.57],
          [6.53,.91,55,.62],[7.83,1.70,57,.72],[7.86,1.65,66,.58],[10.76,.93,54,.61],[12,2.05,59,.60],[12.03,2.16,54,.67]] },
      { id: "anticipate", part: "answer", name: "Thumb before the downbeat", parent: "thumb", bars: 2, at: [0,4],
        events: [[.02,.56,50,.65],[2.96,.33,57,.49],[3.52,.36,54,.60],[4.02,.76,59,.64],[7.18,.35,54,.59],[7.61,.28,51,.52]] },
      { id: "nylon", part: "answer", name: "Across the courtyard", parent: "thumb", bars: 2, at: [6],
        events: [[0,.74,52,.79],[.79,.32,59,.62],[1.51,.32,62,.68],[2.03,.72,55,.73],[3.53,.34,59,.61],[4.02,.77,57,.77],[5.51,.32,61,.69],[6.01,.78,52,.71],[7.27,.29,55,.67],[7.63,.29,57,.63]] }
    ]
  },
  "tidal-ambient-v3": {
    intent: "Keep one low breath moving as the bass fades out. Let it resolve below the high bell before the next swell.",
    sustain: { name: "Upper current", recipe: "warm-pad", gain: 0.32 },
    statements: [
      { id: "overtone", part: "sustain", name: "Rise in the wake of the bell", bars: 4, at: [10],
        events: [[.61,6.93,66,.54],[2.36,3.95,62,.50],[4.27,3.61,71,.51],[8,3.66,69,.65],[10.16,1.79,66,.55],[12.15,3.18,71,.48]] },
      { id: "undertow", part: "answer", name: "Slow breath under the beacon", parent: "sounding-line", bars: 4, at: [6],
        events: [[0,3.6,59,.36],[3.7,3.9,62,.41],[7.94,2.3,64,.36],[10.42,3.5,57,.32],[14.25,1.62,61,.39]] }
    ]
  },
  "two-step-v2": {
    intent: "Hold the upper chord tones, then let skipping electric keys spell out the missing beat under the pluck.",
    sustain: { name: "Platform haze", recipe: "warm-pad", gain: .31 },
    statements: [
      { id: "platform-rise", part: "sustain", name: "Lift under the high line", bars: 2, at: [14],
        events: [[.2,2.98,56,.72],[.58,3.09,60,.57],[3.92,2.41,65,.74],[5.52,1.93,61,.61],[6.62,1.14,58,.62]] },
      { id: "span", part: "sustain", name: "Hold the common tone", bars: 2, at: [0,4,8,12,16],
        events: [[0,7.54,65,.56],[.44,3.44,60,.55],[4.1,3.57,68,.51]] },
      { id: "overhead", part: "sustain", name: "Under the last sub hit", bars: 1, at: [7],
        events: [[1.56,2.40,68,.59],[2.59,1.30,65,.52]] },
      { id: "rise", part: "sustain", name: "Rush of air", bars: 2, at: [10],
        events: [[0,7.55,55,.64],[.25,3.57,63,.54],[4,3.65,65,.68]] },
      { id: "turnstile", part: "answer", name: "Skipping keys", bars: 4, at: [8],
        events: [[.04,.49,65,.72],[.58,.24,68,.61],[1.3,.16,72,.59],[1.61,.97,77,.73],[3.3,.21,72,.63],[3.61,.23,68,.54],[4.07,1.21,65,.65],[6.66,.87,68,.60],[8,.88,63,.64],[8.62,.74,67,.62],[10.66,.84,70,.52],[12,.71,60,.68],[12.6,.33,67,.72],[13.33,.29,70,.61],[14.58,.49,65,.74],[15.55,.26,67,.57]] }
    ]
  },
  "dub-v2": {
    intent: "Drop the low end. Let one reed call leave a trail for the offbeat organ and the tape reply.",
    sustain: { name: "Mellow organ", recipe: "soft-glass", gain: .34 },
    statements: [
      { id: "drawbar", part: "sustain", name: "Swell between the skanks", bars: 2, at: [10],
        events: [[.04,2.27,55,.71],[.24,1.87,62,.60],[2.82,.96,53,.61],[4.01,2.37,55,.68],[4.32,2.19,62,.60],[6.7,1.09,58,.62]] },
      { id: "bubble", part: "sustain", name: "Organ underneath", bars: 2, at: [0,2,8,12],
        events: [[0,1.18,55,.62],[1.72,.46,62,.46],[2.84,1.08,58,.56],[4.04,1.1,60,.56],[6.13,1.34,55,.62]] },
      { id: "afterbeat", part: "sustain", name: "Behind the one-drop", bars: 1, at: [5],
        events: [[2.46,1.51,62,.59],[2.97,.92,55,.62]] },
      { id: "lean", part: "sustain", name: "Suspension into the return", bars: 2, at: [6],
        events: [[0,3.85,55,.52],[.08,6.78,60,.38],[4,3.83,54,.52],[6.98,.79,57,.40]] },
      { id: "wall", name: "Call against the wall", parent: "lantern", bars: 1, at: [6],
        events: [[.04,.76,69,.59],[.99,.27,72,.53],[1.49,.87,74,.65]] }
    ]
  },
  "trap-v2": {
    intent: "Take out the 808. Keep the low pluck answering the bell, with suspended chords rising into the pickup.",
    sustain: { name: "Distant choir", recipe: "warm-pad", gain: .31 },
    statements: [
      { id: "under-wire", part: "sustain", name: "Choir against the last slide", bars: 2, at: [16],
        events: [[.04,3.83,55,.73],[.7,2.63,60,.54],[3.94,2.9,58,.68],[4.51,2.17,62,.61],[6.73,1.05,55,.53]] },
      { id: "shadow", part: "sustain", name: "Hold under the bell", bars: 2, at: [0,2,6,12,14],
        events: [[3.15,4.29,55,.63],[3.47,2.33,58,.48],[6,1.79,67,.52]] },
      { id: "chorale", part: "sustain", name: "Hold and release", bars: 4, at: [8],
        events: [[0,7.63,55,.52],[.07,4.95,51,.40],[5.2,5.42,58,.38],[8,4.03,55,.48],[10.75,4.88,62,.49],[12.05,3.64,54,.47]] },
      { id: "flicker", part: "answer", name: "Bell figure in the low pluck", parent: "reply", bars: 4, at: [8],
        events: [[.08,.52,60,.60],[.75,.29,58,.51],[1.50,.26,63,.49],[1.88,.63,67,.61],[3.30,.29,63,.48],[3.7,.25,60,.39],[4.09,.59,58,.57],[4.75,.27,63,.47],[6.80,.49,67,.42],[8,.47,55,.60],[8.75,.32,58,.51],[9.5,.29,62,.52],[11.40,.26,58,.40],[12,.56,57,.58],[12.76,.28,60,.47],[13.5,.26,62,.55],[13.89,.72,66,.61],[15.49,.30,69,.55]] }
    ]
  }
};

// A high reprise can jump forward even when played at the same velocity.
// Taper the top octave in the written parts only. Leave the player's hooks
// and the pinned earlier editions unchanged.
function balanceReprise(phrase: Statement): Statement {
  if (phrase.part) return phrase;
  return { ...phrase, events: phrase.events.map(([beat, length, pitch, velocity]): Event => {
    const trim = Math.min(1, Math.max(0, (pitch - 76) / 9));
    return [beat, length, pitch, Math.round(velocity * (1 - .18 * trim) * 1000) / 1000];
  }) };
}

const performanceReferences = performanceTemplates.map(template => {
  const prior = earlyReferences.find(item => item.id === template.previousId)!;
  const { statements, sustain, intent } = transitions[template.id];
  const sections = prior.sections.map(([name, bars, energy, text]): Reference["sections"][number] =>
    [name, bars, energy, energy === "break" ? intent : text]);
  return { ...prior, id: template.id, chords: progressions[template.id], sections,
    statements: [...prior.statements, ...statements].map(balanceReprise), ...(sustain ? { sustain } : {}) };
});

// The new themes leave the turnaround to the rhythm section. No inherited
// placements here: the earlier melodies were written over different bass notes.
const lastTable: Reference<"broken-beat-v4"> = {
  id: "broken-beat-v4", title: "Last Table", bpm: 86, beats: 4,
  direction: "After-hours broken beat in E-flat. Lay the keys just behind a steady backbeat. Let the bass finish the tune between the short bell phrases.",
  chords: ["Ebmaj9","Abmaj7","Fm9","Bb13", "Ebmaj9","Cm9","Fm9","Bb13", "Abmaj7","Gm7","Fm9","Bb7sus4"],
  landing: "Eb6/9",
  sections: [
    ["Chairs up", 2, "open", "Roll out the keys, then let the tine pick out the tune."],
    ["Back booth", 6, "pocket", "Keep the snare on two and four. Let the bass follow the uneven kicks."],
    ["Streetlight", 4, "break", "Let the reply take the tune. Hold the suspension through the pickup."],
    ["One more", 6, "lift", "Bring back the groove with a brass line under the bell."],
    ["Lights out", 2, "close", "Leave the last E-flat sixth/ninth to ring without the kit."]
  ],
  countervoice: { name: "Left-hand reply", recipe: "soft-lead" },
  sustain: { name: "Muted brass", recipe: "warm-pad", gain: .27 },
  statements: [
    { id: "tine", name: "Behind the two", bars: 2, at: [0,4,12],
      events: [[.57,.25,70,.57],[.84,.19,72,.47],[1.13,.77,74,.72],[2.59,.39,70,.59],[3.31,.53,67,.69],
        [4.58,.79,75,.60],[5.58,.27,72,.50],[5.84,.67,70,.66]] },
    { id: "booth", parent: "tine", name: "Answer on the nine", bars: 2, at: [2,14],
      events: [[.58,.21,72,.65],[.86,.18,75,.51],[1.13,.73,77,.71],[2.6,.48,75,.62],[3.33,.49,72,.69],
        [4.1,.85,70,.62],[5.59,.17,65,.52],[5.86,.89,67,.67]] },
    { id: "turn", parent: "tine", name: "Leave the fourth beat", bars: 2, at: [6],
      events: [[.6,.23,72,.63],[.87,.22,75,.52],[1.14,1.17,77,.73],[2.82,.42,72,.54],[4.11,1.12,74,.65],[5.63,.55,72,.52]] },
    { id: "whisper", part: "answer", name: "In the open beat", bars: 2, at: [0,4,12,16],
      events: [[6.83,.28,65,.52],[7.14,.26,60,.49],[7.57,.29,58,.43]] },
    { id: "street", part: "answer", parent: "whisper", name: "A slower turn", bars: 4, at: [8],
      events: [[.53,.41,70,.50],[1.1,1.44,72,.57],[3.29,.48,70,.51],[4.1,1.23,74,.54],[5.58,.27,70,.43],
        [6.05,1.62,67,.53],[8.52,.28,72,.48],[8.85,.51,70,.53],[9.58,.88,65,.54],[11.14,.37,60,.47],[12.05,2.42,63,.51]] },
    { id: "window", parent: "tine", name: "Over the suspension", bars: 2, at: [10],
      events: [[2.6,.76,72,.50],[4.55,1.24,70,.61],[6.14,.68,68,.53]] },
    { id: "horns", part: "sustain", name: "Walk down beneath the bell", bars: 4, at: [12],
      events: [[.06,3.21,60,.61],[4.12,2.39,58,.56],[8.1,3.16,56,.63],[12.13,2.68,53,.58]] },
    { id: "last-call", parent: "tine", name: "Up to the ninth", bars: 2, at: [16],
      events: [[.56,.22,70,.62],[.83,.2,72,.55],[1.14,.79,74,.73],[2.56,.23,75,.64],[2.85,.86,77,.73],
        [4.09,.48,75,.62],[4.6,.46,72,.57],[5.55,.94,70,.69]] },
    { id: "home", parent: "tine", name: "Last chord", bars: 2, at: [18],
      events: [[.58,.68,72,.54],[1.62,.21,68,.51],[1.89,1.15,65,.56],[4.08,2.67,67,.57]] }
  ]
};

const counterweight: Reference<"trap-v3"> = {
  id: "trap-v3", title: "Counterweight", bpm: 144, beats: 4,
  direction: "Half-time trap in G minor. Leave space around a short low bell. Walk the sub down under the hook and let it slide up twice. Suspend the last chord before the drums return.",
  chords: ["Gm7","Ebmaj7","Gm7","Bb/F", "Ebmaj7","D7","Gm7","Bb/F", "Cm7","Ebmaj7","D7sus4","D7"],
  landing: "Gm",
  sections: [
    ["Still air", 2, "open", "Hang the first bell in the clear, then bring in the muted keys."],
    ["Drop", 6, "pocket", "Hold the snare on three. Drop the 808 a step at a time under the hook."],
    ["Suspended", 4, "break", "Leave out the 808. Carry the suspension down to the leading tone before the pickup."],
    ["Counterweight", 6, "lift", "Double the hats and let the pluck answer the higher bell."],
    ["Settle", 2, "close", "Follow the last bass descent home to G and let the drums fall away."]
  ],
  countervoice: { name: "Low reply", recipe: "pluck-arp" },
  sustain: { name: "Distant choir", recipe: "warm-pad", gain: .31 },
  statements: [
    { id: "weight", name: "Fall to the one", bars: 2, at: [0,2,6,12],
      events: [[0,.39,74,.73],[.5,.16,74,.29],[.75,.17,74,.50],[1,.34,70,.66],[1.5,.32,69,.54],
        [2.25,.16,74,.31],[2.75,.65,67,.76],[3.51,.16,67,.34],[4.5,.39,74,.51],[4.97,.62,70,.63],
        [5.75,.16,70,.38],[6.25,.16,74,.33],[7.25,.32,72,.55]] },
    { id: "catch", parent: "weight", name: "Catch the leading tone", bars: 2, at: [4],
      events: [[0,.62,74,.74],[.75,.16,74,.46],[1,.45,70,.66],[1.52,1.17,67,.63],[3.5,.27,63,.52],
        [4,.86,62,.61],[5.5,.24,69,.51],[6.75,.88,66,.65]] },
    { id: "shadow", part: "sustain", name: "Common tone", bars: 2, at: [0,2,6,12,14],
      events: [[3.14,3.63,77,.41]] },
    { id: "suspension", part: "sustain", name: "Resolve G to F sharp", bars: 4, at: [8],
      events: [[.13,7.32,55,.53],[8,7.45,57,.47],[8.04,3.86,55,.62],[12.04,3.48,54,.61]] },
    { id: "reply", part: "answer", name: "Under the bell", bars: 2, at: [12,14,16],
      events: [[2.09,.19,62,.56],[2.33,.2,58,.46],[3.66,.18,62,.43],[6.54,.27,62,.53],[6.98,.19,60,.44]] },
    { id: "flicker", parent: "reply", part: "answer", name: "Low pluck alone", bars: 4, at: [8],
      events: [[.01,.63,67,.60],[.75,.18,67,.40],[1,.34,70,.55],[1.5,.36,67,.52],[2.75,.86,60,.61],
        [4.5,.4,70,.55],[5.02,1.05,67,.58],[7.21,.37,63,.51],[8,.52,62,.64],[8.75,.16,62,.43],
        [9.02,.39,60,.52],[9.5,.33,62,.58],[10.76,1.04,67,.54],[12.05,1.58,66,.61],[14.52,.38,62,.49]] },
    { id: "air", parent: "weight", name: "Through the pause", bars: 2, at: [9],
      events: [[1.75,1.99,70,.52],[4.5,2.57,69,.57]] },
    { id: "high-wire", parent: "weight", name: "Higher answer", bars: 2, at: [14],
      events: [[0,.63,74,.74],[.75,.15,74,.51],[1,.34,77,.61],[1.49,.36,79,.68],[2.75,.92,74,.71],
        [4.48,.32,70,.56],[5,1.28,72,.65],[7.28,.29,70,.52]] },
    { id: "rung", parent: "weight", name: "Down the steps", bars: 2, at: [16],
      events: [[0,.56,74,.72],[.75,.18,75,.59],[1,.36,74,.61],[1.51,.35,70,.56],[2.75,.89,67,.63],
        [4,.65,69,.59],[4.77,.19,72,.51],[5,.9,66,.63],[7.51,.27,69,.48]] },
    { id: "ground", parent: "weight", name: "Land on G", bars: 2, at: [18],
      events: [[0,.59,74,.63],[.75,.17,74,.42],[1,.35,70,.55],[1.5,1.43,69,.51],[4,2.6,67,.61]] }
  ]
};

const calibratedReferences = calibratedTemplates.map(template => {
  const studio = studioReferences.find(r => r.id === template.id);
  if (studio) return studio;
  if (template.id === "broken-beat-v4") return lastTable;
  if (template.id === "trap-v3") return counterweight;
  return performanceReferences.find(r => r.id === template.id)!;
});
export const previousStarterReferences = [...earlyReferences, ...performanceReferences.filter(r =>
  r.id === "broken-beat-v3" || r.id === "trap-v2"), ...calibratedReferences];
export const starterReferences = arrangementTemplates.map(template =>
  developTheme(template.id, template.previousId, calibratedReferences.find(ref => ref.id === template.previousId)!));

// Keep the answer in the same room as the other players. Its echo is already
// written in the rhythm, so do not double it with another delay or reverb.
function supportingPart(ref: Reference, id: "answer" | "sustain", palette: SoundPalette) {
  const voice = id === "answer" ? ref.countervoice! : ref.sustain!;
  const part = { id, role: "texture", name: voice.name, recipe: voice.recipe,
    gain: id === "sustain" ? ref.sustain!.gain : starterMix(ref.id) ? .46 : .38,
    pan: id === "sustain" ? -.24 : ref.id.startsWith("broken-beat-") ? -.32 : .34 };
  if (!starterMix(ref.id)) return part;
  const { device, effects } = recipePatch(voice.recipe, palette);
  const pad = id === "sustain" && voice.recipe !== "lofi-keys";
  const base: Record<string, number> = device.parameters;
  const parameters = pad
    ? { ...base, "operatorA.waveformIndex": 4, "operatorB.waveformIndex": 5,
        "operatorB.gain": .22, "operatorB.modulationFactorA": .09,
        "envelopeMain.attackTimeNormalized": voice.recipe === "soft-lead" ? .12 : .38,
        unisonoCount: 3, unisonoDetuneSemitones: .09, unisonoStereoSpreadFactor: .82 }
    : { ...base, "operatorB.detuneFactor": 2,
        ...(ref.id === "chamber-waltz-v4" && id === "answer" ? { "envelopeMain.attackTimeNormalized": .19 } : {}) };
  return { id: part.id, role: part.role, name: voice.name, gain: part.gain, pan: part.pan,
    device: { type: device.type, parameters },
    effects: effects.filter(isCharacterEffect)
      .map((fx, i) => ({ ...fx, id: `fx-${i+1}` })) };
}

export function referenceScene(ref: Reference, includeMelody = true, palette = starterPalette(ref.id)) {
  let cursor = 0;
  const sections = ref.sections.map(([name, bars, , intent], i) => {
    const startBar = cursor;
    cursor += bars;
    return { id: `s${i + 1}`, name, startBar, endBar: cursor, intent };
  });
  const statements = includeMelody ? ref.statements : [];
  return {
    stepKey: "initial-arrangement", title: ref.title, structure: { bars: cursor, sections, tempoBpm: ref.bpm, ...(ref.projectKey ? {projectKey: ref.projectKey} : {}) },
    starter: { id: ref.id, chords: ref.chords, arc: ref.sections.map(s => s[2]), landing: ref.landing, lead: true },
    parts: includeMelody ? [...(ref.countervoice ? [supportingPart(ref, "answer", palette)] : []),
      ...(ref.sustain ? [supportingPart(ref, "sustain", palette)] : [])] : [],
    patterns: statements.map(s => ({
      id: s.id, name: s.name, partId: s.part ?? "lead", lengthTicks: s.bars * ref.beats * 960,
      ...(s.parent ? { derivedFromMotifId: s.parent, familyId: s.parent } : {}),
      events: s.events.map(([beat, length, pitch, velocity]) => [Math.round(beat * 960), Math.round(length * 960), pitch, velocity])
    })),
    placements: statements.flatMap(s => s.at.map(bar => ({ partId: s.part ?? "lead", placement: { id: `${s.id}-${bar}`, motifId: s.id, startTick: bar * ref.beats * 960, repeats: 1, transpose: 0 } })))
  };
}

export function templateOperations(ref: Reference, includeMelody: boolean, seed: NativeDocument, palette = starterPalette(ref.id)) {
  return sceneOperations(referenceScene(ref, includeMelody, palette), seed, undefined, palette);
}

export function buildReference(ref: Reference, includeMelody = true, palette = starterPalette(ref.id)) {
  const seed = seedNativeDocument(ref.direction);
  return applyNativeOperations(seed, templateOperations(ref, includeMelody, seed, palette));
}

export function getTemplateReference(id: Starter["id"]) {
  const reference = starterReferences.find(item => item.id === id) ?? previousStarterReferences.find(item => item.id === id) ?? originalStarterReferences.find(item => item.id === id);
  if (!reference) throw new Error("Unknown arrangement template");
  return reference;
}
