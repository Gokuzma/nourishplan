import { describe, it, expect } from 'vitest'
import { buildHouseholdGrid, buildHouseholdTooltips, applyExceptions } from './schedule'
import type { MemberScheduleSlot, MemberScheduleException } from '../types/database'

function makeRow(overrides: Partial<MemberScheduleSlot> = {}): MemberScheduleSlot {
  return {
    id: 'row-id',
    household_id: 'hh-1',
    member_user_id: 'user-1',
    member_profile_id: null,
    day_of_week: 1,
    slot_name: 'Dinner',
    status: 'prep',
    updated_at: '2026-04-20T00:00:00Z',
    ...overrides,
  }
}

const adults = (...ids: string[]) => ids.map(id => ({ id, isChild: false }))

describe('buildHouseholdGrid', () => {
  it('Test 1 — returns an empty Map for empty input (no crash)', () => {
    expect(buildHouseholdGrid([], adults('user-1')).size).toBe(0)
    expect(buildHouseholdGrid([makeRow({ status: 'away' })], []).size).toBe(0)
  })

  it('Test 2 — single member single row maps to "day:slot" -> status', () => {
    const grid = buildHouseholdGrid([
      makeRow({ day_of_week: 1, slot_name: 'Dinner', status: 'away' }),
    ], adults('user-1'))
    expect(grid.get('1:Dinner')).toBe('away')
    expect(grid.size).toBe(1)
  })

  it('Test 3 — quick beats consume on same (day, slot): one person can make a quick meal', () => {
    const grid = buildHouseholdGrid([
      makeRow({ member_user_id: 'a', day_of_week: 2, slot_name: 'Lunch', status: 'consume' }),
      makeRow({ member_user_id: 'b', day_of_week: 2, slot_name: 'Lunch', status: 'quick' }),
    ], adults('a', 'b'))
    expect(grid.get('2:Lunch')).toBe('quick')
  })

  it('Test 4 — the meal follows whoever at home can cook: a Cook member overrides Quick and Eat, so no dot', () => {
    const rows: MemberScheduleSlot[] = [
      makeRow({ member_user_id: 'a', day_of_week: 3, slot_name: 'Breakfast', status: 'consume' }),
      makeRow({ member_user_id: 'b', day_of_week: 3, slot_name: 'Breakfast', status: 'quick' }),
      makeRow({ member_user_id: 'c', day_of_week: 3, slot_name: 'Breakfast', status: 'away' }),
      makeRow({ member_user_id: 'd', day_of_week: 3, slot_name: 'Breakfast', status: 'prep' }),
    ]
    expect(buildHouseholdGrid(rows, adults('a', 'b', 'c', 'd')).get('3:Breakfast')).toBeUndefined()
    // Without the Cook member, away drops out and quick beats consume
    expect(buildHouseholdGrid(rows.slice(0, 3), adults('a', 'b', 'c')).get('3:Breakfast')).toBe('quick')
  })

  it('Test 4b — slot is away only when every household member is away', () => {
    const rows: MemberScheduleSlot[] = [
      makeRow({ member_user_id: 'a', day_of_week: 5, slot_name: 'Dinner', status: 'away' }),
      makeRow({ member_user_id: null, member_profile_id: 'kid', day_of_week: 5, slot_name: 'Dinner', status: 'away' }),
    ]
    const roster = [{ id: 'a', isChild: false }, { id: 'kid', isChild: true }]
    expect(buildHouseholdGrid(rows, roster).get('5:Dinner')).toBe('away')
  })

  it('Test 4c — the only adult away while a child is home: not away; the child eats ready-made food', () => {
    const rows: MemberScheduleSlot[] = [
      makeRow({ member_user_id: 'a', day_of_week: 5, slot_name: 'Dinner', status: 'away' }),
    ]
    const roster = [{ id: 'a', isChild: false }, { id: 'kid', isChild: true }]
    expect(buildHouseholdGrid(rows, roster).get('5:Dinner')).toBe('consume')
  })

  it('Test 4d — a second adult with no saved schedule is home and can cook: no dot', () => {
    const rows: MemberScheduleSlot[] = [
      makeRow({ member_user_id: 'a', day_of_week: 5, slot_name: 'Dinner', status: 'away' }),
    ]
    expect(buildHouseholdGrid(rows, adults('a', 'b')).get('5:Dinner')).toBeUndefined()
  })

  it('Test 5 — all-prep (day, slot) yields no entry (no dot for prep)', () => {
    const rows: MemberScheduleSlot[] = [
      makeRow({ member_user_id: 'a', day_of_week: 0, slot_name: 'Breakfast', status: 'prep' }),
      makeRow({ member_user_id: 'b', day_of_week: 0, slot_name: 'Breakfast', status: 'prep' }),
      makeRow({ member_user_id: 'c', day_of_week: 0, slot_name: 'Breakfast', status: 'prep' }),
    ]
    const grid = buildHouseholdGrid(rows, adults('a', 'b', 'c'))
    expect(grid.get('0:Breakfast')).toBeUndefined()
    expect(grid.size).toBe(0)
  })

  it('Test 6 — mixed prep + consume: the Cook member cooks for both, so no dot', () => {
    const rows: MemberScheduleSlot[] = [
      makeRow({ member_user_id: 'a', day_of_week: 4, slot_name: 'Snack', status: 'prep' }),
      makeRow({ member_user_id: 'b', day_of_week: 4, slot_name: 'Snack', status: 'consume' }),
    ]
    expect(buildHouseholdGrid(rows, adults('a', 'b')).get('4:Snack')).toBeUndefined()
  })

  it('Test 6b — batch shows on the grid and beats consume', () => {
    const batchOnly = buildHouseholdGrid([
      makeRow({ member_user_id: 'a', day_of_week: 5, slot_name: 'Dinner', status: 'batch' }),
    ], adults('a'))
    expect(batchOnly.get('5:Dinner')).toBe('batch')

    const mixed = buildHouseholdGrid([
      makeRow({ member_user_id: 'a', day_of_week: 5, slot_name: 'Dinner', status: 'batch' }),
      makeRow({ member_user_id: 'b', day_of_week: 5, slot_name: 'Dinner', status: 'consume' }),
    ], adults('a', 'b'))
    expect(mixed.get('5:Dinner')).toBe('batch')
  })

  it('Test 6c — packed: no dot while someone home cooks; a packed dot when the only eaters are packed', () => {
    const rows: MemberScheduleSlot[] = [
      makeRow({ member_user_id: 'a', day_of_week: 3, slot_name: 'Lunch', status: 'packed' }),
      makeRow({ member_user_id: 'b', day_of_week: 3, slot_name: 'Lunch', status: 'prep' }),
      makeRow({ member_user_id: 'a', day_of_week: 4, slot_name: 'Lunch', status: 'packed' }),
      makeRow({ member_user_id: 'b', day_of_week: 4, slot_name: 'Lunch', status: 'away' }),
    ]
    const grid = buildHouseholdGrid(rows, adults('a', 'b'))
    expect(grid.get('3:Lunch')).toBeUndefined()
    expect(grid.get('4:Lunch')).toBe('packed')
  })
})

function makeException(overrides: Partial<MemberScheduleException> = {}): MemberScheduleException {
  return {
    id: 'ex-id',
    household_id: 'hh-1',
    member_user_id: 'user-1',
    member_profile_id: null,
    week_start: '2026-07-19',
    day_of_week: 1,
    slot_name: 'Dinner',
    status: 'away',
    created_at: '2026-07-15T00:00:00Z',
    ...overrides,
  }
}

describe('applyExceptions', () => {
  it('returns base unchanged when there are no exceptions', () => {
    const base = [makeRow({ status: 'prep' })]
    expect(applyExceptions(base, [])).toBe(base)
  })

  it('replaces the matching member/day/slot status, leaving other rows alone', () => {
    const base = [
      makeRow({ member_user_id: 'user-1', day_of_week: 1, slot_name: 'Dinner', status: 'prep' }),
      makeRow({ member_user_id: 'user-2', day_of_week: 1, slot_name: 'Dinner', status: 'prep' }),
      makeRow({ member_user_id: 'user-1', day_of_week: 2, slot_name: 'Dinner', status: 'quick' }),
    ]
    const merged = applyExceptions(base, [
      makeException({ member_user_id: 'user-1', day_of_week: 1, slot_name: 'Dinner', status: 'away' }),
    ])
    expect(merged.find(r => r.member_user_id === 'user-1' && r.day_of_week === 1)!.status).toBe('away')
    expect(merged.find(r => r.member_user_id === 'user-2')!.status).toBe('prep')
    expect(merged.find(r => r.day_of_week === 2)!.status).toBe('quick')
  })

  it('synthesizes a row when the member has no base row for that day/slot', () => {
    const merged = applyExceptions([], [
      makeException({ member_profile_id: 'mp-kid', member_user_id: null, status: 'batch' }),
    ])
    expect(merged).toHaveLength(1)
    expect(merged[0].member_profile_id).toBe('mp-kid')
    expect(merged[0].status).toBe('batch')
    expect(merged[0].day_of_week).toBe(1)
  })

  it('matches profile-member exceptions to profile base rows, not user rows with the same id', () => {
    const base = [
      makeRow({ member_user_id: 'shared-id', member_profile_id: null, day_of_week: 3, slot_name: 'Lunch', status: 'prep' }),
    ]
    const merged = applyExceptions(base, [
      makeException({ member_user_id: 'shared-id', member_profile_id: null, day_of_week: 3, slot_name: 'Lunch', status: 'quick' }),
    ])
    expect(merged).toHaveLength(1)
    expect(merged[0].status).toBe('quick')
  })
})

describe('buildHouseholdTooltips', () => {
  it('Test 7 — single away member named "Dad" -> "Away: Dad."', () => {
    const names = new Map<string, string>([['user-dad', 'Dad']])
    const tooltips = buildHouseholdTooltips(
      [makeRow({ member_user_id: 'user-dad', day_of_week: 1, slot_name: 'Dinner', status: 'away' })],
      names
    )
    expect(tooltips.get('1:Dinner')).toBe('Away: Dad.')
  })

  it('Test 8 — multi-status precedence-ordered: "Away: A. Quick: B. Eat: C. Batch: D."', () => {
    const names = new Map<string, string>([
      ['user-a', 'A'],
      ['user-b', 'B'],
      ['user-c', 'C'],
      ['user-d', 'D'],
    ])
    const rows: MemberScheduleSlot[] = [
      makeRow({ member_user_id: 'user-a', day_of_week: 5, slot_name: 'Lunch', status: 'away' }),
      makeRow({ member_user_id: 'user-b', day_of_week: 5, slot_name: 'Lunch', status: 'quick' }),
      makeRow({ member_user_id: 'user-c', day_of_week: 5, slot_name: 'Lunch', status: 'consume' }),
      makeRow({ member_user_id: 'user-d', day_of_week: 5, slot_name: 'Lunch', status: 'batch' }),
    ]
    const tooltips = buildHouseholdTooltips(rows, names)
    expect(tooltips.get('5:Lunch')).toBe('Away: A. Quick: B. Eat: C. Batch: D.')
  })

  it('Test 8b — packed members are listed after away', () => {
    const names = new Map<string, string>([['user-a', 'A'], ['user-b', 'B']])
    const tooltips = buildHouseholdTooltips([
      makeRow({ member_user_id: 'user-a', day_of_week: 5, slot_name: 'Lunch', status: 'packed' }),
      makeRow({ member_user_id: 'user-b', day_of_week: 5, slot_name: 'Lunch', status: 'away' }),
    ], names)
    expect(tooltips.get('5:Lunch')).toBe('Away: B. Packed: A.')
  })

  it('Test 9 — prep members are omitted entirely (no "Prep: B." filler)', () => {
    const names = new Map<string, string>([
      ['user-a', 'A'],
      ['user-b', 'B'],
    ])
    const rows: MemberScheduleSlot[] = [
      makeRow({ member_user_id: 'user-a', day_of_week: 2, slot_name: 'Dinner', status: 'away' }),
      makeRow({ member_user_id: 'user-b', day_of_week: 2, slot_name: 'Dinner', status: 'prep' }),
    ]
    const tooltips = buildHouseholdTooltips(rows, names)
    expect(tooltips.get('2:Dinner')).toBe('Away: A.')
  })

  it('Test 10 — unknown member id falls back to first 8 chars of UUID', () => {
    const names = new Map<string, string>()
    const tooltips = buildHouseholdTooltips(
      [makeRow({
        member_user_id: 'abcdef1234-5678-9abc-defg-hijklmnopqrs',
        day_of_week: 6,
        slot_name: 'Breakfast',
        status: 'quick',
      })],
      names
    )
    expect(tooltips.get('6:Breakfast')).toBe('Quick: abcdef12.')
  })
})
