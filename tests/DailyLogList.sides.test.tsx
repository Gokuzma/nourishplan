import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import React from 'react'
import { DailyLogList } from '../src/components/log/DailyLogList'

const fries = { id: 'side-1', plan_id: 'p', day_index: 0, slot_name: 'Dinner', description: 'Straight Cut Fries', calories: 140, protein_g: 2, carbs_g: 20, fat_g: 6, recipe_id: null, inventory_item_id: 'fries', servings_each: 1, not_for: [] }

describe('the log: a side added to a meal has its own +', () => {
  it('lists the side with its amount and logs it with one tap', () => {
    const onLogSide = vi.fn()
    render(React.createElement(DailyLogList, { logs: [], unloggedSlots: [], onLogMeal: () => {}, onEditLog: () => {}, onDeleteLog: () => {}, unloggedSides: [fries], onLogSide }))
    const row = screen.getByTestId('planned-side')
    expect(row).toHaveTextContent('Dinner · with the meal')
    expect(row).toHaveTextContent('+ Straight Cut Fries')
    expect(row).toHaveTextContent('1 serving · 140 kcal')
    fireEvent.click(screen.getByRole('button', { name: 'Log side: Straight Cut Fries for Dinner' }))
    expect(onLogSide).toHaveBeenCalledWith(fries)
    expect(screen.queryByTestId('planned-side')).toBeNull()
  })
})
