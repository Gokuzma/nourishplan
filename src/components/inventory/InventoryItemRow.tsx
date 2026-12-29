import { useState } from 'react'
import type { InventoryItem, RemovalReason } from '../../types/database'
import { ExpiryBadge } from './ExpiryBadge'
import { isDrinkName } from '../../../supabase/functions/_shared/houseFood'

interface InventoryItemRowProps {
  item: InventoryItem
  onEdit: (item: InventoryItem) => void
  onRemove: (id: string, reason: RemovalReason) => void
  /** Marks or unmarks the item as one to use up in the next plan. */
  onToggleUseUp?: (item: InventoryItem) => void
  /** Marks or unmarks the item as eaten as it is, so the planner does not cook with it. */
  onToggleEatAsIs?: (item: InventoryItem) => void
  /** True when one of the household's always-on-hand basics covers this item. */
  alwaysOnHand?: boolean
  /** Puts the item on the always-on-hand list, or stops assuming it. */
  onToggleAlwaysOnHand?: (item: InventoryItem) => void
  /** Splits a pack of different foods into an item for each. */
  onSplit?: (item: InventoryItem) => void
  isRemoving?: boolean
}

export function InventoryItemRow({ item, onEdit, onRemove, onToggleUseUp, onToggleEatAsIs, alwaysOnHand, onToggleAlwaysOnHand, onSplit, isRemoving }: InventoryItemRowProps) {
  const [expanded, setExpanded] = useState(false)
  // Household supplies are not food: no label to check, nothing to cook or use up
  const supply = item.storage_location === 'household'
  // Made at home (leftovers, servings put in the freezer from a cook): no package, no label
  const homeMade = !!item.is_leftover || !!item.leftover_from_recipe_id
  const [confirming, setConfirming] = useState(false)

  function handleRowClick() {
    setExpanded(v => !v)
    if (confirming) setConfirming(false)
  }

  function handleEdit(e: React.MouseEvent) {
    e.stopPropagation()
    onEdit(item)
  }

  function handleRemoveClick(e: React.MouseEvent) {
    e.stopPropagation()
    setConfirming(true)
  }

  function handleConfirmRemove(reason: RemovalReason) {
    onRemove(item.id, reason)
    setConfirming(false)
    setExpanded(false)
  }

  function handleCancelRemove(e: React.MouseEvent) {
    e.stopPropagation()
    setConfirming(false)
  }

  return (
    <div className={`bg-surface border border-secondary rounded-[--radius-card] hover:border-accent/40 transition-colors ${isRemoving ? 'opacity-50' : ''}`}>
      <div
        className="p-3 cursor-pointer"
        onClick={handleRowClick}
        role="button"
        aria-expanded={expanded}
        aria-label={`${item.food_name} inventory entry`}
      >
        <div className="flex items-center gap-3">
          {/* Chevron */}
          <span
            className={`text-xs text-text/30 shrink-0 transition-transform ${expanded ? 'rotate-90' : ''}`}
            aria-hidden="true"
          >
            &#9658;
          </span>

          {/* Name + badges */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm font-medium text-text">{item.food_name}</span>
              {item.is_staple && (
                <span className="bg-primary/10 text-primary text-xs px-1.5 py-0.5 rounded-full">
                  Staple
                </span>
              )}
              {alwaysOnHand && (
                <span className="bg-primary/10 text-primary text-xs px-1.5 py-0.5 rounded-full" title="Always on hand: the planner and the grocery list count it as in the house">
                  Always on hand
                </span>
              )}
              {item.use_up && (
                <span className="bg-amber-400/20 text-text text-xs px-1.5 py-0.5 rounded-full" title="The next plan will favour recipes that use this">
                  Use up
                </span>
              )}
              {item.eat_as_is && (
                <span className="bg-secondary/40 text-text text-xs px-1.5 py-0.5 rounded-full" title={`${isDrinkName(item.food_name) ? 'Had' : 'Eaten'} as it is. The planner does not cook with it.`}>
                  {isDrinkName(item.food_name) ? 'Drink' : 'Snack'}
                </span>
              )}
              {item.is_opened && (
                <span className="text-xs text-text/50">Opened</span>
              )}
              {(item.label_lookup === 'pending' || item.label_lookup === 'working') && !homeMade && !supply ? (
                <span
                  className="text-xs px-1.5 py-0.5 rounded-full"
                  style={{ border: '1px dashed var(--rule-c)', color: 'var(--ink-dim)' }}
                  title="Looking up this food's Nutrition Facts online. It takes about a minute."
                  data-testid="label-lookup"
                >
                  Looking up label…
                </span>
              ) : !homeMade && !supply && (item.serving_calories == null || item.nutrition_source != null) && (
                <span
                  className="text-xs px-1.5 py-0.5 rounded-full"
                  style={{ border: '1px dashed var(--rule-c)', color: 'var(--ink-dim)' }}
                  title={item.serving_calories == null ? 'No nutrition yet: add it from the package' : 'Nutrition is an estimate or a barcode record: check it against the package'}
                  data-testid="needs-checking"
                >
                  {item.serving_calories == null ? 'No label' : 'Check label'}
                </span>
              )}
              {item.is_ready_meal && (
                <span
                  className="bg-accent/15 text-text text-xs px-1.5 py-0.5 rounded-full"
                  title={item.serving_calories != null ? `≈ ${Math.round(item.serving_calories)} kcal per serving${item.nutrition_source === 'estimate' ? ' (estimate)' : ''}` : undefined}
                >
                  Ready meal{item.serving_calories != null ? ` · ≈${Math.round(item.serving_calories)} kcal` : ''}
                </span>
              )}
            </div>
            {item.brand && (
              <p className="text-xs text-text/50 mt-0.5">{item.brand}</p>
            )}
          </div>

          {/* Quantity */}
          <span className="text-sm text-text/70 shrink-0">
            {item.quantity_remaining} {item.unit}
            {item.unit === 'units' && item.unit_size != null && ` × ${Number(item.unit_size)} ${item.unit_size_unit ?? 'g'}`}
          </span>

          {/* Expiry badge */}
          <div className="shrink-0">
            <ExpiryBadge expiresAt={item.expires_at} />
          </div>
        </div>
      </div>

      {/* Expanded actions */}
      {expanded && !confirming && (
        <div className="px-3 pb-3 flex items-center gap-2 flex-wrap border-t border-secondary/30 pt-2">
          <button
            onClick={handleEdit}
            className="text-xs text-text/60 hover:text-text transition-colors px-3 py-1.5 rounded-[--radius-btn] border border-secondary hover:border-accent/40 min-h-[44px] flex items-center"
          >
            Edit
          </button>
          {onToggleEatAsIs && !supply && (
            <button
              onClick={e => { e.stopPropagation(); onToggleEatAsIs(item) }}
              aria-pressed={!!item.eat_as_is}
              className="text-xs text-text/60 hover:text-text transition-colors px-3 py-1.5 rounded-[--radius-btn] border border-secondary hover:border-accent/40 min-h-[44px] flex items-center"
            >
              {item.eat_as_is ? 'Use in cooking' : isDrinkName(item.food_name) ? 'Drink, not for cooking' : 'Snack, not for cooking'}
            </button>
          )}
          {onToggleUseUp && !supply && (
            <button
              onClick={e => { e.stopPropagation(); onToggleUseUp(item) }}
              aria-pressed={!!item.use_up}
              className="text-xs text-text/60 hover:text-text transition-colors px-3 py-1.5 rounded-[--radius-btn] border border-secondary hover:border-accent/40 min-h-[44px] flex items-center"
            >
              {item.use_up ? 'Stop prioritising' : 'Use this up'}
            </button>
          )}
          {onToggleAlwaysOnHand && !item.is_leftover && !supply && (
            <button
              onClick={e => { e.stopPropagation(); onToggleAlwaysOnHand(item) }}
              aria-pressed={!!alwaysOnHand}
              className="text-xs text-text/60 hover:text-text transition-colors px-3 py-1.5 rounded-[--radius-btn] border border-secondary hover:border-accent/40 min-h-[44px] flex items-center"
            >
              {alwaysOnHand ? 'Stop assuming we have it' : 'Always have this'}
            </button>
          )}
          {onSplit && !item.is_leftover && !supply && (
            <button
              onClick={e => { e.stopPropagation(); onSplit(item) }}
              className="text-xs text-text/60 hover:text-text transition-colors px-3 py-1.5 rounded-[--radius-btn] border border-secondary hover:border-accent/40 min-h-[44px] flex items-center"
            >
              Split into parts
            </button>
          )}
          <button
            onClick={handleRemoveClick}
            className="text-xs text-red-600 hover:text-red-700 transition-colors px-3 py-1.5 rounded-[--radius-btn] border border-red-200 hover:border-red-300 min-h-[44px] flex items-center"
          >
            Remove
          </button>
        </div>
      )}

      {/* Inline remove confirmation */}
      {confirming && (
        <div
          className="-mt-px border-t-0 border border-red-200 rounded-b-[--radius-card] bg-red-50 dark:bg-red-900/10 px-3 pb-3 pt-2"
          onClick={e => e.stopPropagation()}
        >
          <p className="text-xs text-text/70 mb-2">
            Remove {item.food_name}? Choose a reason:
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => handleConfirmRemove('used')}
              className="text-xs font-medium bg-primary text-white px-3 py-1.5 rounded-[--radius-btn] min-h-[44px] flex items-center hover:bg-primary/90 transition-colors"
            >
              Used
            </button>
            <button
              onClick={() => handleConfirmRemove('discarded')}
              className="text-xs font-medium bg-red-600 text-white px-3 py-1.5 rounded-[--radius-btn] min-h-[44px] flex items-center hover:bg-red-700 transition-colors"
            >
              Discarded (spoiled or wasted)
            </button>
            <button
              onClick={handleCancelRemove}
              className="text-xs text-text/50 hover:text-text transition-colors px-2 py-1.5 min-h-[44px] flex items-center"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
