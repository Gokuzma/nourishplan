import { useState } from 'react'
import { useInventoryItems } from '../../hooks/useInventory'
import type { MealItem } from '../../types/database'

interface HouseFoodNutritionProps {
  /** The meal's one item: a food from the house, its values per serving. */
  item: MealItem
  name: string
}

const amount = (value: number) => `${Math.round(value * 10) / 10} g`

/** What one serving of a planned food from the house has. */
export function HouseFoodNutritionCard({ item, name }: HouseFoodNutritionProps) {
  const { data: inventoryItems } = useInventoryItems()
  const inventoryId = item.item_id?.replace('ready:', '')
  const source = (inventoryItems ?? []).find(inventoryItem => inventoryItem.id === inventoryId)
  const liquid = source?.unit === 'ml' || source?.unit === 'L' || source?.unit_size_unit === 'ml'
  const servingSize = source?.serving_grams != null ? `${Math.round(source.serving_grams)} ${liquid ? 'ml' : 'g'}` : null

  return (
    <div
      data-testid="house-food-nutrition"
      style={{ marginTop: 6, padding: '8px 10px', border: '1px solid var(--rule-c)', background: 'var(--paper-2)', fontSize: 12, lineHeight: 1.5, textAlign: 'left' }}
    >
      <div className="serif" style={{ fontSize: 13 }}>{source?.brand ? `${source.brand} ` : ''}{name}</div>
      <div style={{ color: 'var(--ink-soft)' }}>
        One serving{servingSize ? ` (${servingSize})` : ''}{source?.nutrition_source === 'estimate' ? ', estimate' : ''}
      </div>
      {item.calories_per_100g > 0 ? (
        <div className="tnum">
          <div>Calories {Math.round(item.calories_per_100g)}</div>
          <div>Protein {amount(item.protein_per_100g)}</div>
          <div>Carbs {amount(item.carbs_per_100g)}</div>
          <div>Fat {amount(item.fat_per_100g)}</div>
        </div>
      ) : (
        <div>No nutrition saved for this food yet. Add it on the item in the Inventory.</div>
      )}
    </div>
  )
}

/**
 * "view nutrition" on a planned food from the house (a ready meal or a snack),
 * where a recipe has "view recipe": opens the card of what one serving has.
 */
export function HouseFoodNutrition({ item, name }: HouseFoodNutritionProps) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={`View nutrition for ${name}`}
        style={{ marginLeft: 8, background: 'none', border: 0, padding: 0, color: 'var(--ink-dim)', font: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}
      >
        {open ? 'hide nutrition' : 'view nutrition'}
      </button>
      {open && <HouseFoodNutritionCard item={item} name={name} />}
    </>
  )
}
