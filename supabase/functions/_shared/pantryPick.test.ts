import { describe, expect, it } from 'vitest'
import { featuresPerRequest, groupPantry, houseProteins, isCookedIngredient, isFlavouring, proteinsPerRequest } from './pantryPick'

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

describe('proteins', () => {
  it('counts three kinds of tuna as one protein, use-soon ones first', () => {
    const groups = { useSoon: ['Eggs, Medium', 'Pork Tenderloin'], mains: ['Flaked Light Tuna, Lemon & Pepper', 'Flaked Light Tuna, Thai Chili', 'Tuna, Solid Light in Water', 'Chicken Breast', 'Rice'], flavourings: [] }
    const proteins = houseProteins(groups, () => 0)
    expect(proteins.slice(0, 2)).toEqual(['pork', 'eggs'])
    expect(proteins.filter(p => p === 'tuna')).toHaveLength(1)
    expect(proteins).toHaveLength(4)
  })
  it('gives each request its own proteins while there are enough', () => {
    const lists = proteinsPerRequest(['chicken', 'tuna', 'pork', 'eggs', 'beef', 'lentils'], 3, 2)
    expect(lists).toEqual([['chicken', 'tuna'], ['pork', 'eggs'], ['beef', 'lentils']])
    expect(proteinsPerRequest([], 2, 2)).toEqual([[], []])
  })
})

describe('isCookedIngredient', () => {
  it('takes cooked meat put by in portions', () => {
    for (const name of ['Mexican Chicken, cooked shredded (frozen 1 cup, Fall 2025)', 'Pulled Pork, cooked (frozen 1/4 cup packs)', 'Salsa Verde Chicken, frozen pack', 'BBQ Chicken Drumsticks (cooked), frozen pack']) {
      expect(isCookedIngredient(name), name).toBe(true)
    }
  })
  it('leaves finished dishes out', () => {
    for (const name of ['Butter Chicken (no rice), frozen block', 'Chicken Noodle Soup, frozen jar', 'Mexican Beef Rice', 'Chicken Parmesan', 'Chicken Strips', 'Chicken Nuggets Cutlettes', 'Cheese Pizza', 'Egg, Sausage & Cheese Breakfast Burritos']) {
      expect(isCookedIngredient(name), name).toBe(false)
    }
  })
})

describe('pet food', () => {
  it('is never the family\'s food, but a hot dog is', () => {
    const groups = groupPantry([
      { food_name: 'DOG DELIGHTS CHEWY LAMB STICKS', expires_at: null, storage_location: 'fridge' },
      { food_name: 'Temptations Cat Treats', expires_at: null, storage_location: 'pantry' },
      { food_name: 'Hot Dog Buns', expires_at: null, storage_location: 'pantry' },
    ], '2026-12-13')
    expect(groups.mains).toEqual(['Hot Dog Buns'])
  })
})
