import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const insert = vi.fn().mockResolvedValue({})
const latte = {
  id: 'f1', name: 'Latte', brand: 'Starbucks', kind: 'menu', is_liquid: true, serving_description: 'Grande', serving_grams: 473,
  calories_per_100g: 40, protein_per_100g: 2.6, fat_per_100g: 1.5, carbs_per_100g: 4, fiber_per_100g: null, sugar_per_100g: null, sodium_per_100g: null,
  micronutrients: {}, portions: [], created_by: 'u',
  milk: { base: '2%', ml: { Grande: 330, Tall: 250 } },
  sizes: [{ description: 'Venti', grams: 591, calories: 250, protein: 16, fat: 9, carbs: 24, sugar: 22 }, { description: 'Tall', grams: 354, calories: 150, protein: 10, fat: 6, carbs: 15 }],
}
const flour = { ...latte, milk: null, id: 'f2', name: 'flour', brand: null, kind: 'ingredient', serving_description: null, serving_grams: 100, sizes: [] }
// Its maker gives no cup size: one serving stands in for 100
const doubleDouble = {
  ...latte, milk: null, id: 'f3', name: 'Iced Capp', brand: 'Tim Hortons', by_serving: true, serving_description: 'Medium', serving_grams: 100, calories_per_100g: 330, protein_per_100g: 3,
  sizes: [{ description: 'Small', grams: 100, calories: 260, protein: 2, fat: 11, carbs: 37 }, { description: 'Large', grams: 100, calories: 430, protein: 4, fat: 19, carbs: 62 }],
}
const donut = { ...doubleDouble, id: 'f4', name: 'Boston Cream Donut', is_liquid: false, serving_description: null, calories_per_100g: 240, sizes: [] }
const muffin = { ...donut, id: 'f5', name: 'Bran Muffin', by_serving: false, weight_estimated: true, serving_grams: 115 }
const foods = { data: [latte, flour, doubleDouble, donut, muffin], isPending: false }
const noResults = { data: [], isLoading: false, error: null }
const noStock = { data: [] }
vi.mock('../src/hooks/useFoodSearch', () => ({ useFoodSearch: () => noResults }))
vi.mock('../src/hooks/useCustomFoods', () => ({ useCustomFoods: () => foods, useDeleteCustomFood: () => ({ mutateAsync: vi.fn() }) }))
vi.mock('../src/hooks/useInventory', () => ({ useInventoryItems: () => noStock }))
vi.mock('../src/hooks/useFoodLogs', () => ({ useInsertFoodLog: () => ({ mutateAsync: insert }), useRecentFoods: () => noStock }))
vi.mock('../src/hooks/useHousehold', () => ({ useHousehold: () => ({ data: { household_id: 'h1', role: 'admin' } }), useHouseholdMembers: () => noStock, useMemberProfiles: () => noStock }))
vi.mock('../src/hooks/useAuth', () => ({ useAuth: () => ({ session: { user: { id: 'u' } } }) }))
vi.mock('../src/lib/supabase', () => ({ supabase: { functions: { invoke: vi.fn().mockResolvedValue({ data: null }) } } }))

import { FoodSearchOverlay } from '../src/components/food/FoodSearchOverlay'

const open = () => render(<FoodSearchOverlay mode="log" logDate="2026-12-22" memberId="u" memberType="user" onClose={() => {}} />)
const type = (value: string) => fireEvent.change(screen.getByPlaceholderText('Search foods…'), { target: { value } })

describe('a food with sizes', () => {
  beforeEach(() => insert.mockClear())

  it('stays out of the search until the chain is named', () => {
    open()
    type('latte')
    expect(screen.queryByTestId('menu-foods')).toBeNull()
    type('starbucks latte')
    expect(screen.getByTestId('menu-foods')).toHaveTextContent('also Tall, Venti')
  })

  it('logs one Venti with its own nutrition, not a Grande scaled up', async () => {
    open()
    type('starbucks')
    fireEvent.click(screen.getByText('Latte'))
    expect(screen.getByTestId('log-amount-nutrition')).toHaveTextContent('189 kcal')
    fireEvent.change(screen.getByLabelText('Select unit'), { target: { value: 'Venti' } })
    expect(screen.getByLabelText('Manual serving input')).toHaveValue(1)
    expect(screen.getByTestId('log-amount-nutrition')).toHaveTextContent('591 ml · 250 kcal · P 16 g')
    fireEvent.click(screen.getByRole('button', { name: 'Log Food' }))
    await waitFor(() => expect(insert).toHaveBeenCalled())
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ item_name: 'Latte', serving_unit: 'Venti', servings_logged: 1, calories_per_serving: 250, serving_grams: 591, micronutrients: { sugar: 22 } }))
  })

  it('logs a drink with another milk, for the size picked, and says it is an estimate', async () => {
    open()
    type('starbucks')
    fireEvent.click(screen.getByText('Latte'))
    fireEvent.change(screen.getByLabelText('Select unit'), { target: { value: 'Tall' } })
    expect(screen.getByTestId('log-amount-nutrition')).not.toHaveTextContent('estimate')
    fireEvent.change(screen.getByLabelText('Milk'), { target: { value: 'almond' } })
    // 150 kcal, less 250 ml of 2% at 52 and more of almond at 24 per 100
    expect(screen.getByTestId('log-amount-nutrition')).toHaveTextContent('80 kcal · P 2.8 g · C 8.3 g · F 4.5 g')
    expect(screen.getByTestId('log-amount-nutrition')).toHaveTextContent('An estimate: Starbucks gives figures for 2% milk only')
    fireEvent.click(screen.getByRole('button', { name: 'Log Food' }))
    await waitFor(() => expect(insert).toHaveBeenCalled())
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ item_id: 'f1', item_name: 'Latte (almond milk)', serving_unit: 'Tall', calories_per_serving: 80 }))
  })

  it('has no milk to pick on a food without one', () => {
    open()
    type('tims capp')
    fireEvent.click(screen.getByText('Iced Capp'))
    expect(screen.queryByLabelText('Milk')).toBeNull()
  })

  it('logs a size with no known weight by its name, and shows no made-up amount', async () => {
    open()
    type('tims capp')
    expect(screen.getByTestId('menu-foods')).toHaveTextContent('330 kcal · Medium')
    expect(screen.getByTestId('menu-foods')).not.toHaveTextContent('100 ml')
    fireEvent.click(screen.getByText('Iced Capp'))
    const units = screen.getByLabelText('Select unit') as HTMLSelectElement
    expect([...units.options].map(option => option.textContent)).toEqual(['Medium', 'Small', 'Large'])
    fireEvent.change(units, { target: { value: 'Large' } })
    expect(screen.getByTestId('log-amount-nutrition')).toHaveTextContent('430 kcal')
    fireEvent.click(screen.getByRole('button', { name: 'Log Food' }))
    await waitFor(() => expect(insert).toHaveBeenCalled())
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ item_name: 'Iced Capp', serving_unit: 'Large', servings_logged: 1, calories_per_serving: 430, serving_grams: null }))
  })

  it('logs a donut by the serving', async () => {
    open()
    type('tims donut')
    fireEvent.click(screen.getByText('Boston Cream Donut'))
    expect(screen.getByTestId('log-amount-nutrition')).toHaveTextContent('240 kcal')
    fireEvent.click(screen.getByRole('button', { name: 'Log Food' }))
    await waitFor(() => expect(insert).toHaveBeenCalled())
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ serving_unit: 'serving', calories_per_serving: 240, serving_grams: null }))
  })

  it('says when a weight is an estimate', () => {
    open()
    type('tims muffin')
    fireEvent.click(screen.getByRole('button', { name: 'Details' }))
    expect(screen.getByTestId('food-detail-about')).toHaveTextContent('A serving is about 115 g. The weight is an estimate')
  })

  it('folds the recipe ingredients away on My Foods until asked for', () => {
    open()
    fireEvent.click(screen.getByText('My Foods'))
    expect(screen.queryByText('flour')).toBeNull()
    fireEvent.click(screen.getByText('Show 1 ingredients from your recipes'))
    expect(screen.getByText('flour')).toBeTruthy()
  })
})
