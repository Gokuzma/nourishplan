// Another milk in a chain's drink. The chains publish the standard recipe
// only, so the change is worked out from the milk itself and is an estimate:
// the millilitres of milk in the drink, times the difference between the two.

import type { DrinkMilk, MilkName, NormalizedFoodResult } from '../types/database'
import { nutritionOfUnit, type PortionUnit } from './portionUnits'

interface MilkFigures { label: string; calories: number; protein: number; fat: number; carbs: number; sugar: number }

/** Per 100 ml. Dairy from Canadian labels; oat from what separates Starbucks Canada's Oat Latte from its Caffè Latte; the rest typical of the café versions. */
export const MILKS: Record<MilkName, MilkFigures> = {
  '2%': { label: '2% milk', calories: 52, protein: 3.5, fat: 2, carbs: 4.8, sugar: 4.8 },
  skim: { label: 'skim milk', calories: 36, protein: 3.5, fat: 0.1, carbs: 5, sugar: 5 },
  whole: { label: 'whole milk', calories: 64, protein: 3.4, fat: 3.2, carbs: 4.8, sugar: 4.8 },
  'lactose-free': { label: 'lactose-free 2% milk', calories: 52, protein: 3.5, fat: 2, carbs: 4.8, sugar: 4.8 },
  oat: { label: 'oat milk', calories: 53, protein: 1, fat: 2.4, carbs: 6.5, sugar: 1.8 },
  almond: { label: 'almond milk', calories: 24, protein: 0.6, fat: 1.4, carbs: 2.1, sugar: 1.8 },
  soy: { label: 'soy milk', calories: 45, protein: 3.1, fat: 1.8, carbs: 3.8, sugar: 2.8 },
  coconut: { label: 'coconut milk', calories: 32, protein: 0.3, fat: 2, carbs: 3.3, sugar: 3 },
}

export const MILK_NAMES = Object.keys(MILKS) as MilkName[]

/** Millilitres of milk in one of the unit, or null when it is not known. */
function milkIn(food: NormalizedFoodResult, milk: DrinkMilk, unit: PortionUnit): number | null {
  const usual = food.portions?.[0]
  if (!usual) return null
  // A drink in one size only is kept under ''
  const ofUsual = milk.ml[usual.description] ?? milk.ml['']
  if (unit.size && unit.size !== true) return milk.ml[unit.description] ?? null
  if (unit.size || unit.description === usual.description) return ofUsual ?? null
  // By the cup or the millilitre: its share of the usual size
  return ofUsual != null && usual.grams > 0 ? (ofUsual * unit.grams) / usual.grams : null
}

/** The nutrition of one of a unit, made with the milk picked. The chain's own figures when that is the standard one. */
export function nutritionWithMilk(food: NormalizedFoodResult, unit: PortionUnit, picked: MilkName | null): ReturnType<typeof nutritionOfUnit> {
  const own = nutritionOfUnit(food, unit)
  if (!food.milk || !picked || picked === food.milk.base) return own
  const ml = milkIn(food, food.milk, unit)
  if (ml == null) return own
  const from = MILKS[food.milk.base]
  const to = MILKS[picked]
  const changed = (value: number, key: 'calories' | 'protein' | 'fat' | 'carbs' | 'sugar') => Math.max(0, Math.round((value + (ml / 100) * (to[key] - from[key])) * 10) / 10)
  return {
    calories: changed(own.calories, 'calories'),
    protein: changed(own.protein, 'protein'),
    fat: changed(own.fat, 'fat'),
    carbs: changed(own.carbs, 'carbs'),
    micronutrients: own.micronutrients.sugar != null ? { ...own.micronutrients, sugar: changed(own.micronutrients.sugar, 'sugar') } : own.micronutrients,
  }
}

/** The food as it is logged with another milk: "Caffè Latte (oat milk)". */
export function withMilk(food: NormalizedFoodResult, picked: MilkName | null): string {
  return food.milk && picked && picked !== food.milk.base ? `${food.name} (${MILKS[picked].label})` : food.name
}
