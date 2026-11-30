import { describe, it, expect } from 'vitest'
import { mealEaterIds, mealEaters, resolveSlot, resolveWeek, type MemberStatusRow, type RosterMember } from '../supabase/functions/_shared/slotSchedule'

const adult = (status: string, id = 'a') => ({ id, status, isChild: false })
const child = (status: string, id = 'c') => ({ id, status, isChild: true })

describe('resolveSlot', () => {
  it('armory: Greg takes a packed meal, Stacy is home cooking — the meal is cooked and Greg is packed', () => {
    expect(resolveSlot([adult('packed', 'greg'), adult('prep', 'stacy')]))
      .toEqual({ status: 'prep', homeEaters: 1, homeIds: ['stacy'], cooks: 1, packedIds: ['greg'] })
  })

  it('whoever at home can cook decides: Eat does not override Cook', () => {
    expect(resolveSlot([adult('consume', 'greg'), adult('prep', 'stacy')]).status).toBe('prep')
    expect(resolveSlot([adult('quick', 'greg'), adult('prep', 'stacy')]).status).toBe('prep')
    expect(resolveSlot([adult('consume', 'greg'), adult('quick', 'stacy')]).status).toBe('quick')
    expect(resolveSlot([adult('prep', 'greg'), adult('batch', 'stacy')]).status).toBe('batch')
    expect(resolveSlot([adult('consume', 'greg'), adult('consume', 'stacy')]).status).toBe('consume')
  })

  it('away members need no food and drop out of the head count', () => {
    expect(resolveSlot([adult('away', 'greg'), adult('quick', 'stacy'), child('prep')]))
      .toEqual({ status: 'quick', homeEaters: 2, homeIds: ['stacy', 'c'], cooks: 0, packedIds: [] })
  })

  it('a meal is away only when nobody needs food; packed when the only eaters take it with them', () => {
    expect(resolveSlot([adult('away', 'greg'), adult('away', 'stacy')]))
      .toEqual({ status: 'away', homeEaters: 0, homeIds: [], cooks: 0, packedIds: [] })
    expect(resolveSlot([adult('packed', 'greg'), adult('away', 'stacy')]))
      .toEqual({ status: 'packed', homeEaters: 0, homeIds: [], cooks: 0, packedIds: ['greg'] })
  })

  it('a child at home eats but never counts as the cook', () => {
    expect(resolveSlot([adult('consume', 'stacy'), child('prep')]))
      .toEqual({ status: 'consume', homeEaters: 2, homeIds: ['stacy', 'c'], cooks: 0, packedIds: [] })
    expect(resolveSlot([adult('packed', 'greg'), child('prep')]))
      .toEqual({ status: 'consume', homeEaters: 1, homeIds: ['c'], cooks: 0, packedIds: ['greg'] })
  })
})

describe('mealEaters', () => {
  it('a packed person eats the planned meal only when everyone shares ready-made food', () => {
    const stacyHome = [adult('packed', 'greg'), adult('prep', 'stacy'), child('prep', 'kid1'), child('prep', 'kid2')]
    expect(mealEaters(resolveSlot(stacyHome))).toBe(3)
    const eatNight = [adult('packed', 'greg'), adult('consume', 'stacy'), child('prep', 'kid1'), child('prep', 'kid2')]
    expect(mealEaters(resolveSlot(eatNight))).toBe(4)
    expect(mealEaters(resolveSlot([adult('packed', 'greg'), adult('away', 'stacy')]))).toBe(1)
    expect(mealEaters(resolveSlot([adult('away', 'greg'), adult('away', 'stacy')]))).toBe(0)
    expect(mealEaterIds(resolveSlot(stacyHome))).toEqual(['stacy', 'kid1', 'kid2'])
    expect(mealEaterIds(resolveSlot(eatNight))).toEqual(['stacy', 'kid1', 'kid2', 'greg'])
  })
})

function row(memberId: string, day_of_week: number, slot_name: string, status: string, profile = false): MemberStatusRow {
  return {
    member_user_id: profile ? null : memberId,
    member_profile_id: profile ? memberId : null,
    day_of_week,
    slot_name,
    status,
  }
}

describe('resolveWeek', () => {
  const roster: RosterMember[] = [
    { id: 'greg', isChild: false },
    { id: 'stacy', isChild: false },
    { id: 'kid', isChild: true },
  ]

  it('resolves all 28 meals; a member with no row is home and able to cook', () => {
    const week = resolveWeek([row('greg', 3, 'Lunch', 'packed')], roster)
    expect(week.size).toBe(28)
    expect(week.get('3:Lunch')).toEqual({ status: 'prep', homeEaters: 2, homeIds: ['stacy', 'kid'], cooks: 1, packedIds: ['greg'] })
    expect(week.get('3:Dinner')).toEqual({ status: 'prep', homeEaters: 3, homeIds: ['greg', 'stacy', 'kid'], cooks: 2, packedIds: [] })
  })

  it('matches profile rows to profile members and ignores rows from people not in the household', () => {
    const week = resolveWeek([
      row('kid', 1, 'Lunch', 'away', true),
      row('stranger', 1, 'Lunch', 'away'),
      row('greg', 1, 'Lunch', 'quick'),
      row('stacy', 1, 'Lunch', 'consume'),
    ], roster)
    expect(week.get('1:Lunch')).toEqual({ status: 'quick', homeEaters: 2, homeIds: ['greg', 'stacy'], cooks: 0, packedIds: [] })
  })
})
