import type { NormalizedFoodResult } from '../../types/database'
import { useMicrosShown } from '../../utils/microsPref'

interface FoodDetailPanelProps {
  food: NormalizedFoodResult
  onClose: () => void
  onAdd?: (food: NormalizedFoodResult) => void
}

function NutrientRow({ label, value, unit = 'g', bold = false }: {
  label: string
  value: number | undefined
  unit?: string
  bold?: boolean
}) {
  if (value === undefined || value === null) return null
  return (
    <div className={`flex justify-between py-1.5 border-b border-secondary/40 last:border-0 ${bold ? 'font-semibold' : ''}`}>
      <span className={bold ? 'text-text' : 'text-text/70'}>{label}</span>
      <span className={bold ? 'text-primary' : 'text-text/70'}>
        {value % 1 === 0 ? value : value.toFixed(1)}{unit}
      </span>
    </div>
  )
}

const MICRO_LABELS: Record<string, string> = {
  vitamin_d: 'Vitamin D',
  calcium: 'Calcium',
  iron: 'Iron',
  potassium: 'Potassium',
  vitamin_c: 'Vitamin C',
  vitamin_a: 'Vitamin A',
}

export function FoodDetailPanel({ food, onClose, onAdd }: FoodDetailPanelProps) {
  const microsOn = useMicrosShown()
  // One of the household's own foods says what a serving of it is
  const serving = food.source === 'custom' && food.portions?.[0] && food.portions[0].grams > 0 ? food.portions[0] : undefined
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Panel */}
      <div className="relative bg-surface rounded-t-2xl sm:rounded-2xl shadow-xl w-full max-w-md max-h-[85vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between p-4 border-b border-secondary/40">
          <div>
            <h2 className="font-bold text-lg text-primary leading-tight pr-4">{food.name}</h2>
            {food.brand && <p className="text-sm text-text/70" data-testid="food-detail-brand">{food.brand}</p>}
            <span className="text-xs text-text/50">{food.source === 'usda' ? 'USDA' : food.source === 'cnf' ? 'Canadian Nutrient File' : food.about ? 'From your inventory' : 'My Foods'}</span>
          </div>
          <button
            onClick={onClose}
            className="shrink-0 w-8 h-8 rounded-full bg-secondary/60 flex items-center justify-center text-text/60 hover:text-text hover:bg-secondary transition-colors"
            aria-label="Close"
          >
            ×
          </button>
        </div>

        {/* What the house knows of it */}
        {food.about && food.about.length > 0 && (
          <ul className="px-4 pt-3 text-sm text-text/70" data-testid="food-detail-about">
            {food.about.map(line => <li key={line} className="py-0.5">{line}</li>)}
          </ul>
        )}

        {/* A serving, for a food of the household's own */}
        {serving && (
          <div className="p-4 pb-0">
            <p className="text-xs text-text/50 mb-3 font-medium uppercase tracking-wide">Nutrition per {serving.size ? serving.description : 'serving'}{food.servingOnly ? '' : ` (${Math.round(serving.grams * 10) / 10} ${food.liquid ? 'ml' : 'g'})`}</p>
            <NutrientRow label="Calories" value={Math.round(food.calories * serving.grams / 100)} unit=" kcal" bold />
            <NutrientRow label="Protein" value={Math.round(food.protein * serving.grams / 10) / 10} bold />
            <NutrientRow label="Fat" value={Math.round(food.fat * serving.grams / 10) / 10} bold />
            <NutrientRow label="Carbohydrates" value={Math.round(food.carbs * serving.grams / 10) / 10} bold />
          </div>
        )}

        {/* The other sizes it comes in */}
        {food.portions?.some(portion => portion.size && portion.size !== true) && (
          <div className="p-4 pb-0" data-testid="food-detail-sizes">
            <p className="text-xs text-text/50 mb-2 font-medium uppercase tracking-wide">Also comes as</p>
            {food.portions.map(portion => (portion.size && portion.size !== true ? (
              <p key={portion.description} className="text-sm text-text/70 py-1 border-b border-secondary/40 last:border-0">
                <span className="text-text">{portion.description}</span>{food.servingOnly ? '' : ` (${Math.round(portion.grams)} ${food.liquid ? 'ml' : 'g'})`} · {Math.round(portion.size.calories)} kcal · P {portion.size.protein} · C {portion.size.carbs} · F {portion.size.fat}
              </p>
            ) : null))}
          </div>
        )}

        {/* Nutrition per 100g */}
        {!food.servingOnly && (
        <div className="p-4">
          <p className="text-xs text-text/50 mb-3 font-medium uppercase tracking-wide">Nutrition per 100 {food.liquid ? 'ml' : 'g'}</p>

          <div className="mb-2">
            <NutrientRow label="Calories" value={food.calories} unit=" kcal" bold />
            <NutrientRow label="Protein" value={food.protein} bold />
            <NutrientRow label="Fat" value={food.fat} bold />
            <NutrientRow label="Carbohydrates" value={food.carbs} bold />
          </div>

          {(food.fiber !== undefined || food.sugar !== undefined || food.sodium !== undefined) && (
            <div className="mt-3">
              <p className="text-xs text-text/40 mb-1 font-medium">Other nutrients</p>
              <NutrientRow label="Fiber" value={food.fiber} />
              <NutrientRow label="Sugar" value={food.sugar} />
              <NutrientRow label="Sodium" value={food.sodium} unit="mg" />
            </div>
          )}

          {microsOn && food.micronutrients && Object.keys(food.micronutrients).length > 0 && (
            <div className="mt-3">
              <p className="text-xs text-text/40 mb-1 font-medium">Micronutrients</p>
              {Object.entries(food.micronutrients).map(([key, value]) => (
                <NutrientRow
                  key={key}
                  label={MICRO_LABELS[key] ?? key}
                  value={value}
                  unit=""
                />
              ))}
            </div>
          )}
        </div>
        )}

        {/* Add button */}
        {onAdd && (
          <div className="p-4 pt-0">
            <button
              onClick={() => onAdd(food)}
              className="w-full bg-primary text-white rounded-[--radius-btn] py-2.5 font-semibold hover:opacity-90 transition-opacity"
            >
              Add to Recipe
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
