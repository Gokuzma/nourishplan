import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { InventoryItemRow } from '../src/components/inventory/InventoryItemRow'
import type { InventoryItem } from '../src/types/database'

const item = (over: Partial<InventoryItem>) => ({
  id: 'i1', household_id: 'h1', food_name: 'Pasta with Homemade Tomato Sauce', quantity_remaining: 3, unit: 'units',
  storage_location: 'freezer', is_leftover: false, leftover_from_recipe_id: null, removed_at: null,
  serving_calories: 617, nutrition_source: 'estimate', label_lookup: null, created_at: '2026-12-21T00:00:00Z', purchased_at: '2026-12-20', expires_at: null,
  ...over,
}) as unknown as InventoryItem

describe('InventoryItemRow label badge', () => {
  it('asks to check the label of a bought food whose nutrition is an estimate', () => {
    render(<InventoryItemRow item={item({})} onEdit={() => {}} onRemove={() => {}} />)
    expect(screen.getByTestId('needs-checking').textContent).toBe('Check label')
  })

  it('has no label to check or look up for servings cooked from a recipe', () => {
    render(<InventoryItemRow item={item({ leftover_from_recipe_id: 'r1', label_lookup: 'pending' })} onEdit={() => {}} onRemove={() => {}} />)
    expect(screen.queryByTestId('needs-checking')).toBeNull()
    expect(screen.queryByTestId('label-lookup')).toBeNull()
  })
})
