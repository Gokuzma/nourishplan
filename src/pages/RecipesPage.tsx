import { useMemo, useState } from 'react'
import { useIngredientUnitBackfill } from '../hooks/useIngredientUnitBackfill'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useHousehold } from '../hooks/useHousehold'
import { useRecipes, useCreateRecipe, useDeleteRecipe } from '../hooks/useRecipes'
import { FreezerBadge } from '../components/plan/FreezerBadge'
import { AddToPlanButton } from '../components/recipe/AddToPlanButton'
import { ImportRecipeModal }from '../components/recipe/ImportRecipeModal'
import { FillGapsModal } from '../components/recipe/FillGapsModal'
import { DiscoverRecipesModal } from '../components/recipe/DiscoverRecipesModal'
import { RecipeHelperPanel } from '../components/recipe/RecipeHelperPanel'
import { UseUpNoRecipe } from '../components/recipe/UseUpNoRecipe'
import { MealIdeas } from '../components/recipe/MealIdeas'
import { Nameplate, StoryHead, Rule } from '../components/editorial'
import { RecipeFilterBar } from '../components/recipe/RecipeFilterBar'
import { useRecipeFacts } from '../hooks/useRecipeFacts'
import { NO_FILTERS, filterRecipes, tagKey, type RecipeFilters } from '../utils/recipeFilters'
import { DIET_LABEL, recipeDiet } from '../utils/recipeDiet'
import { detectUnderSuppliedSlots, isNotAMeal } from '../utils/recipeSupply'
import { postSystemNote } from '../utils/systemNote'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

function relativeTime(isoString: string): string {
  const diffMs = Date.now() - new Date(isoString).getTime()
  const days = Math.floor(diffMs / 86400000)
  if (days < 0) return 'today'
  if (days === 0) return 'today'
  if (days === 1) return '1 day ago'
  if (days < 30) return `${days} days ago`
  const months = Math.floor(days / 30)
  return months === 1 ? '1 month ago' : `${months} months ago`
}

const FILTERS_KEY = 'recipes-filters'

export function RecipesPage() {
  useIngredientUnitBackfill()
  const navigate = useNavigate()
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const { data: recipes, isPending } = useRecipes()
  const createRecipe = useCreateRecipe()
  const deleteRecipe = useDeleteRecipe()
  const queryClient = useQueryClient()
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)
  // Search, filters and sort order for the list
  // The search, filters and sort are kept for the visit, so coming back from a
  // recipe shows the same list
  const [filters, setFiltersState] = useState<RecipeFilters>(() => {
    try {
      const kept = sessionStorage.getItem(FILTERS_KEY)
      return kept ? { ...NO_FILTERS, ...(JSON.parse(kept) as Partial<RecipeFilters>) } : NO_FILTERS
    } catch {
      return NO_FILTERS
    }
  })
  function setFilters(next: RecipeFilters) {
    setFiltersState(next)
    try {
      sessionStorage.setItem(FILTERS_KEY, JSON.stringify(next))
    } catch {
      // Private windows may refuse storage; the filters still work for this view
    }
  }
  const recipeIds = useMemo(() => (recipes ?? []).map(recipe => recipe.id), [recipes])
  const facts = useRecipeFacts(recipeIds)
  // Recipes with feedback from the table that nobody has dealt with yet (a low rating, or something written)
  const { data: openFeedback } = useQuery({
    queryKey: ['recipe-feedback', 'open', membership?.household_id],
    queryFn: async (): Promise<{ toFix: string[]; deleteAsked: string[] }> => {
      const { data, error } = await supabase
        .from('recipe_ratings')
        .select('recipe_id, rating, feedback, delete_requested, addressed_at' as 'recipe_id, rating')
        .eq('household_id', membership!.household_id)
        .is('addressed_at' as 'recipe_id', null)
      if (error) throw error
      const rows = (data ?? []) as unknown as { recipe_id: string; rating: number; feedback: string | null; delete_requested: boolean }[]
      return {
        toFix: [...new Set(rows.filter(row => row.feedback || row.rating <= 3 || row.delete_requested).map(row => row.recipe_id))],
        // Someone ticked "Ask for this recipe to be deleted" when rating it
        deleteAsked: [...new Set(rows.filter(row => row.delete_requested).map(row => row.recipe_id))],
      }
    },
    enabled: !!membership?.household_id,
  })
  const toFix = useMemo(() => new Set((openFeedback?.toFix ?? []).filter(id => (recipes ?? []).some(recipe => recipe.id === id))), [openFeedback, recipes])
  const deleteAsked = useMemo(() => new Set(openFeedback?.deleteAsked ?? []), [openFeedback])
  const [fixOnly, setFixOnly] = useState(false)
  const shownRecipes = useMemo(() => {
    const shown = filterRecipes(recipes ?? [], filters, facts)
    return fixOnly && toFix.size > 0 ? shown.filter(recipe => toFix.has(recipe.id)) : shown
  }, [recipes, filters, facts, fixOnly, toFix])
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [fillGapsOpen, setFillGapsOpen] = useState(false)
  const [discoverOpen, setDiscoverOpen] = useState(false)
  // Foods to use up that Discover was opened for, to start its search with them
  const [discoverFor, setDiscoverFor] = useState<string[]>([])
  // Discover opened for recipes from what is in the house
  const [discoverHouse, setDiscoverHouse] = useState(false)
  const [helperOpen, setHelperOpen] = useState(false)

  const isAdmin = membership?.role === 'admin'
  const recipeCount = recipes?.length ?? 0
  const lastEdited = recipes && recipes.length > 0
    ? relativeTime(recipes.reduce((a, b) => (a.created_at > b.created_at ? a : b)).created_at)
    : null

  async function handleCreate() {
    const recipe = await createRecipe.mutateAsync({ name: 'Untitled Recipe', servings: 1 })
    navigate(`/recipes/${recipe.id}`)
  }

  function handleImportSuccess(recipeId: string) {
    setImportModalOpen(false)
    navigate(`/recipes/${recipeId}`)
  }

  async function handleDelete(id: string) {
    try {
      const name = recipes?.find(recipe => recipe.id === id)?.name
      await deleteRecipe.mutateAsync(id)
      if (name) {
        postSystemNote(membership?.household_id, session?.user.id, `deleted recipe: ${name}`)
          .then(() => queryClient.invalidateQueries({ queryKey: ['household-notes', membership?.household_id] }))
      }
      setDeleteConfirm(null)
    } catch {
      // The confirmation stays open and says so (see below): a failed delete is never silent
    }
  }

  // The household's tags, most used first; one entry per tag whatever its capitals
  const tagCounts = useMemo(() => {
    const byKey = new Map<string, { tag: string; count: number }>()
    for (const recipe of recipes ?? []) {
      for (const tag of new Set((recipe.tags ?? []).map(tagKey))) {
        const original = (recipe.tags ?? []).find(t => tagKey(t) === tag) ?? tag
        const entry = byKey.get(tag) ?? { tag: original.trim(), count: 0 }
        byKey.set(tag, { ...entry, count: entry.count + 1 })
      }
    }
    return [...byKey.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
  }, [recipes])

  // Breakfast, lunch, dinner or snacks with too few recipes to fill a week
  const hasGaps = useMemo(() => recipes !== undefined && detectUnderSuppliedSlots(recipes).length > 0, [recipes])

  // Mains not yet marked with what they need on the side
  const sidesToCheck = (recipes ?? []).filter(recipe =>
    !recipe.needs_side && !isNotAMeal(recipe.meal_types)
  ).length

  function canDelete(createdBy: string) {
    return isAdmin || createdBy === session?.user.id
  }

  return (
    <div className="paper px-4 md:px-8 pt-4 md:pt-6 pb-24 md:pb-8 font-sans">
      {/* Nameplate — desktop only */}
      <div className="hidden md:block">
        <Nameplate
          left={`${recipeCount} ${recipeCount === 1 ? 'recipe' : 'recipes'} on file`}
          title={<>The <span className="amp">Cookbook</span></>}
          right={lastEdited ? `Last added ${lastEdited}` : 'Empty cookbook'}
        />
      </div>

      {/* Story head */}
      <StoryHead
        kicker="LIBRARY"
        headline="The Cookbook"
        byline={recipeCount > 0 ? `${recipeCount} on file` : 'Build the cookbook'}
        size="sm"
      />

      {/* Toolbar */}
      <div className="flex items-center justify-end gap-2 flex-wrap mt-4 mb-2 no-print">
        {/* Feedback waiting on a recipe: a count to clear, and the way to those recipes */}
        {toFix.size > 0 && (
          <button
            onClick={() => setFixOnly(only => !only)}
            aria-pressed={fixOnly}
            className="btn btn-sm"
            data-testid="recipes-to-fix"
            style={{ borderColor: 'var(--sky)', color: fixOnly ? 'var(--on-accent-dark)' : 'var(--ink)', background: fixOnly ? 'var(--sky)' : undefined }}
          >
            <span aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 18, height: 18, padding: '0 5px', borderRadius: 9, background: fixOnly ? 'var(--on-accent-dark)' : 'var(--sky)', color: fixOnly ? 'var(--sky)' : 'var(--on-accent-dark)', fontSize: 11, fontWeight: 700, marginRight: 6 }}>{toFix.size}</span>
            {fixOnly ? 'Show all recipes' : `${toFix.size === 1 ? 'Recipe' : 'Recipes'} to fix`}
          </button>
        )}
        {/* Which meals need a side dish, so Generate Plan can add one */}
        <button
          onClick={() => navigate('/recipes/sides')}
          className="btn btn-sm"
          data-testid="recipes-side-needs"
          title="Say which meals need a side dish; Generate Plan adds one to those meals"
          // Meals still to decide: a count badge, like "Recipes to fix"
          style={sidesToCheck > 0 ? { borderColor: 'var(--sky)' } : undefined}
        >
          {sidesToCheck > 0 && (
            <span aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 18, height: 18, padding: '0 5px', borderRadius: 9, background: 'var(--sky)', color: 'var(--on-accent-dark)', fontSize: 11, fontWeight: 700, marginRight: 6 }}>{sidesToCheck}</span>
          )}
          Which meals need a side
          {sidesToCheck > 0 && <span className="sr-only"> ({sidesToCheck} to decide)</span>}
        </button>
        <button
          onClick={() => setHelperOpen(true)}
          className="btn btn-sm"
        >
          Recipe helper
        </button>
        <button
          onClick={() => { setDiscoverFor([]); setDiscoverOpen(true) }}
          className="btn btn-sm"
        >
          Discover
        </button>
        {/* Only while a meal is short of recipes */}
        {hasGaps && (
          <button
            onClick={() => setFillGapsOpen(true)}
            className="btn btn-sm"
          >
            Fill recipe gaps
          </button>
        )}
        <button
          onClick={() => setImportModalOpen(true)}
          className="btn btn-sm"
        >
          Import recipe
        </button>
        <button
          onClick={handleCreate}
          disabled={createRecipe.isPending}
          className="btn btn-primary btn-sm"
        >
          {createRecipe.isPending ? 'Creating…' : '+ New recipe'}
        </button>
      </div>

      <Rule />

      {/* Recipes the planner suggested, kept until added or dismissed */}
      {recipeCount > 0 && (
        <MealIdeas onFromWhatWeHave={() => { setDiscoverFor([]); setDiscoverHouse(true); setDiscoverOpen(true) }} />
      )}

      {/* Food to use up that no recipe calls for: the planner cannot place it */}
      {recipeCount > 0 && (
        <UseUpNoRecipe
          ingredientsByRecipe={facts.ingredients}
          onFind={names => { setDiscoverFor(names); setDiscoverOpen(true) }}
        />
      )}

      {/* Recipe list */}
      {isPending ? (
        <div className="flex flex-col gap-3 mt-3">
          {[1, 2, 3].map(i => (
            <div key={i} className="h-14 bg-paper-2 animate-pulse" style={{ border: '1px solid var(--rule-soft)' }} />
          ))}
        </div>
      ) : !recipes || recipes.length === 0 ? (
        <div className="py-12 text-center">
          <p className="serif-italic text-base" style={{ color: 'var(--ink-dim)' }}>
            No recipes yet — the fastest start is a Discover pass.
          </p>
          <button
            type="button"
            onClick={() => setDiscoverOpen(true)}
            className="btn btn-primary btn-sm mt-4"
          >
            Discover recipes
          </button>
        </div>
      ) : (
        <div role="list" className="mt-1">
          <RecipeFilterBar filters={filters} onChange={setFilters} shown={shownRecipes.length} total={recipes.length} tagCounts={tagCounts} />
          <Rule variant="soft" />
          {shownRecipes.length === 0 && (
            <p className="serif-italic py-8 text-center" style={{ fontSize: 15, color: 'var(--ink-dim)' }}>
              No recipe matches. Try fewer words or clear a filter.
            </p>
          )}
          {shownRecipes.map((recipe) => (
            <div key={recipe.id} role="listitem">
              <div
                className="grid items-center gap-4 py-3 px-1 cursor-pointer hover:bg-paper-2 transition-colors"
                style={{ gridTemplateColumns: '1fr auto' }}
                onClick={() => navigate(`/recipes/${recipe.id}`)}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="serif text-lg" style={{ letterSpacing: '-0.01em' }}>{recipe.name}</span>
                    {recipe.freezer_friendly === true && <FreezerBadge variant="compact" />}
                    {deleteAsked.has(recipe.id) && <span className="mono" data-testid="recipe-delete-asked" style={{ fontSize: 9, letterSpacing: '0.14em', textTransform: 'uppercase', padding: '1px 6px', background: 'var(--tomato)', color: '#fff' }}>Asked to delete</span>}
                    {toFix.has(recipe.id) && !deleteAsked.has(recipe.id) && <span className="mono" data-testid="recipe-has-feedback" style={{ fontSize: 9, letterSpacing: '0.14em', textTransform: 'uppercase', padding: '1px 6px', background: 'var(--sky)', color: 'var(--on-accent-dark)' }}>Feedback to work in</span>}
                  </div>
                  {recipe.description && (
                    <p className="serif-italic" style={{ fontSize: 13, color: 'var(--ink-dim)' }}>{recipe.description}</p>
                  )}
                  <p className="mono mt-0.5" style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>
                    {recipe.servings} serving{recipe.servings !== 1 ? 's' : ''}
                    {(() => {
                      const macros = facts.macros?.get(recipe.id)
                      return macros && macros.calories > 0 ? ` · ${Math.round(macros.calories)} kcal · P ${Math.round(macros.protein)}g` : ''
                    })()}
                    {(() => {
                      const rating = facts.ratings?.get(recipe.id)
                      return rating ? ` · ★ ${rating.toFixed(1)}` : ''
                    })()}
                    {(() => {
                      const diet = recipeDiet(recipe, facts.ingredients?.get(recipe.id))
                      return diet && diet !== 'neither' ? ` · ${DIET_LABEL[diet]}` : ''
                    })()}
                    {' '}· created {relativeTime(recipe.created_at)}
                  </p>
                  {(recipe.tags ?? []).length > 0 && (
                    <div className="flex gap-1 flex-wrap mt-1" data-testid="recipe-tags">
                      {(recipe.tags ?? []).map(tag => <span key={tagKey(tag)} className="chip">{tag}</span>)}
                    </div>
                  )}
                  {recipe.notes && (
                    <p className="text-xs mt-1 truncate" style={{ color: 'var(--ink-soft)' }}>{recipe.notes}</p>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <AddToPlanButton recipeId={recipe.id} recipeName={recipe.name} compact />
                  {canDelete(recipe.created_by) && (
                    <button
                      onClick={e => { e.stopPropagation(); setDeleteConfirm(recipe.id) }}
                      className="shrink-0 p-2 transition-colors"
                      style={{ color: 'var(--ink-soft)' }}
                      title="Delete recipe"
                      aria-label="Delete recipe"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
              {deleteConfirm === recipe.id && (
                <div className="flex items-center gap-2 text-xs px-4 py-2" style={{ background: 'var(--paper-2)', borderTop: '1px dashed var(--rule-c)' }}>
                  <span className="flex-1" style={{ color: 'var(--ink-dim)' }}>Delete {recipe.name.slice(0, 30)}?</span>
                  <button onClick={e => { e.stopPropagation(); handleDelete(recipe.id) }} disabled={deleteRecipe.isPending} className="btn btn-sm" style={{ color: 'var(--sky)', borderColor: 'var(--sky)' }}>
                    {deleteRecipe.isPending ? 'Deleting…' : 'Yes, delete'}
                  </button>
                  <button onClick={e => { e.stopPropagation(); setDeleteConfirm(null) }} className="btn btn-sm">Keep it</button>
                  {deleteRecipe.isError && (
                    <span role="alert" className="text-red-600">Could not delete it. Check your connection and try again.</span>
                  )}
                </div>
              )}
              <Rule variant="soft" />
            </div>
          ))}
        </div>
      )}

      <ImportRecipeModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onSuccess={handleImportSuccess}
      />

      {fillGapsOpen && (
        <FillGapsModal recipes={recipes ?? []} onClose={() => setFillGapsOpen(false)} />
      )}

      {discoverOpen && (
        <DiscoverRecipesModal
          onClose={() => { setDiscoverOpen(false); setDiscoverHouse(false) }}
          initialCraving={discoverFor.length > 0 ? `Uses up ${discoverFor.join(', ')}` : ''}
          initialFocus={discoverFor.length > 0 || discoverHouse ? 2 : 1}
        />
      )}

      {helperOpen && (
        <RecipeHelperPanel onClose={() => setHelperOpen(false)} />
      )}
    </div>
  )
}
