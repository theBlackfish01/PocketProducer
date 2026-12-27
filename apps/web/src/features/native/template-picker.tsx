import { useEffect, useId, useRef, useState, type RefObject } from "react"
import { ArrowUpRight, Check, ChevronDown, Pause, Play, X } from "lucide-react"
import { arrangementTemplates, archivedArrangementTemplates, templateCover, type ArrangementTemplate, type ArrangementTemplateId } from "@pocket/core/templates"
import { Button } from "../../components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "../../components/ui/dialog"
import { claimAudioPlayback, releaseAudioPlayback } from "../../lib/audio-coordinator"
import "./template-picker.css"

const clock = (seconds: number) => String(Math.floor(seconds / 60)) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0")
const editionName = (template: ArrangementTemplate) => template.id.endsWith("-v1") ? "Original edition" : "Earlier edition"

function TemplateList({ open, selected, selectedButton, choose }: {
  open: boolean
  selected: ArrangementTemplateId | undefined
  selectedButton: RefObject<HTMLButtonElement | null>
  choose(id: ArrangementTemplateId): void
}) {
  const audio = useRef<HTMLAudioElement>(null)
  const request = useRef(0)
  const [active, setActive] = useState<ArrangementTemplateId | null>(null)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [duration, setDuration] = useState(0)
  const originalSelection = archivedArrangementTemplates.find(template => template.id === selected)
  const titleFor = (template: ArrangementTemplate) => template === originalSelection ? `${template.title} (${editionName(template).toLowerCase()})` : template.title
  const available = originalSelection ? [originalSelection, ...arrangementTemplates] : arrangementTemplates
  const preview = available.find(template => template.id === active)
  const previewTitle = preview ? titleFor(preview) : ""
  const currentRow = useRef<HTMLLIElement>(null)

  useEffect(() => {
    currentRow.current?.scrollIntoView({ block: "nearest" })
  }, [active])

  // Stop audio on close, but let the dialog keep its rows through the exit fade.
  useEffect(() => {
    if (!open) return
    const player = audio.current
    return () => {
      request.current++
      if (player?.hasAttribute("src")) { releaseAudioPlayback(player); player.pause(); player.removeAttribute("src"); player.load() }
    }
  }, [open])

  function toggle(id: ArrangementTemplateId) {
    const player = audio.current
    if (!open || !player) return
    const attempt = ++request.current
    if (active === id && !player.paused) { player.pause(); return }
    if (active !== id || player.error || !player.hasAttribute("src")) {
      player.pause()
      setElapsed(0); setDuration(0); setPlaying(false)
      player.src = "/templates/" + id + ".mp3"
      setActive(id)
    }
    if (player.ended) player.currentTime = 0
    setFailed(false)
    void player.play().catch(() => { if (request.current === attempt) { setFailed(true); setPlaying(false) } })
  }

  return <>
    <audio ref={audio} preload="none" onPlaying={event => { claimAudioPlayback(event.currentTarget); setPlaying(true) }} onPause={event => { releaseAudioPlayback(event.currentTarget); setPlaying(false) }}
      onTimeUpdate={event => setElapsed(event.currentTarget.currentTime)}
      onDurationChange={event => { const value = event.currentTarget.duration; setDuration(Number.isFinite(value) ? value : 0) }}
      onEnded={() => setPlaying(false)} onError={event => { if (event.currentTarget.error) { setFailed(true); setPlaying(false) } }} />
    <ul className="template-list" aria-label="Available templates">
      {available.map(template => {
        const previewing = active === template.id
        const isPlaying = previewing && playing
        const chosen = selected === template.id
        const editionTitle = titleFor(template)
        return <li key={template.id} ref={(active ? previewing : chosen) ? currentRow : undefined} className="template-track" aria-current={chosen ? "true" : undefined} data-playing={isPlaying} data-chosen={chosen}>
          <button type="button" ref={chosen ? selectedButton : undefined} className="template-sleeve template-art" data-cover={templateCover(template.id)}
            aria-label={(isPlaying ? "Pause " : "Play ") + editionTitle} onClick={() => toggle(template.id)}>
            <span className="template-play-symbol">{isPlaying ? <Pause /> : <Play />}</span>
          </button>
          <div className="template-track-copy">
            <p className="template-style">{template.style}{template === originalSelection ? " · " + editionName(template) : ""}</p>
            <h3>{template.title}</h3>
            <p className="template-meta">{template.bpm} BPM · {template.beats}/4 · {template.bars} bars</p>
          </div>
          <p className="template-description">{template.description}</p>
          <Button type="button" variant="outline" size="sm" className="template-use" aria-label={"Use " + editionTitle} onClick={() => choose(template.id)}>
            {chosen ? <><Check />Selected</> : <>Use <ArrowUpRight /></>}
          </Button>
        </li>
      })}
    </ul>
    {preview ? <div className="template-transport" role="group" aria-label="Template preview">
      <Button type="button" className="template-toggle" size="icon" aria-label={playing ? "Pause preview" : "Play preview"} onClick={() => toggle(preview.id)}>
        {playing ? <Pause /> : <Play />}
      </Button>
      <div>
        <strong>{previewTitle}</strong>
        {failed ? <p role="status">Preview unavailable. Press play to retry.</p> : <div className="template-timeline">
          <span>{clock(elapsed)}</span>
          <input type="range" aria-label={"Seek in " + previewTitle} min="0" max={duration || 1} step=".1"
            value={Math.min(elapsed, duration || 1)} disabled={!duration}
            aria-valuetext={clock(elapsed)} onChange={event => { if (audio.current && duration) { const value = Number(event.target.value); audio.current.currentTime = value; setElapsed(value) } }} />
          <span>{duration ? clock(duration) : "–:––"}</span>
        </div>}
      </div>
      {!failed && preview.id !== selected ? <Button type="button" variant="outline" size="sm" className="template-use"
        aria-label={"Use template from player, " + previewTitle} onClick={() => choose(preview.id)}>Use <ArrowUpRight /></Button> : null}
    </div> : null}
  </>
}

export function TemplatePicker({ selected, onChange, disabled }: {
  selected: ArrangementTemplate | undefined; onChange(id: ArrangementTemplateId | null): void; disabled: boolean
}) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const selectedButton = useRef<HTMLButtonElement>(null)
  const detailsId = useId()
  return <div className="template-choice">
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger ref={trigger} aria-label={selected?.title} aria-describedby={selected ? detailsId : undefined}
        render={<Button type="button" variant="outline" size="sm" className="template-trigger" disabled={disabled} />}>
        {selected ? <>
          <span key={selected.id} className="template-art" data-cover={templateCover(selected.id)} aria-hidden="true" />
          <span>{selected.title}
            <small id={detailsId}>{arrangementTemplates.some(t => t.id === selected.id) ? selected.style : editionName(selected)} · <span>{selected.bpm} BPM · {selected.bars} bars</span></small>
          </span>
        </> : <>
          <span className="template-stack" aria-hidden="true">
            <span className="template-art" data-cover="broken-beat-v1" />
            <span className="template-art" data-cover="french-house-v1" />
          </span>
          Choose a template
        </>}
        <ChevronDown aria-hidden="true" />
      </DialogTrigger>
      <DialogContent className="template-library" initialFocus={() => selectedButton.current ?? true}>
        <DialogHeader className="template-header">
          <DialogTitle>Arrangement templates</DialogTitle>
          <DialogDescription>{selected && archivedArrangementTemplates.some(t => t.id === selected.id)
            ? "Earlier editions use reference sounds. Current previews come from Audiotool Studio."
            : "Listen to each arrangement as recorded in Audiotool Studio."}</DialogDescription>
        </DialogHeader>
        <TemplateList open={open} selected={selected?.id} selectedButton={selectedButton} choose={id => { onChange(id); setOpen(false) }} />
      </DialogContent>
    </Dialog>
    {selected ? <Button type="button" size="icon-sm" variant="ghost" className="template-clear" aria-label="Remove template" disabled={disabled} onClick={() => { onChange(null); trigger.current?.focus() }}><X /></Button> : null}
  </div>
}
