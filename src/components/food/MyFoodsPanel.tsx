import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '../../hooks/useAuth'
import { useHousehold } from '../../hooks/useHousehold'
import { useCustomFoods, useDeleteCustomFood } from '../../hooks/useCustomFoods'
import { CustomFoodForm } from './CustomFoodForm'
import { ModalCloseButton } from '../ModalCloseButton'
import type { CustomFood } from '../../types/database'
import { findSavedFoods, savedChains } from '../../lib/savedFoods'

const round = (value: number) => Math.round(value * 10) / 10

/**
 * The household's own foods (a latte, a homemade granola): seen, added,
 * changed and removed in one place, outside the log's search. The same foods
 * and the same form as "My Foods" there.
 */
export function MyFoodsPanel() {
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const { data: foods = [], isPending } = useCustomFoods()
  const deleteFood = useDeleteCustomFood()
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<CustomFood | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)

  const isAdmin = membership?.role === 'admin'
  const canChange = (food: CustomFood) => isAdmin || food.created_by === session?.user.id
  const term = search.trim().toLowerCase()
  const found = findSavedFoods(foods, term)
  const chains = savedChains(foods)
  // What recipes brought in, a thousand of them: listed when asked for, or found by typing
  const [showIngredients, setShowIngredients] = useState(false)
  const ingredientsListed = term !== '' || showIngredients
  const shown = [...found.yours, ...found.menu, ...(ingredientsListed ? found.ingredients : [])]

  const modal = (title: string, onClose: () => void, food?: CustomFood) => createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface rounded-t-2xl sm:rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto p-5">
        <ModalCloseButton onClose={onClose} />
        <h2 className="font-bold text-lg text-primary mb-4">{title}</h2>
        <CustomFoodForm food={food} onSave={onClose} onCancel={onClose} />
      </div>
    </div>,
    document.body,
  )

  return (
    <div className="mt-3" data-testid="my-foods">
      <div className="flex items-center gap-2 flex-wrap">
        <input
          type="search"
          value={search}
          onChange={event => setSearch(event.target.value)}
          placeholder="Search your foods, e.g. latte"
          aria-label="Search your foods"
          className="flex-1 min-w-[180px]"
          style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '8px 10px', fontSize: 14, color: 'var(--ink)' }}
        />
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>+ Add a food</button>
      </div>

      {isPending ? (
        <p className="serif-italic py-10 text-center" style={{ fontSize: 16, color: 'var(--ink-soft)' }}>Loading…</p>
      ) : shown.length === 0 ? (
        <p className="serif-italic py-10 text-center" style={{ fontSize: 16, color: 'var(--ink-soft)' }}>
          {term ? `None of your foods match "${search.trim()}".` : '— no foods of your own yet —'}
        </p>
      ) : (
        <ul className="mt-2">
          {shown.map((food, index) => {
            const unit = food.is_liquid ? 'ml' : 'g'
            const perServing = (per100: number) => round((per100 * food.serving_grams) / 100)
            return (
              <li key={food.id} style={{ padding: '10px 0', borderBottom: '1px dashed var(--rule-soft)' }}>
                {food.kind === 'ingredient' && shown[index - 1]?.kind !== 'ingredient' && <p className="eyebrow" style={{ marginBottom: 8 }}>Ingredients from your recipes</p>}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="serif" style={{ fontSize: 16 }}>
                      {food.name}{food.brand ? <span style={{ color: 'var(--ink-dim)' }}> · {food.brand}</span> : null}
                    </p>
                    <p className="mono" style={{ fontSize: 11, color: 'var(--ink-dim)', marginTop: 2 }}>
                      {food.by_serving ? food.serving_description ?? 'A serving' : `${food.serving_description ? `${food.serving_description} · ` : ''}${food.weight_estimated ? 'about ' : ''}${round(food.serving_grams)} ${unit} a serving`} · {Math.round(perServing(food.calories_per_100g))} kcal · P {perServing(food.protein_per_100g)} · F {perServing(food.fat_per_100g)} · C {perServing(food.carbs_per_100g)}
                    </p>
                    {!!food.sizes?.length && (
                      <p className="mono" style={{ fontSize: 11, color: 'var(--ink-dim)', marginTop: 2 }}>
                        Also {[...food.sizes].sort((a, b) => a.grams - b.grams).map(size => `${size.description} ${Math.round(size.calories)} kcal`).join(' · ')}
                      </p>
                    )}
                  </div>
                  {canChange(food) && removing !== food.id && (
                    <div className="flex shrink-0">
                      <button type="button" onClick={() => setEditing(food)} className="p-1.5 text-text/40 hover:text-text transition-colors" aria-label={`Edit ${food.name}`}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" /></svg>
                      </button>
                      <button type="button" onClick={() => setRemoving(food.id)} className="p-1.5 text-text/30 hover:text-red-400 transition-colors" aria-label={`Delete ${food.name}`}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                          <path d="M10 11v6M14 11v6" />
                          <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                        </svg>
                      </button>
                    </div>
                  )}
                </div>
                {removing === food.id && (
                  <div className="flex items-center gap-2 flex-wrap mt-1" style={{ fontSize: 12 }}>
                    <span style={{ color: 'var(--ink-dim)' }}>Delete {food.name}? What was logged from it stays as logged.</span>
                    <button type="button" className="btn btn-sm" disabled={deleteFood.isPending} onClick={async () => { await deleteFood.mutateAsync(food.id).catch(() => {}); setRemoving(null) }}>Yes, delete</button>
                    <button type="button" className="btn btn-sm" onClick={() => setRemoving(null)}>Keep it</button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {!isPending && !ingredientsListed && found.ingredients.length > 0 && (
        <button type="button" className="btn btn-sm mt-3" onClick={() => setShowIngredients(true)}>Show {found.ingredients.length} ingredients from your recipes</button>
      )}
      {!term && chains.length > 0 && (
        <p style={{ fontSize: 12, color: 'var(--ink-dim)', marginTop: 10 }}>Type {chains.join(' or ')} above to see the menu.</p>
      )}

      {adding && modal('Add Custom Food', () => setAdding(false))}
      {editing && modal('Edit Food', () => setEditing(null), editing)}
    </div>
  )
}
