import { useEffect, useRef, useState, type ReactNode } from "react"
import { ArrowRight, Headphones, Plus, Sparkles, Undo2, X, AudioLines } from "lucide-react"
import { Button } from "../../components/ui/button"
import { Textarea } from "../../components/ui/textarea"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "../../components/ui/dialog"
import { api, type ProducerModelOption } from "../../lib/api"
import { RepositoryLink } from "../../components/repository-link"
import type { ArrangementTemplate, ArrangementTemplateId } from "@pocket/core/templates"
import { TemplatePicker } from "./template-picker"

interface Props {
  projectId: string; headId: string | null; direction: string; onDirection(value: string): void
  revision: boolean; active: boolean; busy: boolean; canSubmit: boolean; onSubmit(model: string): void
  sectionId: string | null; partId: string | null; protectedPartIds: string[]; sourceIds: string[]
  sections: Array<{ id: string; name: string }>; onSection(id: string | null): void
  partName: string | undefined; clearPart(): void; protectedNames: string[]
  profile: "standard" | "extended"; onProfile(value: "standard" | "extended"): void
  children?: ReactNode
  /** Why the last submission could not start, shown beside the submit button. */
  issue?: string | null
  onAddSound?(): void
  onPlaybackHelp(): void
  selectedTemplate: ArrangementTemplate | undefined
  onTemplate(id: ArrangementTemplateId | null): void
}

const prompts = [
  ["New groove", "Vary the drum groove and bass rhythm while keeping the melody."],
  ["Fuller sound", "Add a quiet supporting voice and a stronger low end. Leave room for the hook."],
  ["Simplify", "Thin the accompaniment and leave more air between phrases."],
] as const

// Preserve the existing draft and API format, including when recovering an old session.
function splitSounds(value: string) {
  const sounds: { line: string; name: string }[] = []
  const text = value.split("\n").filter(line => {
    const match = /^Explore the ([^()\n]{1,60}) sound \([a-z0-9-]+\) for the (?:bass|lead|harmony|texture|drums), and adapt its character to this piece\.$/.exec(line)
    if (match) sounds.push({ line, name: match[1] })
    return !match
  }).join("\n")
  return { sounds, text }
}

export function DirectionComposer(props: Props) {
  const { sounds, text } = splitSounds(props.direction)
  const suffix = sounds.map(s => s.line).join("\n")
  const combine = (words: string) => [words, suffix].filter(Boolean).join("\n")
  const suggest = (words: string) => {
    props.onDirection(combine(words))
    requestAnimationFrame(() => document.getElementById("native-direction")?.focus())
  }
  const [models, setModels] = useState<ProducerModelOption[]>([])
  const [modelsFailed, setModelsFailed] = useState(false)
  const [availabilityAttempt, setAvailabilityAttempt] = useState(0)
  useEffect(() => {
    let controller: AbortController | undefined
    const refresh = () => {
      controller?.abort()
      const request = new AbortController(); controller = request
      void api.producerModels(request.signal).then((data) => {
        if (!Array.isArray(data.models) || !data.models.some(model => model.id === "gpt-6-luna")) throw new Error("Model list unavailable")
        if (!request.signal.aborted) { setModels(data.models); setModelsFailed(false) }
      }).catch(() => { if (!request.signal.aborted) setModelsFailed(true) })
    }
    refresh()
    window.addEventListener("focus", refresh)
    const interval = window.setInterval(() => { if (!document.hidden) refresh() }, 30_000)
    return () => { controller?.abort(); window.removeEventListener("focus", refresh); window.clearInterval(interval) }
  }, [props.projectId, props.active, availabilityAttempt])
  const effectiveModel = "gpt-6-luna"
  const luna = models.find((model) => model.id === effectiveModel)
  const modelUnavailable = modelsFailed || !luna?.available
  const allUnavailable = !modelsFailed && Boolean(luna && !luna.available)
  const userLimited = luna?.reason === "user"
  const helperUnavailable = modelUnavailable
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [draftOpen, setDraftOpen] = useState(false)
  const [announcement, setAnnouncement] = useState("")
  const scope = JSON.stringify([props.projectId, props.headId, props.sectionId, props.partId, props.protectedPartIds, props.sourceIds, ...(props.selectedTemplate ? [props.selectedTemplate.id] : [])])
  const undoKey = `pocket-producer:prompt-edit:${props.projectId}`
  const [undo, setUndo] = useState<{ original: string; suggestion: string } | null>(() => {
    try {
      const value = JSON.parse(sessionStorage.getItem(undoKey) ?? "null") as { scope?: string; original?: unknown; suggestion?: unknown } | null
      return value?.scope === scope && typeof value.original === "string" && value.original.length <= 32_768 && typeof value.suggestion === "string" && value.suggestion.length <= 32_768 ? { original: value.original, suggestion: value.suggestion } : null
    } catch { return null }
  })
  const controller = useRef<AbortController | null>(null)
  const recent = useRef<string[]>([])
  const previousScope = useRef(scope)
  const current = useRef({ scope, direction: props.direction })
  current.current = { scope, direction: props.direction }
  useEffect(() => () => { controller.current?.abort() }, [])
  useEffect(() => {
    if (previousScope.current === scope) return
    previousScope.current = scope
    controller.current?.abort(); controller.current = null; setPending(false); setMessage(null); setUndo(null)
  }, [scope])
  useEffect(() => {
    try { if (undo) sessionStorage.setItem(undoKey, JSON.stringify({ scope, ...undo })); else sessionStorage.removeItem(undoKey) } catch { /* Writing a suggestion still works when browser storage is unavailable. */ }
  }, [scope, undo, undoKey])
  const assist = async () => {
    if (controller.current) return
    const capture = { ...current.current }
    const request = new AbortController(); controller.current = request
    setPending(true); setMessage(null)
    try {
      const result = await api.assistPrompt(props.projectId, {
        mode: props.direction.trim() ? "rewrite" : "inspire", direction: props.direction,
        expectedHeadId: props.headId, sectionId: props.sectionId, partId: props.partId,
        protectedPartIds: props.protectedPartIds, sourceIds: props.sourceIds, recent: recent.current,
      }, crypto.randomUUID(), request.signal)
      if (request.signal.aborted || current.current.scope !== capture.scope || current.current.direction !== capture.direction) return
      setUndo({ original: capture.direction, suggestion: result.prompt }); props.onDirection(result.prompt)
      recent.current = [...recent.current, result.prompt].slice(-3)
      setAnnouncement(result.provenance === "fixture" ? "Test suggestion added. You can edit it." : "Prompt updated. You can edit it or undo.")
    } catch {
      if (!request.signal.aborted) setMessage("Prompt help couldn't finish. Your words are unchanged; you can keep writing.")
    } finally {
      if (controller.current === request) { controller.current = null; setPending(false) }
    }
  }
  return <section className="direction-section" aria-labelledby="direction-heading">
    <div className={!props.active && !props.revision ? "sr-only" : "section-heading"}><h2 id="direction-heading">{props.active ? "Next change" : props.revision ? "What would you like to change?" : "Your direction"}</h2></div>
    {props.children}
    <span className="sr-only" role="status">{announcement}</span>
    {props.active ? <Button type="button" variant="ghost" aria-expanded={draftOpen} aria-controls="next-direction-form" onClick={() => setDraftOpen((value) => !value)}>{draftOpen ? "Close draft" : props.direction.trim() ? "Edit next change" : "Draft next change"}</Button> : null}
    <form id="next-direction-form" hidden={props.active && !draftOpen} className="composer native-composer" onSubmit={(event) => { event.preventDefault(); if (!props.active && !pending && props.canSubmit && !modelUnavailable) props.onSubmit(effectiveModel) }}>
      {props.revision ? <div className="direction-scope"><label>Change scope <select aria-label="Change scope" value={props.sectionId ?? ""} onChange={(event) => props.onSection(event.target.value || null)} disabled={props.busy}><option value="">Whole piece</option>{props.sections.map((section, index) => <option key={section.id} value={section.id} title={section.name}>{String(index + 1).padStart(2, "0")} · {section.name.length > 28 ? `${section.name.slice(0, 27)}…` : section.name}</option>)}</select></label>{props.partName ? <Button type="button" variant="ghost" size="sm" onClick={props.clearPart} aria-label={`Clear change target ${props.partName}`}>{props.partName} ×</Button> : null}</div> : null}
      {!props.revision && !props.active ? <TemplatePicker selected={props.selectedTemplate} onChange={props.onTemplate} disabled={props.busy || pending} /> : null}
      {!props.active && !text.trim() && props.selectedTemplate ? <div className="direction-ideas">
        <span>{sounds.length || props.sourceIds.length ? "Adapt this template" : "Blank uses the original"}</span>
        <button type="button" disabled={props.busy || pending} onClick={() => suggest("Build on this arrangement. Keep its main theme and add a new variation for the return.")}>Build on it</button>
        <button type="button" disabled={props.busy || pending} onClick={() => suggest("Reimagine this arrangement. Write a new melody over the groove and give the final section a different feel.")}>Reimagine</button>
      </div> : null}
      {!props.active && props.revision && !props.partId && !props.direction.trim() ? <div className="direction-ideas">
        {prompts.map(([label, words]) => <button key={label} type="button" disabled={props.busy || pending} onClick={() => suggest(words)}>{label}</button>)}
      </div> : null}
      {sounds.length ? <div className="direction-ideas" role="group" aria-label="Selected sounds">
        {sounds.map(({name}, index) => <button key={index} aria-label={"Remove " + name} type="button" disabled={props.busy || pending}
          onClick={() => props.onDirection([text, ...sounds.filter((_, i) => i !== index).map(s => s.line)].filter(Boolean).join("\n"))}>
          <AudioLines size={14} />{name}<X size={13} />
        </button>)}
      </div> : null}
      <label htmlFor="native-direction" className="sr-only">Describe your arrangement</label>
      <Textarea id="native-direction" value={text} maxLength={Math.max(0,32_768 - suffix.length - (suffix ? 1 : 0))} onChange={(event) => {
        controller.current?.abort(); controller.current = null; setPending(false); setMessage(null); props.onDirection(combine(event.target.value))
      }} placeholder={props.revision ? "A little more movement here. Keep the bass and melody…" : props.selectedTemplate ? "What would you change? Leave this blank to start with the template as arranged." : "Try “Warm house chords, a shuffling beat and a bassline that drops out before the hook.”"} disabled={props.busy} />
      {props.protectedNames.length ? <p className="direction-kept">Keep unchanged: {props.protectedNames.join(", ")}</p> : null}
      <div className="direction-footer"><div className="prompt-helper-actions">
        {!props.active && !helperUnavailable && (props.direction.trim() || !props.revision) ? <Button type="button" variant="ghost" size="sm" aria-label={pending ? undefined : props.direction.trim() ? "Rewrite prompt" : "Inspire me"} onClick={() => void assist()} disabled={props.busy || pending}><Sparkles size={15} />{pending ? props.direction.trim() ? "Rewriting…" : "Finding an idea…" : props.direction.trim() ? "Rewrite" : "Inspire me"}</Button> : null}
        {pending ? <Button type="button" size="sm" variant="ghost" onClick={() => { controller.current?.abort(); controller.current = null; setPending(false) }}>Cancel</Button> : null}
        {undo && props.direction === undo.suggestion ? <Button type="button" variant="ghost" size="sm" aria-label="Undo rewrite" onClick={() => { props.onDirection(undo.original); setUndo(null); setMessage(null) }}><Undo2 size={14} />Undo</Button> : null}
        {props.onAddSound && !props.active ? <Button type="button" variant="ghost" size="sm" onClick={props.onAddSound}><Plus size={15} />{props.sourceIds.length ? `Sounds (${props.sourceIds.length})` : "Add sound"}</Button> : null}
        {!props.active ? <Button type="button" variant="ghost" size="sm" onClick={() => setOptionsOpen(true)}>Options</Button> : null}
        <Button type="button" variant="ghost" size="sm" onClick={props.onPlaybackHelp}><Headphones size={15} />How to listen</Button>
      </div>
      {!props.active && props.issue ? <p id="direction-issue" className="direction-issue" role="alert">{props.issue}</p> : null}
      {!props.active ? <Button className="direction-submit" type="submit" disabled={pending || !props.canSubmit || modelUnavailable}><Sparkles size={16} />{props.busy ? "Starting…" : props.revision ? "Make this change" : "Create arrangement"}<ArrowRight size={16} /></Button> : null}
      </div>
      {!props.active && allUnavailable ? <div className="demo-availability" role="status"><p>{userLimited ? "You've reached your demo usage limit. Your saved arrangements are still available." : luna?.reason === "configuration" ? "Creation is temporarily unavailable. Your saved arrangements are still available." : "The shared demo allowance is unavailable. Your saved arrangements are still available."}</p><RepositoryLink /></div> : null}
      {!props.active && modelUnavailable && !allUnavailable ? <div className="demo-availability" role="status"><p>{modelsFailed || models.length ? "Could not check creation availability. Your words are unchanged." : "Checking creation availability…"}</p>{modelsFailed || models.length ? <Button type="button" variant="ghost" size="sm" onClick={() => { setModelsFailed(false); setModels([]); setAvailabilityAttempt(value => value + 1) }}>Check again</Button> : null}</div> : null}
      {undo && props.direction !== undo.suggestion ? <details className="prompt-original"><summary>Original direction</summary><p>{undo.original || "The direction was empty."}</p></details> : null}
      {message ? <p className="prompt-helper-message" role="status">{message}</p> : null}
      {props.direction.length > 30_000 ? <small>{props.direction.length.toLocaleString()} / 32,768</small> : null}
    </form>
    <Dialog open={optionsOpen} onOpenChange={setOptionsOpen}><DialogContent><DialogHeader><DialogTitle>Creation options</DialogTitle><DialogDescription>Choose how much detail to explore. Native arrangements support up to 128 bars. Generated singing is not available; you can add your own vocal audio.</DialogDescription></DialogHeader><label className="direction-options">Depth <select value={props.profile} disabled={props.active || props.busy} onChange={(event) => props.onProfile(event.target.value as Props["profile"])}><option value="standard">Focused arrangement</option><option value="extended">Detailed composition</option></select></label></DialogContent></Dialog>
  </section>
}
