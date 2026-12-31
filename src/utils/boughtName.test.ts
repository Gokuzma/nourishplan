import { describe, it, expect } from 'vitest'
import { isGeneralName, nameFromLine, productsFor, saysAllOf } from './boughtName'
import type { ReceiptLine } from './receiptMatch'

const line = (name: string, plainName: string, brand: string | null = null): ReceiptLine => ({ name, plainName, brand, price: 5, quantity: null, unit: null })
const products = [
  { name: "Farmer's Market Grape Tomatoes", brand: "Farmer's Market" },
  { name: 'Grape tomatoes', brand: null },
  { name: 'Rice Crackers', brand: 'No Name' },
  { name: 'Jasmine Rice', brand: 'Rooster' },
]

describe('nameFromLine', () => {
  it("takes the order's product over a recipe's name for it", () => {
    expect(nameFromLine(line('Beef Inside Round Marinating Steak, Club Pack', 'inside round steak'), 'flank steak', true)).toBe('Beef Inside Round Marinating Steak, Club Pack')
  })

  it('puts the brand in front when it is printed apart', () => {
    expect(nameFromLine(line('Garlic Powder', 'garlic powder', 'No Name'), 'garlic powder', true)).toBe('No Name Garlic Powder')
    expect(nameFromLine(line('Tamam Sliced Pickled Turnips', 'pickled turnip', 'Tamam'), 'pickled turnip', true)).toBe('Tamam Sliced Pickled Turnips')
  })

  it('tells a 0% yogurt from the 2% one on the list', () => {
    expect(nameFromLine(line('Plain Greek Yogurt Club Size 0% M.F.', 'greek yogurt', "President's Choice"), "PRESIDENT'S CHOICE 2% M.F. Plain Greek Yogurt Club Size", false))
      .toBe("President's Choice Plain Greek Yogurt Club Size 0% M.F.")
  })

  it("keeps the list's name when the line says no more", () => {
    expect(nameFromLine(line('Grape Tomatoes', 'grape tomatoes'), "Farmer's Market Grape Tomatoes", false)).toBe("Farmer's Market Grape Tomatoes")
    expect(nameFromLine(line('Green Onion', 'green onion'), 'green onion', true)).toBe('green onion')
  })

  it("puts a till's short code in plain words, and only for a general name", () => {
    expect(nameFromLine(line('INS RND STK', 'inside round steak'), 'flank steak', true)).toBe('Inside round steak')
    expect(nameFromLine(line('SALSA', 'mild salsa'), 'Tostitos Medium Chunky Salsa', false)).toBe('Tostitos Medium Chunky Salsa')
  })

  it('names one that was not on the list', () => {
    expect(nameFromLine(line('BNLS CHKN', 'boneless chicken'), '', false)).toBe('Boneless chicken')
    expect(nameFromLine(line('English Cucumber', 'cucumber'), '', false)).toBe('English Cucumber')
  })
})

describe('isGeneralName', () => {
  it('marks a short name with no brand, and not a product had before', () => {
    expect(isGeneralName('flank steak', null, products)).toBe(true)
    expect(isGeneralName('rice crackers', null, products)).toBe(false)
    expect(isGeneralName('Garlic Powder', 'No Name', products)).toBe(false)
    expect(isGeneralName('Chicken Breast, Club Pack Boneless Skinless', null, products)).toBe(false)
  })
})

describe('productsFor', () => {
  it('finds the products a general name has stood for', () => {
    expect(productsFor('grape tomatoes', products)).toEqual(["Farmer's Market Grape Tomatoes"])
    expect(productsFor('flank steak', products)).toEqual([])
    expect(productsFor('', products)).toEqual([])
  })
})

describe('saysAllOf', () => {
  it('goes by whole words, whatever their order or number', () => {
    expect(saysAllOf('Farmer’s Market Grape Tomatoes', "farmer's market tomato")).toBe(true)
    expect(saysAllOf('Greek Yogurt 0%', 'Greek Yogurt 2%')).toBe(false)
  })
})
