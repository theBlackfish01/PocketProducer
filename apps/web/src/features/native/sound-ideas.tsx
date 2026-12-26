import { useEffect, useRef, useState } from "react"
import { AudioWaveform, Drum, Piano, Plus, Waves, Music2, Play, Pause } from "lucide-react"
import type { SoundRecipe } from "../../lib/api"
import { claimAudioPlayback, releaseAudioPlayback } from "../../lib/audio-coordinator"
import { Button } from "../../components/ui/button"

const families = [
  { role: "drums", label: "Drums", icon: Drum },
  { role: "bass", label: "Bass", icon: AudioWaveform },
  { role: "harmony", label: "Keys", icon: Piano },
  { role: "lead", label: "Leads", icon: Music2 },
  { role: "texture", label: "Textures", icon: Waves },
]

export function SoundIdeas({ recipes, choose }: { recipes: SoundRecipe[] | null; choose(recipe: SoundRecipe): void }) {
  const player = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState("")
  const [error, setError] = useState(false)
  useEffect(() => {
    const audio = player.current
    return () => {
      if (!audio) return
      audio.pause()
      releaseAudioPlayback(audio)
      audio.removeAttribute("src")
      audio.load()
    }
  }, [])
  function listen(id: string) {
    const audio = player.current
    if (!audio) return
    if (playing === id) { audio.pause(); return }
    audio.pause()
    setError(false)
    audio.src = "/sounds/" + encodeURIComponent(id) + ".mp3"
    void audio.play().catch((reason: unknown) => { if (!(reason instanceof DOMException && reason.name === "AbortError")) setError(true) })
  }
  const [role, setRole] = useState("")
  const matches = recipes?.filter(recipe => !role || recipe.role === role)
  return <details className="native-palette sound-ideas" onToggle={event => { if (!event.currentTarget.open) player.current?.pause() }}>
    <summary>Explore our sound ideas</summary>
    <audio ref={player} preload="none" onPlaying={event => {
      claimAudioPlayback(event.currentTarget)
      setPlaying(event.currentTarget.src.split("/").pop()!.replace(".mp3", ""))
    }} onPause={event => { releaseAudioPlayback(event.currentTarget); setPlaying("") }} />
    {error ? <p role="status">Preview unavailable. You can still add this sound.</p> : null}
    <p className="side-note">Preview a short example, then add the sound to your prompt. The actual instrument may sound different in Audiotool.</p>
    {!recipes ? <p role="status">Sound ideas are unavailable. Reopen Sounds to try again.</p>
      : !recipes.length ? <p role="status">Loading sound ideas…</p> : <>
        <div className="sound-family-list" role="group" aria-label="Filter sound ideas">
          <Button type="button" variant="outline" size="sm" aria-pressed={!role} onClick={() => setRole("")}>All</Button>
          {families.map(({ role: value, label, icon: Icon }) => recipes.some(recipe => recipe.role === value) &&
            <Button key={value} type="button" variant="outline" size="sm" aria-pressed={role === value} onClick={() => { player.current?.pause(); setRole(value) }}>
              <Icon aria-hidden="true" />{label}
            </Button>)}
        </div>
        <ul className="native-library-results" aria-label="Sound ideas">
          {matches?.map(recipe => <li key={recipe.id}>
            <div>
              <div className="sound-preview-name">
                <Button type="button" size="icon-sm" variant="outline" aria-label={(playing === recipe.id ? "Pause " : "Preview ") + recipe.name} onClick={() => listen(recipe.id)}>
                  {playing === recipe.id ? <Pause /> : <Play />}
                </Button>
                <strong>{recipe.name}</strong>
              </div>
              <small>{recipe.character}</small>
              <details>
                <summary>How it might work</summary>
                <p>{recipe.guidance.register}. {recipe.guidance.articulation}. {recipe.guidance.usefulMotion}.</p>
                <p className="side-note">Watch for {recipe.guidance.failureMode}. Preview uses reference instruments.</p>
              </details>
            </div>
            <Button type="button" size="sm" variant="outline" aria-label={"Add " + recipe.name + " to prompt"} onClick={() => choose(recipe)}>
              <Plus aria-hidden="true" />Add to prompt
            </Button>
          </li>)}
        </ul>
      </>}
  </details>
}
