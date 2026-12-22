import { describe, expect, it } from 'vitest'
import { cookedAlong, cookedWith, earlierChoice, togetherChoices } from './sidesTogether'

const side = (id: string, day_index: number, extra = {}) => ({ id, day_index, slot_name: 'Dinner', inventory_item_id: 'perogies' as string | null, make_on_day: null as number | null, ...extra })
const slot = (day_index: number, extra = {}) => ({ id: `s${day_index}`, day_index, slot_name: 'Dinner', meal_id: 'borscht' as string | null, leftover_of_day: null as number | null, leftover_of_slot: null as string | null, ...extra })

describe('sides cooked together', () => {
  it('cooks tomorrow’s with tonight’s when it is set to that day', () => {
    const sides = [side('tue', 1), side('wed', 2, { make_on_day: 1 })]
    expect(cookedWith(sides[1], sides)?.id).toBe('tue')
    expect(cookedAlong(sides[0], sides).map(s => s.id)).toEqual(['wed'])
    expect(cookedWith(sides[0], sides)).toBeNull()
  })
  it('is cooked fresh again when tonight’s is taken off, or is another food', () => {
    const wed = side('wed', 2, { make_on_day: 1 })
    expect(cookedWith(wed, [wed])).toBeNull()
    expect(cookedWith(wed, [side('tue', 1, { inventory_item_id: 'fries' }), wed])).toBeNull()
  })
  it('never applies to a side with no food from the house', () => {
    const sides = [side('tue', 1, { inventory_item_id: null }), side('wed', 2, { inventory_item_id: null, make_on_day: 1 })]
    expect(cookedWith(sides[1], sides)).toBeNull()
    expect(togetherChoices(sides[0], sides, [slot(2, { leftover_of_day: 1, leftover_of_slot: 'Dinner' })])).toEqual([])
  })
  it('offers the meal eating tonight’s leftovers, with or without the side on it', () => {
    const tue = side('tue', 1)
    const slots = [slot(1), slot(2, { leftover_of_day: 1, leftover_of_slot: 'Dinner' }), slot(3)]
    expect(togetherChoices(tue, [tue], slots)).toEqual([{ slot: slots[1], side: null }])
    const wed = side('wed', 2)
    expect(togetherChoices(tue, [tue, wed], slots)).toEqual([{ slot: slots[1], side: wed }])
  })
  it('offers no meal too far ahead, and none cooked with another', () => {
    const tue = side('tue', 1)
    expect(togetherChoices(tue, [tue, side('sat', 5)], [slot(5)])).toEqual([])
    const sides = [tue, side('wed', 2), side('thu', 3, { make_on_day: 2 })]
    expect(togetherChoices(tue, sides, [slot(2), slot(3)])).toEqual([])
  })
  it('offers a later one the nearest earlier one', () => {
    const sides = [side('mon', 0), side('tue', 1), side('wed', 2)]
    expect(earlierChoice(sides[2], sides)?.id).toBe('tue')
    expect(earlierChoice(sides[0], sides)).toBeNull()
  })
})
