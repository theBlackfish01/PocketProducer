// Browser-safe catalogue. A version ID identifies both an editable score and its recording.
export const originalArrangementTemplates = [
  { id: "french-house-v1", title: "Mercury Arcade", style: "French house", bpm: 118, beats: 4, bars: 24, description: "Clipped chords and octave bass. A bright pickup returns higher." },
  { id: "broken-beat-v1", title: "Last Table", style: "Broken beat", bpm: 86, beats: 4, bars: 20, description: "Late electric keys, syncopated bass and a falling bell phrase." },
  { id: "chamber-waltz-v1", title: "The Paper Observatory", style: "Chamber waltz", bpm: 76, beats: 3, bars: 20, description: "A four-note glass melody rises over bowed bass and swelling strings." },
  { id: "synthwave-v1", title: "Violet Overpass", style: "Synthwave", bpm: 104, beats: 4, bars: 20, description: "Pulsing bass and wide synth chords. The lead returns an octave higher." },
  { id: "bossa-nova-v1", title: "Patio Radio", style: "Bossa nova", bpm: 112, beats: 4, bars: 16, description: "Offbeat plucks and a lilting bass leave room for a soft call and response." },
  { id: "tidal-ambient-v1", title: "Tide Almanac", style: "Ambient", bpm: 66, beats: 4, bars: 16, description: "Slow bass swells and suspended chords, with a few high bells and no drums." },
] as const

type OriginalTemplate = (typeof originalArrangementTemplates)[number]
export type OriginalFamilyId = OriginalTemplate["id"]
function edition<const Id extends string>(original: OriginalTemplate, id: Id, description: string) {
  return { ...original, id, foundationId: original.id, description }
}

export const revisedArrangementTemplates = [
  edition(originalArrangementTemplates[0], "french-house-v2", "A clipped disco hook, a kickless filter break and a bright stop-time return."),
  edition(originalArrangementTemplates[1], "broken-beat-v2", "A late Rhodes and a falling bell trade phrases over a lopsided pocket."),
  edition(originalArrangementTemplates[2], "chamber-waltz-v2", "Glass steps rise over a bowed waltz. A lower string takes the tune at the crest."),
  edition(originalArrangementTemplates[3], "synthwave-v2", "An eighth-note bass motor falls away before a climbing arpeggio brings it back."),
  edition(originalArrangementTemplates[4], "bossa-nova-v2", "Two-bar guitar syncopations, a soft reed and a low answering phrase."),
  edition(originalArrangementTemplates[5], "tidal-ambient-v2", "Staggered swells and a distant bell. A low answering voice rises out of the silence."),
] as const

export const newArrangementTemplates = [
  { id: "two-step-v1", foundationId: "two-step-v1", title: "Switchyard", style: "UK garage", bpm: 132, beats: 4, bars: 20, description: "A skipping sub bass and clipped keys trade places under a two-step beat." },
  { id: "dub-v1", foundationId: "dub-v1", title: "Lantern Sound", style: "Dub", bpm: 76, beats: 4, bars: 16, description: "A one-drop groove with offbeat chords and a reed call that trails into echoes." },
  { id: "trap-v1", foundationId: "trap-v1", title: "Counterweight", style: "Half-time trap", bpm: 144, beats: 4, bars: 20, description: "A bell hangs over a dry half-time snare. A sliding 808 answers the kick after the break." },
] as const
export type StarterFamilyId = OriginalFamilyId | (typeof newArrangementTemplates)[number]["id"]
export const arrangementTemplates = [...revisedArrangementTemplates, ...newArrangementTemplates]
const editions = [...arrangementTemplates, ...originalArrangementTemplates]
export const arrangementTemplateIds = editions.map(template => template.id)
export type ArrangementTemplate = (typeof editions)[number]
export type ArrangementTemplateId = ArrangementTemplate["id"]
export const findArrangementTemplate = (id: unknown) => editions.find(template => template.id === id)
export function starterFamilyId(id: ArrangementTemplateId): StarterFamilyId {
  const template = findArrangementTemplate(id)!
  return "foundationId" in template ? template.foundationId : template.id
}
export const templateStartingDirection = (template: ArrangementTemplate) => "Start from the " + template.title + " arrangement."

export function usesTemplateAsWritten(template: ArrangementTemplate | undefined, direction: unknown, sourceCount: number) {
  return Boolean(template && sourceCount === 0 && direction === templateStartingDirection(template))
}
