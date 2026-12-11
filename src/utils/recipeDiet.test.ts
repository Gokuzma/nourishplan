import { describe, it, expect } from 'vitest'
import { checkDiet, recipeDiet, veganDoubts } from './recipeDiet'

describe('checkDiet', () => {
  it('finds meat, poultry and fish, hidden ones too', () => {
    expect(checkDiet(['chicken thighs', 'rice']).diet).toBe('neither')
    expect(checkDiet(['tofu', 'fish sauce']).diet).toBe('neither')
    expect(checkDiet(['beef broth', 'onion']).meat).toEqual(['beef broth'])
    expect(checkDiet(['Worcestershire sauce']).diet).toBe('neither')
    expect(checkDiet(['oyster flavoured sauce']).diet).toBe('neither')
    expect(checkDiet(['gelatin', 'sugar']).diet).toBe('neither')
    expect(checkDiet(['boneless chuck roast']).diet).toBe('neither')
  })

  it('calls dairy, eggs and honey vegetarian', () => {
    expect(checkDiet(['eggs', 'flour']).diet).toBe('vegetarian')
    expect(checkDiet(['Greek yogurt', 'honey']).diet).toBe('vegetarian')
    expect(checkDiet(['paneer', 'spinach']).animal).toEqual(['paneer'])
  })

  it('calls plant food vegan, plant versions of animal food too', () => {
    expect(checkDiet(['chickpeas', 'tahini', 'lemon']).diet).toBe('vegan')
    expect(checkDiet(['oat milk', 'peanut butter', 'banana']).diet).toBe('vegan')
    expect(checkDiet(['vegetable broth', 'butternut squash', 'coconut milk']).diet).toBe('vegan')
    expect(checkDiet(['vegan butter', 'Beyond sausage']).diet).toBe('vegan')
    expect(checkDiet(['oyster or shiitake mushrooms', 'eggplant', 'cream of tartar']).diet).toBe('vegan')
  })

  it('does not count a stock or curry paste it cannot be sure of', () => {
    const check = checkDiet(['low sodium broth', 'lentils'])
    expect(check.diet).toBe('neither')
    expect(check.unsure).toEqual(['low sodium broth'])
    expect(checkDiet(['Thai red curry paste']).unsure).toHaveLength(1)
  })

  it('lists what a vegan might still check', () => {
    expect(veganDoubts(['puff pastry sheets', 'potatoes', 'butter'])).toEqual(['puff pastry sheets'])
  })
})

describe('recipeDiet', () => {
  it('takes the household correction over the ingredients', () => {
    expect(recipeDiet({ diet_override: 'vegetarian' }, ['low sodium broth'])).toBe('vegetarian')
    expect(recipeDiet({ diet_override: null }, ['chicken'])).toBe('neither')
    expect(recipeDiet({}, undefined)).toBeNull()
  })
})
