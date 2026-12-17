import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const insert = vi.fn().mockResolvedValue({})
const recent = [
  { id: 'l1', item_type: 'usda', item_id: 'u1', item_name: 'Banana', item_brand: null, servings_logged: 1, calories_per_serving: 105, protein_per_serving: 1.3, fat_per_serving: 0.4, carbs_per_serving: 27, micronutrients: {}, serving_unit: 'medium', serving_grams: 118, serving_is_liquid: false },
  { id: 'l2', item_type: 'side', item_id: 'i9', item_name: 'Fries', item_brand: 'McCain', servings_logged: 1, calories_per_serving: 140, protein_per_serving: 2, fat_per_serving: 5, carbs_per_serving: 21, micronutrients: {}, serving_unit: null, serving_grams: null, serving_is_liquid: null },
]

const noResults = { data: [], isLoading: false, error: null }
vi.mock('../src/hooks/useFoodSearch', () => ({ useFoodSearch: () => noResults }))
const noFoods = { data: [], isPending: false }
const noStock = { data: [] }
vi.mock('../src/hooks/useCustomFoods', () => ({ useCustomFoods: () => noFoods, useDeleteCustomFood: () => ({ mutateAsync: vi.fn() }) }))
vi.mock('../src/hooks/useInventory', () => ({ useInventoryItems: () => noStock }))
vi.mock('../src/hooks/useFoodLogs', () => ({ useInsertFoodLog: () => ({ mutateAsync: insert }), useRecentFoods: () => ({ data: recent }) }))
vi.mock('../src/hooks/useHousehold', () => ({
  useHousehold: () => ({ data: { household_id: 'h1', role: 'admin' } }),
  useHouseholdMembers: () => ({ data: [{ user_id: 'u1', profiles: { display_name: 'Mamma S' } }, { user_id: 'u2', profiles: { display_name: 'Daddy G' } }] }),
  useMemberProfiles: () => ({ data: [{ id: 'kid', name: 'Alex' }] }),
}))
vi.mock('../src/hooks/useAuth', () => ({ useAuth: () => ({ session: { user: { id: 'u' } } }) }))
vi.mock('../src/lib/supabase', () => ({ supabase: { functions: { invoke: vi.fn().mockResolvedValue({ data: null }) } } }))

import { FoodSearchOverlay } from '../src/components/food/FoodSearchOverlay'

describe('FoodSearchOverlay recents', () => {
  beforeEach(() => insert.mockClear())

  it('lists recent foods before anything is typed, with the amount logged last', () => {
    render(<FoodSearchOverlay mode="log" logDate="2026-12-13" memberId="u" memberType="user" onClose={() => {}} />)
    const list = screen.getByTestId('recent-foods')
    expect(list).toHaveTextContent('Banana')
    expect(list).toHaveTextContent('1 medium (118 g) · 105 kcal')
    expect(list).toHaveTextContent('Fries · McCain')
  })

  it('narrows to what is typed', () => {
    render(<FoodSearchOverlay mode="log" logDate="2026-12-13" memberId="u" memberType="user" onClose={() => {}} />)
    fireEvent.change(screen.getByPlaceholderText('Search foods…'), { target: { value: 'fri' } })
    expect(screen.getByTestId('recent-foods')).not.toHaveTextContent('Banana')
    expect(screen.getByTestId('recent-foods')).toHaveTextContent('Fries')
  })

  it('logs the same again on the day shown; a side comes back as a food', async () => {
    render(<FoodSearchOverlay mode="log" logDate="2026-12-14" memberId="u" memberType="user" onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Log Fries again' }))
    await waitFor(() => expect(insert).toHaveBeenCalled())
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ log_date: '2026-12-14', item_type: 'food', item_name: 'Fries', servings_logged: 1, calories_per_serving: 140, slot_name: null, member_user_id: 'u' }))
  })

  it('marks what is logged as eaten out when Ate out is ticked', async () => {
    render(<FoodSearchOverlay mode="log" logDate="2026-12-14" memberId="u" memberType="user" onClose={() => {}} />)
    fireEvent.click(screen.getByLabelText(/Ate out/))
    fireEvent.click(screen.getByRole('button', { name: 'Log Banana again' }))
    await waitFor(() => expect(insert).toHaveBeenCalled())
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ item_name: 'Banana', ate_out: true }))
  })

  it('logs the same amount for everyone picked under Logging for', async () => {
    render(<FoodSearchOverlay mode="log" logDate="2026-12-14" memberId="u1" memberType="user" onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Daddy G' }))
    fireEvent.click(screen.getByRole('button', { name: 'Alex' }))
    fireEvent.click(screen.getByRole('button', { name: 'Log Banana again' }))
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(3))
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ item_name: 'Banana', member_user_id: 'u1' }))
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ item_name: 'Banana', member_user_id: 'u2' }))
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ item_name: 'Banana', member_profile_id: 'kid' }))
  })
})

