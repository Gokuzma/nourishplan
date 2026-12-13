import { describe, expect, it } from 'vitest'
import { featuresPerRequest, groupPantry, isFlavouring } from './pantryPick'

describe('isFlavouring', () => {
  it('knows sauces, seasonings and baking goods', () => {
    for (const name of ['Thousand Island Dressing', 'Fish & Chip Malt Vinegar', 'Unflavoured Gelatine', 'Hoisin Sauce', 'Smoked Paprika', 'Tahini Sauce with Herbs', 'Ranch Dip pouch', 'Barrel Sauerkraut']) {
      expect(isFlavouring(name), name).toBe(true)
    }
  })
  it('keeps foods that are packed in or flavoured with one', () => {
    for (const name of ['Sliced Peaches in Light Syrup', 'Diced Tomatoes, Organic, No Salt Added', 'Crispy Minis Apple Cinnamon Rice Cakes', 'Yogourt Granola Bar, Vanilla', 'Mixed Sweet Peppers', 'Bell pepper', 'Pork Tenderloin', 'Eggs, Medium', 'Pistachios, No Shells, Lightly Salted']) {
      expect(isFlavouring(name), name).toBe(false)
    }
  })
})

describe('groupPantry', () => {
  const today = '2026-12-13'
  it('counts only fresh food due within the week as use-soon, soonest first', () => {
    const groups = groupPantry([
      { food_name: 'Pork Tenderloin', expires_at: '2026-12-18', storage_location: 'fridge' },
      { food_name: 'Spinach', expires_at: '2026-12-12', storage_location: 'fridge' },
      { food_name: 'Pistachios', expires_at: '2025-05-01', storage_location: 'fridge' },
      { food_name: 'Ramen Noodles', expires_at: '2025-03-20', storage_location: 'pantry' },
      { food_name: 'Banana', expires_at: '2026-12-14', storage_location: 'pantry' },
      { food_name: 'Lentils', expires_at: null, storage_location: 'pantry' },
      { food_name: 'Hoisin Sauce', expires_at: '2025-09-28', storage_location: 'fridge' },
    ], today)
    expect(groups.useSoon).toEqual(['Spinach', 'Pork Tenderloin'])
    expect(groups.mains).toEqual(['Pistachios', 'Ramen Noodles', 'Banana', 'Lentils'])
    expect(groups.flavourings).toEqual(['Hoisin Sauce'])
  })
})

describe('featuresPerRequest', () => {
  it('gives each request its own foods, use-soon food dealt out first', () => {
    const features = featuresPerRequest({ useSoon: ['Spinach', 'Eggs'], mains: ['Rice', 'Beef', 'Peas', 'Carrots'], flavourings: [] }, 2, 3, () => 0)
    expect(features[0][0]).toBe('Spinach')
    expect(features[1][0]).toBe('Eggs')
    expect(features.flat()).toHaveLength(6)
    expect(new Set(features.flat()).size).toBe(6)
  })
})
