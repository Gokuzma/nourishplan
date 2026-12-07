import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { GroceryLabelModal } from '../src/components/grocery/GroceryLabelModal'
import type { PastLabel } from '../src/hooks/usePastLabels'
import type { GroceryItem } from '../src/types/database'

const sliced: PastLabel = {
  label: {
    serving_description: '5 slices', serving_unit: 'g', serving_grams: 60, servings_per_unit: null,
    serving_calories: 70, serving_protein_g: 14, serving_carbs_g: 0, serving_fat_g: 1.5,
    serving_fiber_g: null, serving_sugar_g: null, serving_sodium_mg: null, serving_micronutrients: {},
  },
  brand: 'Kirkland Signature', unit_size: null, unit_size_unit: null, unchecked: false, source: null,
}

describe('GroceryLabelModal copying a label', () => {
  it('fills the form from another food the house has had, and saves it', () => {
    const onSave = vi.fn()
    const item = { id: 'g1', food_name: 'Kirkland Signature Boneless Skinless Chicken Breasts', unit: 'kg', serving_calories: null } as unknown as GroceryItem
    render(<GroceryLabelModal item={item} labels={new Map([['sliced chicken', sliced]])} onSave={onSave} onClose={vi.fn()} />)
    fireEvent.change(screen.getByPlaceholderText('e.g. chicken'), { target: { value: 'chick' } })
    fireEvent.click(screen.getByRole('button', { name: 'sliced chicken · Kirkland Signature' }))
    expect(screen.getByTestId('copied-from').textContent).toContain('Copied from sliced chicken')
    fireEvent.click(screen.getByTestId('save-grocery-label'))
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ serving_calories: 70, serving_protein_g: 14, brand: 'Kirkland Signature' }))
  })
})
