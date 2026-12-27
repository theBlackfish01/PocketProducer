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
export const previousArrangementTemplates = [...revisedArrangementTemplates, ...newArrangementTemplates]
function performance<const Id extends string>(source: (typeof previousArrangementTemplates)[number], id: Id, description: string) {
  return { ...source, id, previousId: source.id, description }
}

export const performanceTemplates = [
  performance(revisedArrangementTemplates[0], "french-house-v3", "A clipped disco hook, an octave bass and a suspended turnaround before the kick returns."),
  performance(revisedArrangementTemplates[1], "broken-beat-v3", "Late electric keys slip under a falling bell. A second voice finishes the phrase."),
  performance(revisedArrangementTemplates[2], "chamber-waltz-v3", "A glass melody climbs above the strings. The viola answers as the harmony settles."),
  performance(revisedArrangementTemplates[3], "synthwave-v3", "A pulsing bass falls away. An arpeggio and a rising lead bring the motor back."),
  performance(revisedArrangementTemplates[4], "bossa-nova-v3", "Syncopated plucks and a soft reed trade phrases over a winding bass line."),
  performance(revisedArrangementTemplates[5], "tidal-ambient-v3", "A high bell drifts over slow swells. A lower voice carries the tune between the swells."),
  performance(newArrangementTemplates[0], "two-step-v2", "A skipping sub answers three clipped notes. The last note echoes into the break."),
  performance(newArrangementTemplates[1], "dub-v2", "Offbeat organ, one-drop drums and a reed call that leaves echoes in the gaps."),
  performance(newArrangementTemplates[2], "trap-v2", "A bell rings out alone. Muted keys answer, then a sliding 808 carries the return."),
] as const
export const studioTemplates = [
  { id: "soul-v1", title: "Velvet Hour", style: "Neo-soul", foundationId: "broken-beat-v1", beats: 4, bars: 24, bpm: 80, description: "Late electric piano chords and a warm bass line leave room for a winding reed solo." },
  { id: "liquid-v1", title: "Slipstream", style: "Liquid drum & bass", foundationId: "two-step-v1", beats: 4, bars: 32, bpm: 172, description: "A rolling break under long bass notes. A rising synth line opens into a half-time interlude." },
  { id: "drill-v1", title: "Night Bus", style: "UK drill", foundationId: "trap-v1", beats: 4, bars: 24, bpm: 142, description: "A sparse bell motif over gliding sub bass, displaced snares and a three-step hat pattern." },
  { id: "afro-v1", title: "Sundial", style: "Afro house", foundationId: "french-house-v1", beats: 4, bars: 24, bpm: 121, description: "A wooden mallet plays across the beat. Organ stabs and a second pluck answer in the gaps." },
  { id: "score-v1", title: "The Long Crossing", style: "Cinematic electronic", foundationId: "tidal-ambient-v1", beats: 4, bars: 24, bpm: 94, description: "A low horn theme over bowed chords and a ticking arpeggio, with a wide final swell." }
] as const
export type StudioId = typeof studioTemplates[number]["id"]
export function isStudioEdition(id: string): id is StudioId {
  return studioTemplates.some(t => t.id === id)
}

const returningTemplates = performanceTemplates.map(template => {
  if (template.id === "broken-beat-v3") return { ...template, previousId: template.id, id: "broken-beat-v4" as const,
    description: "A loose kick against a steady backbeat. Warm electric keys and a low brass reply trade places." }
  if (template.id === "trap-v2") return { ...template, previousId: template.id, id: "trap-v3" as const,
    description: "A low bell over a descending 808. A suspended chord hangs until the drums come back." }
  return template
})
export const calibratedTemplates = [...returningTemplates, ...studioTemplates]
export type CalibratedId = typeof calibratedTemplates[number]["id"]
// These scores share instrument patches with the prior edition. Keep both
// scores addressable so a draft always opens with the performance it chose.
const phraseEditions = {
  "french-house-v3": "french-house-v4", "broken-beat-v4": "broken-beat-v5",
  "chamber-waltz-v3": "chamber-waltz-v4", "synthwave-v3": "synthwave-v4",
  "bossa-nova-v3": "bossa-nova-v4", "tidal-ambient-v3": "tidal-ambient-v4",
  "two-step-v2": "two-step-v3", "dub-v2": "dub-v3", "trap-v3": "trap-v4",
  "soul-v1": "soul-v2", "liquid-v1": "liquid-v2", "drill-v1": "drill-v2",
  "afro-v1": "afro-v2", "score-v1": "score-v2"
} as const satisfies Record<CalibratedId, string>
export const arrangementTemplates = calibratedTemplates.map(t => ({ ...t, previousId: t.id, id: phraseEditions[t.id] }))
export const archivedArrangementTemplates = [...originalArrangementTemplates, ...previousArrangementTemplates,
  ...performanceTemplates.filter(t => t.id === "broken-beat-v3" || t.id === "trap-v2"), ...calibratedTemplates]
const editions = [...arrangementTemplates, ...archivedArrangementTemplates]
export const arrangementTemplateIds = editions.map(template => template.id)
export type ArrangementTemplate = (typeof editions)[number]
export type ArrangementTemplateId = ArrangementTemplate["id"]
export const findArrangementTemplate = (id: unknown) => editions.find(template => template.id === id)
export function backingEdition(id: ArrangementTemplateId) {
  return arrangementTemplates.find(t => t.id === id)?.previousId ?? id
}
export function templateCover(id: ArrangementTemplateId) {
  const backing = backingEdition(id)
  return isStudioEdition(backing) ? backing : starterFamilyId(backing)
}
export function starterFamilyId(id: ArrangementTemplateId): StarterFamilyId {
  const template = findArrangementTemplate(id)!
  return "foundationId" in template ? template.foundationId : template.id
}
export const templateStartingDirection = (template: ArrangementTemplate) => "Start from the " + template.title + " arrangement."

export function usesTemplateAsWritten(template: ArrangementTemplate | undefined, direction: unknown, sourceCount: number) {
  return Boolean(template && sourceCount === 0 && direction === templateStartingDirection(template))
}
