import { describe, it, expect } from 'vitest'
import { isAlcoholicBeverage, leftOffAlcohol } from './beverages'
import { containsAlcohol } from '../../supabase/functions/_shared/pregnancySafety'

describe('containsAlcohol', () => {
  it('finds wine, spirits and liqueurs in the name or the ingredients', () => {
    expect(containsAlcohol('Mulled Wine', ['red wine', 'orange', 'cinnamon stick'])).toBe(true)
    expect(containsAlcohol('Fancy Coffee', ['espresso', 'Baileys Irish Cream', 'whipped cream'])).toBe(true)
    expect(containsAlcohol('Irish Coffee', ['coffee', 'sugar'])).toBe(true)
    expect(containsAlcohol('Hot Toddy', ['honey', 'lemon'])).toBe(true)
    expect(containsAlcohol('Christmas Punch', ['spiced rum', 'apple cider'])).toBe(true)
  })

  it('leaves a drink with none alone', () => {
    expect(containsAlcohol('Pumpkin Spice Latte', ['espresso', 'milk', 'pumpkin puree', 'maple syrup'])).toBe(false)
    expect(containsAlcohol('Hot Chocolate', ['milk', 'cocoa', 'vanilla extract'])).toBe(false)
    expect(containsAlcohol('Mulled Apple Cider', ['apple cider', 'cloves'])).toBe(false)
    expect(containsAlcohol('Moscow Mule Mocktail', ['ginger beer', 'lime juice'])).toBe(false)
  })

  it('takes a drink named as having none at its word', () => {
    expect(containsAlcohol('Virgin Mojito', ['mint', 'lime', 'soda water'])).toBe(false)
    expect(containsAlcohol('Non-Alcoholic Mulled Wine', ['grape juice', 'orange'])).toBe(false)
    expect(containsAlcohol('Winter Spritzer', ['non-alcoholic sparkling wine', 'cranberry juice'])).toBe(false)
    expect(containsAlcohol('Winter Spritzer', ['alcohol-free wine', 'a splash of gin'])).toBe(true)
  })
})

describe('isAlcoholicBeverage', () => {
  it('is only ever a beverage: a stew cooked with wine is not', () => {
    expect(isAlcoholicBeverage({ name: 'Mulled Wine', meal_types: ['Beverage'] }, ['red wine'])).toBe(true)
    expect(isAlcoholicBeverage({ name: 'Beef Bourguignon', meal_types: ['Dinner'] }, ['red wine'])).toBe(false)
    expect(isAlcoholicBeverage({ name: 'Chai Latte', meal_types: ['Beverage'] }, ['black tea', 'milk'])).toBe(false)
  })
})

describe('leftOffAlcohol', () => {
  const today = new Date('2026-12-20T12:00:00')
  const adult = { user_id: 'mom', member_profile_id: null, birth_date: '1988-04-02', is_pregnant: false, due_date: null }

  it('leaves off the children, by the mark on their profile or their birth year', () => {
    const profiles = [{ id: 'alex', is_child: true }, { id: 'teen', is_child: false, birth_year: 2010 }, { id: 'gran', is_child: false, birth_year: 1950 }]
    expect(leftOffAlcohol(profiles, [adult], today).sort()).toEqual(['alex', 'teen'])
  })

  it('leaves off anyone under 19 by their birth date', () => {
    const targets = [adult, { user_id: 'kid', member_profile_id: null, birth_date: '2008-01-15', is_pregnant: false, due_date: null }]
    expect(leftOffAlcohol([], targets, today)).toEqual(['kid'])
  })

  it('leaves off anyone pregnant, unless they switched the alcohol rule off', () => {
    const pregnant = { ...adult, is_pregnant: true, due_date: '2027-03-01' }
    expect(leftOffAlcohol([], [pregnant], today)).toEqual(['mom'])
    expect(leftOffAlcohol([], [{ ...pregnant, pregnancy_allowed: ['alcohol'] }], today)).toEqual([])
    expect(leftOffAlcohol([], [adult], today)).toEqual([])
  })
})
