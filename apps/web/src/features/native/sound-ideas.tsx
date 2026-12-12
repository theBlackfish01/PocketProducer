import { useState } from "react"
import { AudioWaveform, Drum, Piano, Plus, Waves, Music2 } from "lucide-react"
import type { SoundRecipe } from "../../lib/api"
import { Button } from "../../components/ui/button"

const families = [
  { role: "drums", label: "Drums", icon: Drum },
  { role: "bass", label: "Bass", icon: AudioWaveform },
  { role: "harmony", label: "Keys", icon: Piano },
  { role: "lead", label: "Leads", icon: Music2 },
  { role: "texture", label: "Textures", icon: Waves },
]

export function SoundIdeas({ recipes, choose }: { recipes: SoundRecipe[] | null; choose(recipe: SoundRecipe): void }) {
  const [role, setRole] = useState("")
  const matches = recipes?.filter(recipe => !role || recipe.role === role)
  return <details className="native-palette sound-ideas">
    <summary>Explore our sound ideas</summary>
    <p className="side-note">Add a sound to your prompt. These are editable instrument settings. Listen in Audiotool after copying your arrangement.</p>
    {!recipes ? <p role="status">Sound ideas are unavailable. Reopen Sounds to try again.</p>
      : !recipes.length ? <p role="status">Loading sound ideas…</p> : <>
        <div className="sound-family-list" role="group" aria-label="Filter sound ideas">
          <Button type="button" variant="outline" size="sm" aria-pressed={!role} onClick={() => setRole("")}>All</Button>
          {families.map(({ role: value, label, icon: Icon }) => recipes.some(recipe => recipe.role === value) &&
            <Button key={value} type="button" variant="outline" size="sm" aria-pressed={role === value} onClick={() => setRole(value)}>
              <Icon aria-hidden="true" />{label}
            </Button>)}
        </div>
        <ul className="native-library-results" aria-label="Sound ideas">
          {matches?.map(recipe => <li key={recipe.id}>
            <div>
              <strong>{recipe.name}</strong>
              <small>{recipe.character}</small>
              <details>
                <summary>How it might work</summary>
                <p>{recipe.guidance.register}. {recipe.guidance.articulation}. {recipe.guidance.usefulMotion}.</p>
                <p className="side-note">Watch for {recipe.guidance.failureMode}. This idea has not been auditioned.</p>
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
