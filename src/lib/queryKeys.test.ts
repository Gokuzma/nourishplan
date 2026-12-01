import { describe, it, expect } from 'vitest'
import { queryKeys } from './queryKeys'

describe('queryKeys - feedback engine keys', () => {
  it('queryKeys.ratings.list returns ["ratings", householdId]', () => {
    expect(queryKeys.ratings.list('hid')).toEqual(['ratings', 'hid'])
  })

  it('queryKeys.restrictions.forMember returns ["restrictions", householdId, memberId]', () => {
    expect(queryKeys.restrictions.forMember('hid', 'mid')).toEqual(['restrictions', 'hid', 'mid'])
  })

  it('queryKeys.wontEat.forMember returns ["wont-eat", householdId, memberId]', () => {
    expect(queryKeys.wontEat.forMember('hid', 'mid')).toEqual(['wont-eat', 'hid', 'mid'])
  })

  it('queryKeys.aiTags.forRecipe returns ["ai-tags", recipeId]', () => {
    expect(queryKeys.aiTags.forRecipe('rid')).toEqual(['ai-tags', 'rid'])
  })

  it('queryKeys.insights.household returns ["insights", householdId]', () => {
    expect(queryKeys.insights.household('hid')).toEqual(['insights', 'hid'])
  })

  it('queryKeys.planExtras.list returns ["plan-extras", householdId, planId]', () => {
    expect(queryKeys.planExtras.list('hid', 'pid')).toEqual(['plan-extras', 'hid', 'pid'])
  })
})

describe('queryKeys.schedule', () => {
  it('forMember returns ["schedule", householdId, memberId]', () => {
    expect(queryKeys.schedule.forMember('h', 'm')).toEqual(['schedule', 'h', 'm'])
  })

  it('forHousehold returns ["schedule", householdId]', () => {
    expect(queryKeys.schedule.forHousehold('h')).toEqual(['schedule', 'h'])
  })

  it('exceptionsForMember returns ["schedule-exceptions", householdId, memberId]', () => {
    expect(queryKeys.schedule.exceptionsForMember('h', 'm')).toEqual(['schedule-exceptions', 'h', 'm'])
  })
})
