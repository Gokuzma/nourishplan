import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useRecipes } from '../../hooks/useRecipes'
import { tagKey } from '../../utils/recipeFilters'

interface RecipeTagsSettingProps {
  recipeId: string
  tags: string[]
}

/**
 * The household's own tags on a recipe (Christmas, Family Recipe), for
 * finding it under the Cookbook's Filters. They do not change the planning.
 */
export function RecipeTagsSetting({ recipeId, tags }: RecipeTagsSettingProps) {
  const queryClient = useQueryClient()
  const { data: recipes } = useRecipes()
  const [typed, setTyped] = useState('')
  const save = useMutation({
    mutationFn: async (next: string[]) => {
      const { error } = await supabase.from('recipes').update({ tags: next }).eq('id', recipeId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recipes'] })
      queryClient.invalidateQueries({ queryKey: ['recipe', recipeId] })
    },
  })

  // Tags used on other recipes, offered as they are spelled there
  const known = new Map<string, string>()
  for (const recipe of recipes ?? []) for (const tag of recipe.tags ?? []) if (!known.has(tagKey(tag))) known.set(tagKey(tag), tag.trim())
  const suggestions = [...known.values()].filter(tag => !tags.some(own => tagKey(own) === tagKey(tag))).sort((a, b) => a.localeCompare(b))

  function add() {
    const tag = typed.trim().replace(/\s+/g, ' ').slice(0, 40)
    setTyped('')
    if (!tag || tags.some(own => tagKey(own) === tagKey(tag))) return
    // A tag already used elsewhere keeps the spelling it has there
    save.mutate([...tags, known.get(tagKey(tag)) ?? tag])
  }

  return (
    <div className="flex flex-col gap-2 py-3 border-t border-accent/20" data-testid="recipe-tags-setting">
      <div className="flex flex-col">
        <label htmlFor="recipe-tag-input" className="text-sm font-medium text-text font-sans">Tags</label>
        <span className="text-xs text-text/50 font-sans">
          Your own labels, like Christmas or Family Recipe, for finding it under Filters on the Recipes page
          {save.isError && <span role="alert" className="text-red-600"> · could not save, try again</span>}
        </span>
      </div>
      {tags.length > 0 && (
        <div className="flex gap-1 flex-wrap">
          {tags.map(tag => (
            <span key={tagKey(tag)} className="chip">
              {tag}
              <button
                type="button"
                aria-label={`Remove the tag ${tag}`}
                disabled={save.isPending}
                onClick={() => save.mutate(tags.filter(own => tagKey(own) !== tagKey(tag)))}
                style={{ background: 'none', border: 0, cursor: 'pointer', color: 'inherit', padding: '0 0 0 4px', font: 'inherit' }}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <form className="flex gap-2" onSubmit={event => { event.preventDefault(); add() }}>
        <input
          id="recipe-tag-input"
          type="text"
          list="recipe-tag-suggestions"
          value={typed}
          onChange={event => setTyped(event.target.value)}
          placeholder="Add a tag"
          maxLength={40}
          className="flex-1 min-w-0 rounded-[--radius-btn] border border-secondary bg-background px-2 py-1.5 text-sm text-text"
        />
        <datalist id="recipe-tag-suggestions">
          {suggestions.map(tag => <option key={tagKey(tag)} value={tag} />)}
        </datalist>
        <button type="submit" className="btn btn-sm" disabled={!typed.trim() || save.isPending}>Add</button>
      </form>
    </div>
  )
}
