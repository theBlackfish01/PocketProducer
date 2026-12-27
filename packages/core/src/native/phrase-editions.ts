import type { Reference } from "./starter-references.js";
import type { ArrangementTemplateId, CalibratedId, StudioId } from "./template-catalog.js";
import { isStudioEdition } from "./template-catalog.js";

type Phrase = Reference["statements"][number];
type Line = Phrase["events"];

// Move the guide tones away from the hook. Choose by chord symbol so a
// different progression can still use the ordinary voice-leading engine.
const voicings: Partial<Record<CalibratedId, Record<string, number[]>>> = {
  "chamber-waltz-v3": { Dm9: [50,52,57,60], Fmaj7: [48,52,57,65], Cmaj7: [47,55,60,64] },
  "synthwave-v3": { Dmaj7: [50,57,61,66] },
  "drill-v1": { Db: [49,53,56,61], Cm: [48,55,60,63], Ab: [51,56,60,63] },
  "liquid-v1": { Gmaj7: [50,54,59,62], Em9: [52,54,59,62] },
  "score-v1": { Dm7: [50,53,57,60], Bb6: [50,53,55,58] }
};
export function phraseVoicing(id: ArrangementTemplateId, chord: string, fallback: number[]) {
  const shapes = voicings[id as CalibratedId];
  return shapes && Object.hasOwn(shapes, chord) ? shapes[chord]! : fallback;
}

// Quarter-note units, zero-based bars. Only the written score gets these
// melodies. A lead-free starter keeps the harmonic and rhythmic changes.
export function developTheme(id: ArrangementTemplateId, prior: CalibratedId, source: Reference): Reference {
  const score = structuredClone(source);
  score.id = id;
  const find = (name: string) => score.statements.find(s => s.id === name)!;
  // Split one occurrence off its parent, keeping the earlier calls editable.
  function vary(from: string, at: number, name: string, events: Line) {
    const root = find(from);
    root.at = root.at.filter(bar => bar !== at);
    score.statements.push({ ...root, id: from + "-variation", parent: root.parent ?? from, at: [at], name, events });
  }
  if (isStudioEdition(prior)) return developStudio(score, prior);
  switch (prior) {
    case "french-house-v3":
      // Exercise the pickup twice before revealing the high octave.
      vary("coin",16,"Double take",[[.75,.16,69,.72],[1.25,.22,72,.76],[1.75,.47,74,.89],
        [2.5,.16,69,.54],[3,.17,72,.64],[3.5,.37,76,.84],[4.74,.52,74,.78],[5.5,.36,71,.67],[7,.58,79,.83]]);
      find("tokens").events = [[.25,.19,62,.61],[2.22,.17,69,.57],[4.24,.19,67,.68],[6.31,.21,71,.57],[6.6,.14,74,.47]];
      find("change-drawer").events = [[.21,.15,62,.56],[2.72,.18,69,.65],[3.04,.19,72,.55],[4.98,.18,67,.51],[5.45,.28,71,.61],[7.23,.14,69,.49]];
      find("sweep").events.at(-1)![2] = 62;
      break;
    case "broken-beat-v4":
      // Late pickups, a long answer over C minor, then leave the last
      // two beats to the horns. The reprise picks up above the first call.
      vary("tine",4,"Across the backbeat",[[.57,.22,70,.66],[.85,.16,72,.5],[1.12,1.04,74,.83],
        [2.83,.31,72,.57],[3.32,.53,67,.68],[4.09,1.19,74,.77],[5.57,.19,72,.53],[5.84,.68,70,.62]]);
      find("last-call").events = [[.56,.23,70,.67],[.83,.2,72,.52],[1.14,.72,74,.85],
        [2.56,.18,77,.66],[2.85,.93,79,.87],[4.09,.26,77,.67],[4.59,.73,74,.72],[5.58,.73,72,.68]];
      break;
    case "chamber-waltz-v3":
      // Let the lower string finish the climb while the bell descends.
      vary("stair",16,"Looking down",[[.47,.62,81,.78],[1.73,.89,76,.62],[3,1.37,72,.7],[4.77,.87,69,.56]]);
      find("hinge").events = [[2.3,.55,64,.52],[3.16,1.13,60,.68],[4.63,.94,62,.62]];
      find("inner-stair").events = [[.47,.71,57,.61],[1.72,.83,60,.68],[3.02,1.29,62,.74],[4.77,.9,69,.77]];
      find("folded").events = [[.48,.74,67,.54],[1.72,.62,71,.62],[2.69,.21,74,.5],[3.07,2.65,76,.64]];
      break;
    case "synthwave-v3":
      score.chords[4] = "F#m7";
      // Pass the last three notes to the arpeggiator. Keep the high E
      // for the following statement instead of peaking twice.
      vary("headlight",12,"Headlights in pairs",[[.5,.32,69,.74],[1,.63,73,.69],[2,1.2,76,.88],
        [3.52,.38,78,.68],[4.53,.7,81,.83],[5.53,.33,78,.57],[6.03,1.24,73,.71]]);
      vary("passing-gear",16,"Descending motor",[[.25,.18,61,.57],[.76,.16,66,.51],[1.25,.21,69,.63],
        [2.75,.19,73,.57],[3.26,.18,69,.45],[4.27,.22,66,.63],[5.75,.18,64,.54],[6.24,.2,61,.62],[7.26,.18,57,.53]]);
      break;
    case "bossa-nova-v3":
      // Anticipate B minor. The plucked voice takes the back half alone.
      find("upstairs").events = [[.72,.37,69,.67],[1.48,.39,74,.74],[2.24,.71,78,.84],
        [3.24,.33,76,.55],[3.73,.99,73,.72],[5.01,.5,71,.6]];
      score.chords[12] = "D6/9";
      find("goodnight").events = [[.73,.41,69,.59],[1.47,.55,71,.67],[2.26,.88,69,.64],
        [3.73,1.27,66,.68],[5.49,.31,64,.46],[5.99,1.34,62,.57]];
      break;
    case "tidal-ambient-v3":
      // A long high answer to the low reed, with a full beat of air
      // before the familiar three-note descent returns.
      find("last-crest").events = [[.71,.62,83,.72],[1.79,.58,81,.63],[2.74,2.61,86,.79],
        [5.78,.63,81,.57],[6.79,.82,76,.52]];
      find("far").events = [[1.56,1.41,76,.44],[3.45,2.74,81,.56]];
      break;
    case "two-step-v2":
      vary("high-line",16,"Missed connection",[[.58,.19,84,.82],[1.32,.14,82,.54],[1.61,.52,80,.76],
        [3.54,.18,75,.51],[3.82,.42,77,.81],[4.58,.16,75,.64],[4.84,.13,77,.47],[5.58,.56,72,.71],[7.36,.24,70,.57]]);
      vary("signal",6,"Off the platform",[[.58,.21,72,.75],[1.31,.14,75,.6],[1.61,.65,77,.78],
        [3.31,.19,80,.67],[3.61,.15,77,.51],[4.58,.68,75,.74],[5.62,.31,72,.61]]);
      break;
    case "dub-v2":
      find("turn").events = [[.46,.95,67,.76],[1.86,.34,70,.62],[2.51,.97,74,.79],[4.5,.52,72,.66],[5.51,1.18,67,.71]];
      vary("echo",6,"Delay into the one",[[3.35,.47,72,.45],[4.1,.51,69,.63],[6.81,.29,66,.6],[7.56,.17,69,.48]]);
      vary("full-stack",12,"Leave the tail",[[.5,.94,79,.85],[1.97,.35,77,.55],[2.58,.58,74,.76],[4.51,1.45,72,.73]]);
      break;
    case "trap-v3":
      // Two clipped notes hang over the snare. Let the pluck play the
      // missing triplet and answer it one octave higher after the rest.
      vary("weight",12,"Skip the third",[[0,.39,74,.85],[.5,.16,74,.45],[1,.31,70,.71],[1.52,.45,69,.62],
        [2.72,.69,79,.83],[4.51,.27,74,.67],[4.99,.69,70,.75],[6.24,.18,74,.53],[7.26,.29,72,.68]]);
      find("rung").events = [[0,.52,74,.78],[.74,.19,77,.54],[1,.33,74,.72],[1.51,.41,70,.63],
        [2.74,.93,67,.74],[4,.65,69,.69],[4.77,.19,72,.55],[5,1.1,66,.72],[7.51,.27,69,.5]];
      break;
  }
  return score;
}

// In these five arrangements the original call covers two bars of four.
// Give the second half a job, with a distinct pickup and destination for
// each tune. Only the last statement reaches the top of the new line.
function developStudio(score: Reference, id: StudioId) {
  const { statements, sections } = score;
  const find = (name: string) => statements.find(s => s.id === name)!;
  const call = find("call"), reply = find("reply"), lift = find("return");
  function add(parent: Phrase, name: string, at: number[], events: Line, bars = 2) {
    statements.push({ id: `phrase-${statements.length}`, parent: parent.id, ...(parent.part ? { part: parent.part } : {}), name, bars, at, events });
  }
  switch (id) {
    case "soul-v1":
      // Let the brass borrow the reed's three-note rise. The second pass
      // answers the G dominant with B natural, resolving to C minor.
      call.at = [0,8];
      add(call,"The third of G",[4],[[.56,.33,72,.65],[1.03,.21,75,.51],[1.39,1.29,79,.84],
        [3.12,.56,77,.65],[4.09,.9,74,.77],[5.09,.2,72,.51],[5.4,.52,71,.7]]);
      add(reply,"Brass pickup",[2],[[1.1,.4,60,.51],[1.81,.21,63,.47],[2.12,1.25,67,.65],[4.12,1.41,58,.57]]);
      add(call,"Asking twice",[6],[[.08,.73,72,.79],[1.1,.22,75,.54],[1.4,.69,79,.76],
        [2.57,.29,77,.55],[3.08,.66,75,.71],[4.12,1.21,74,.71],[6.11,.67,72,.55]]);
      add(reply,"Fall into the break",[10],[[.55,.29,72,.68],[1.09,.23,67,.53],[1.42,1.23,63,.69],[4.08,1.67,58,.57]]);
      add(call,"Half a question",[14],[[.58,.52,72,.54],[1.39,1.4,75,.64],[3.15,.65,77,.59],[4.17,1.87,74,.68]]);
      add(call,"Held ninth",[18],[[.57,.35,77,.66],[1.03,.21,82,.59],[1.4,1.74,79,.89],[3.29,.41,75,.56],[4.08,1.38,74,.68]]);
      lift.at = [16];
      add(call,"Over the brass",[20],[[.08,.39,79,.74],[.79,.32,82,.67],[1.25,.52,84,.8],[2.09,1.17,87,.91],[3.42,.32,84,.62],[4.04,.65,83,.78],[4.82,.34,79,.62],[5.41,.56,77,.61]]);
      add(reply,"Afterglow",[22],[[.1,.75,67,.63],[1.15,.42,65,.52],[1.83,1.13,60,.57]],1);
      score.landing = "Eb6/9";
      break;
    case "liquid-v1":
      call.at = [0,4,12];
      add(call,"Against the break",[8],[[0,.83,71,.78],[1.5,.38,74,.66],[2.12,.21,76,.51],[2.5,1.35,78,.87],
        [4,1.3,76,.77],[5.5,.35,74,.62]]);
      add(reply,"Wire trail",[2,10,26],[[.5,.33,71,.61],[1.5,.31,74,.58],[2.5,.83,78,.73],[4.5,.32,76,.61],[5,.32,74,.51],[6,.92,69,.67]]);
      add(call,"Across the bar",[6,22],[[.5,.81,74,.67],[1.5,1.87,78,.78],[3.5,1.65,81,.82],[5.5,.38,78,.59],[6,1.43,76,.72]]);
      add(call,"Long fall",[14],[[0,1.33,78,.73],[1.5,.79,74,.65],[2.5,2.52,71,.75],[5.5,1.29,69,.55]]);
      add(call,"Half speed",[17],[[.5,2.88,71,.66],[3.5,1.31,74,.57],[5.5,2.22,78,.75]]);
      lift.at = [20];
      add(call,"Fold the rhythm",[24],[[0,.8,76,.83],[1,.35,78,.58],[1.5,1.25,83,.87],[3,.86,81,.68],[4,1.55,76,.74]]);
      add(call,"Above the wire",[28],[[0,.83,76,.75],[1,.34,78,.63],[1.5,.69,83,.81],[2.5,1.41,86,.88],[4,1.56,83,.81]]);
      add(reply,"Slip away",[30],[[0,.37,74,.56],[.5,.68,71,.52],[2,1.25,62,.48]],1);
      sections[2]![3] = "Drop the bass and stretch the rising call over a half-time snare.";
      break;
    case "drill-v1":
      // Keep the slide exposed. Only displace the bell on the second call.
      score.chords = ["Cm","Db","Cm","Ab"];
      call.at = [0,4];
      add(reply,"Distant knocks",[2,10],[[1.51,.32,63,.62],[2.25,.29,60,.52],[4.75,.24,67,.62],[6,1.03,63,.57]]);
      add(call,"Bell behind the snare",[8],[[.75,.32,79,.79],[1.5,.21,75,.65],[2.25,1.04,72,.71],[3.76,.16,75,.48],[4,.59,77,.76],[5.48,.47,73,.63]]);
      add(call,"Off the kerb",[6],[[0,.45,75,.73],[.75,.19,72,.54],[2.25,.81,67,.63],[4.76,.26,68,.56],[5.48,.63,72,.77]]);
      add(reply,"Low shadow",[13],[[0,.87,65,.55],[1.5,.34,61,.5],[3,.31,56,.52],[4,1.65,55,.62]]);
      add(call,"Broken pickup",[15],[[1.51,.52,72,.61],[2.28,.31,75,.54],[3.75,.18,79,.53]],1);
      lift.at = [20];
      add(call,"Missing downbeat",[16],[[.74,.35,79,.83],[1.5,.29,75,.68],[2.25,.55,72,.76],[3.5,.27,75,.58],[4,1.1,73,.77]]);
      add(reply,"Below the bell",[18],[[0,.33,67,.65],[.75,.26,63,.53],[1.5,1.11,60,.64],[5.5,.34,63,.57],[6.25,.51,67,.6]]);
      break;
    case "afro-v1":
      // Two mallets split a 3+3+2 figure. Move the lower voice forward
      // on the last turn so the high one can sustain across the bar.
      score.chords = ["Am7","G6","Em7","G6","Am7","G6","F6","Em7"];
      find("held").events[2]![2] = 60;
      add(reply,"Shadow rhythm",[2,10],[[.26,.26,64,.58],[1.01,.25,67,.7],[1.76,.24,71,.61],[3,.32,67,.56],
        [4.26,.26,62,.54],[5.01,.26,64,.68],[5.76,.29,67,.64],[7.51,.21,71,.52]]);
      add(call,"Answer on F",[6,14],[[.49,.33,76,.76],[1.25,.28,72,.52],[2,.33,69,.82],[3.24,.33,72,.62],
        [4.25,.59,71,.72],[5.49,.29,67,.53],[6.25,.47,64,.58]]);
      add(reply,"Shadow on F",[6,14],[[.05,.22,60,.63],[1.76,.2,60,.52],[2.75,.31,69,.67],[3.76,.23,67,.51],[5,.29,64,.65],[5.99,.19,67,.5],[7.25,.3,71,.68]]);
      add(reply,"Between pulses",[12],[[.5,.55,64,.59],[1.26,.3,60,.51],[2,1.27,57,.61],[4.5,.53,62,.59],[5.25,.35,64,.49],[6,1.21,67,.61]]);
      lift.at = [16];
      add(call,"Crossing",[18],[[.49,.31,78,.67],[1.25,.29,76,.56],[2,.56,71,.81],[3.51,.85,74,.74],[5,.36,71,.6],[6.5,.72,67,.63]]);
      add(reply,"Second crossing",[18],[[.04,.22,64,.61],[.99,.24,67,.57],[1.74,.23,71,.59],[2.75,.41,67,.68],[4.51,.32,62,.57],[5.76,.33,64,.61],[7.25,.34,67,.72]]);
      add(call,"Top of the circle",[20],[[.5,.29,79,.8],[1.25,.31,76,.63],[2,.41,72,.78],[2.75,.3,76,.69],[3.5,.74,81,.88],[4.49,.26,79,.62],[5,.48,74,.72]]);
      add(reply,"Last two steps",[22],[[.26,.29,60,.54],[1.01,.32,69,.6],[1.76,.54,72,.72],[3,.47,67,.54]],1);
      break;
    case "score-v1":
      score.chords = ["Dm7","Bb6","F","Csus4"];
      // The glass ostinato slows under the first horn statement, then
      // climbs through the gap. The final answer spans the entire chord.
      reply.events = [[.5,.35,69,.48],[1.5,.34,74,.58],[2.5,.32,76,.52],[3.5,.29,74,.48],
        [4.5,.49,65,.56],[5.5,.44,62,.47],[6.5,.38,74,.7],[7.5,.4,77,.63]];
      add(reply,"First glints",[2,14],[[.49,.73,60,.5],[2.5,.58,65,.53],[4.5,.49,67,.56],[5.5,.41,72,.53],[6.5,.73,77,.64]]);
      add(call,"Far bank",[6],[[0,2.45,69,.76],[2.75,1.1,72,.63],[4,2.96,67,.74]]);
      add(call,"Distant answer",[10],[[.04,1.84,72,.73],[2,1.82,69,.58],[4,3.44,65,.65]]);
      add(call,"Horn pickup",[15],[[1,1.28,60,.51],[2.61,1.3,65,.65]],1);
      lift.at = [16];
      add(call,"Upstream",[18],[[0,2.27,72,.77],[2.75,1.11,77,.69],[4,2.97,79,.82]]);
      add(reply,"Running clock",[18],[[.5,.4,65,.58],[1.5,.35,69,.56],[2.5,.34,72,.71],[3,.29,69,.56],
        [3.5,.26,65,.53],[4.5,.41,67,.63],[5.5,.35,72,.66],[6.5,.29,77,.69],[7.5,.42,79,.7]]);
      add(call,"High water",[20],[[0,1.74,74,.78],[2,1.91,81,.9],[4,2.55,77,.82],[6.74,1.13,74,.65]]);
      add(call,"Settle",[22],[[0,2.13,72,.63],[2.45,1.32,69,.57]],1);
      score.landing = "Dm";
      break;
  }
  return score;
}
