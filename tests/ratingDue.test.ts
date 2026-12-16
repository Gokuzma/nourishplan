import { describe, expect, it } from 'vitest'
import { dayBefore, dueRatingDays, ratingSettles, type RatingSlotDay } from '../src/utils/ratingDue'

const TODAY = '2026-12-16'
const YESTERDAY = '2026-12-15'

describe('dayBefore', () => {
  it('steps back across a month', () => {
    expect(dayBefore('2026-12-01')).toBe('2026-11-30')
  })
})

describe('dueRatingDays', () => {
  it("asks about yesterday's cooked meal today", () => {
    const due = dueRatingDays([{ recipe_id: 'r1', log_date: YESTERDAY, slot_ids: null }], new Map(), new Map(), TODAY)
    expect(due.get('r1')).toBe(YESTERDAY)
  })

  it('lets go of a meal from two days ago', () => {
    const due = dueRatingDays([{ recipe_id: 'r1', log_date: '2026-12-14', slot_ids: null }], new Map(), new Map(), TODAY)
    expect(due.has('r1')).toBe(false)
  })

  it('asks about a meal made ahead for yesterday once it was logged yesterday', () => {
    const slotDay = new Map<string, RatingSlotDay>([['s1', { date: YESTERDAY, mealId: 'm1' }]])
    const cooks = [{ recipe_id: 'r1', log_date: '2026-12-13', slot_ids: ['s1'] }]
    expect(dueRatingDays(cooks, slotDay, new Map(), TODAY).has('r1')).toBe(false)
    const logged = new Map([[YESTERDAY, new Set(['m1'])]])
    expect(dueRatingDays(cooks, slotDay, logged, TODAY).get('r1')).toBe(YESTERDAY)
  })

  it('does not ask today about a meal made ahead for tomorrow', () => {
    const slotDay = new Map<string, RatingSlotDay>([['s1', { date: '2026-12-17', mealId: 'm1' }]])
    const due = dueRatingDays([{ recipe_id: 'r1', log_date: TODAY, slot_ids: ['s1'] }], slotDay, new Map(), TODAY)
    expect(due.has('r1')).toBe(false)
  })

  it('keeps today when a recipe was eaten on both days', () => {
    const cooks = [
      { recipe_id: 'r1', log_date: TODAY, slot_ids: null },
      { recipe_id: 'r1', log_date: YESTERDAY, slot_ids: null },
    ]
    expect(dueRatingDays(cooks, new Map(), new Map(), TODAY).get('r1')).toBe(TODAY)
  })
})

describe('ratingSettles', () => {
  it("is settled by a rating given on the meal's day or after", () => {
    expect(ratingSettles({ rating: 2, rated_at: YESTERDAY }, YESTERDAY)).toBe(true)
    expect(ratingSettles({ rating: 2, rated_at: '2026-12-10' }, YESTERDAY)).toBe(false)
  })

  it('is settled by 4 stars or more at any time', () => {
    expect(ratingSettles({ rating: 4, rated_at: '2026-11-01' }, TODAY)).toBe(true)
  })
})
