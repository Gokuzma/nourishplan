import { describe, expect, it } from 'vitest'
import type { CustomFood } from '../types/database'
import { findSavedFoods, homeFoods, savedChains, withoutChain } from './savedFoods'

const food = (name: string, kind: CustomFood['kind'], brand: string | null = null) => ({ id: name, name, brand, kind }) as unknown as CustomFood
const foods = [
  food('bagel, plain', 'ingredient'),
  food('Everything Bagel', 'menu', 'Tim Hortons'),
  food('Latte', 'menu', 'Starbucks'),
  food('Latte', 'menu', 'Tim Hortons'),
  food('Eggnog Latte', 'own', 'Starbucks'),
  food('Banana bagel loaf', 'own'),
]
const names = (list: CustomFood[]) => list.map(item => `${item.name}${item.brand ? ` (${item.brand})` : ''}`)

describe('withoutChain', () => {
  it('takes the chain out of a search, by its name or what people call it', () => {
    expect(withoutChain('Tim Hortons', 'tims bagel')).toBe('bagel')
    expect(withoutChain('Tim Hortons', "Tim's bagel")).toBe('bagel')
    expect(withoutChain('Tim Hortons', 'tim hortons')).toBe('')
    expect(withoutChain('Starbucks', 'latte starbuck')).toBe('latte')
  })
  it('is null when the chain is not named', () => {
    expect(withoutChain('Tim Hortons', 'latte')).toBeNull()
    expect(withoutChain('Starbucks', '')).toBeNull()
    expect(withoutChain('Burger King', 'burger')).toBeNull()
  })
})

describe('findSavedFoods', () => {
  it('keeps menus out until the chain is named, and ingredients after your own', () => {
    const found = findSavedFoods(foods, 'bagel')
    expect(names(found.yours)).toEqual(['Banana bagel loaf'])
    expect(found.menu).toEqual([])
    expect(names(found.ingredients)).toEqual(['bagel, plain'])
  })
  it('finds the menu item once the chain is named', () => {
    expect(names(findSavedFoods(foods, 'tims bagel').menu)).toEqual(['Everything Bagel (Tim Hortons)'])
    const latte = findSavedFoods(foods, 'starbucks latte')
    expect(names(latte.menu)).toEqual(['Latte (Starbucks)'])
    expect(names(latte.yours)).toEqual(['Eggnog Latte (Starbucks)'])
  })
  it('lists the whole menu for the name alone, and none with nothing typed', () => {
    expect(findSavedFoods(foods, 'tims').menu).toHaveLength(2)
    expect(findSavedFoods(foods, '').menu).toEqual([])
    expect(findSavedFoods(foods, '').yours).toHaveLength(2)
  })
  it('leaves menus out of cooking and shopping, your own first', () => {
    expect(names(homeFoods(foods))).toEqual(['Eggnog Latte (Starbucks)', 'Banana bagel loaf', 'bagel, plain'])
    expect(savedChains(foods)).toEqual(['Starbucks', 'Tim Hortons'])
  })
})
