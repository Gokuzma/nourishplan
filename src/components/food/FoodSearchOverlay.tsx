import { useState, useEffect, useRef } from 'react'
import { useFoodSearch } from '../../hooks/useFoodSearch'
import { useCustomFoods, useDeleteCustomFood } from '../../hooks/useCustomFoods'
import { useInventoryItems } from '../../hooks/useInventory'
import { useInsertFoodLog, useRecentFoods } from '../../hooks/useFoodLogs'
import { useHousehold, useHouseholdMembers, useMemberProfiles } from '../../hooks/useHousehold'
import { useAuth } from '../../hooks/useAuth'
import { supabase } from '../../lib/supabase'
import { PortionStepper } from '../log/PortionStepper'
import { convertQuantity, unitsForFood, type PortionUnit } from '../../utils/portionUnits'
import { MILKS, MILK_NAMES, nutritionWithMilk, withMilk } from '../../utils/drinkMilk'
import { FoodDetailPanel } from './FoodDetailPanel'
import { CustomFoodForm } from './CustomFoodForm'
import type { NormalizedFoodResult, CustomFood, InventoryItem, FoodLog, MilkName } from '../../types/database'
import { ModalCloseButton } from '../ModalCloseButton'
import { anyMatchesSearch } from '../../utils/search'
import { findSavedFoods, savedChains } from '../../lib/savedFoods'

interface FoodSearchOverlayProps {
  mode: 'log' | 'select'
  // log mode props
  logDate?: string
  memberId?: string
  memberType?: 'user' | 'profile'
  onClose: () => void
  // select mode props
  onSelect?: (food: NormalizedFoodResult) => void
}

type ActiveTab = 'search' | 'myfoods'

interface VerificationResult {
  verified: boolean
  warning?: string
  reason?: string
}

/**
 * A food in the house with a serving's nutrition saved, as a food to pick: its
 * values worked out per 100 g from the serving.
 */
// What a serving of an inventory item weighs: saved on it, or for something kept
// by count, the size of one over the servings in it
function servingGramsOf(item: InventoryItem): number | null {
  if (item.serving_grams != null && item.serving_grams > 0) return Number(item.serving_grams)
  if (item.unit === 'units' && item.unit_size != null && item.unit_size > 0 && item.servings_per_unit != null && item.servings_per_unit > 0) return Number(item.unit_size) / Number(item.servings_per_unit)
  return null
}

function inventoryItemToNormalized(item: InventoryItem): NormalizedFoodResult {
  // No weight known for a serving (a ready meal kept by count): carried as a serving of 100, never shown as grams
  const knownGrams = servingGramsOf(item)
  const servingGrams = knownGrams ?? 100
  const per100 = (value: number | null) => Math.round(((value ?? 0) / servingGrams) * 1000) / 10
  return {
    id: item.id,
    // The inventory's own name, so a recipe that uses it finds it in the house
    name: item.food_name,
    source: 'custom',
    calories: per100(item.serving_calories),
    protein: per100(item.serving_protein_g),
    fat: per100(item.serving_fat_g),
    carbs: per100(item.serving_carbs_g),
    // The rest of the label, when it was entered: what is logged from it carries it
    fiber: item.serving_fiber_g != null && knownGrams != null ? per100(item.serving_fiber_g) : undefined,
    sugar: item.serving_sugar_g != null && knownGrams != null ? per100(item.serving_sugar_g) : undefined,
    sodium: item.serving_sodium_mg != null && knownGrams != null ? per100(item.serving_sodium_mg) : undefined,
    micronutrients: knownGrams != null ? Object.fromEntries(Object.entries(item.serving_micronutrients ?? {}).map(([key, value]) => [key, per100(Number(value))])) : undefined,
    portions: [
      { description: item.serving_description ? `serving (${item.serving_description})` : 'serving', grams: servingGrams },
      ...(knownGrams != null && item.piece_grams ? [{ description: 'piece', grams: Number(item.piece_grams) }] : []),
      ...(knownGrams != null && item.unit === 'units' && item.unit_size ? [{ description: 'container', grams: item.unit_size }] : []),
    ],
    // Kept by the litre or the millilitre: a serving of it is so many ml
    liquid: item.unit === 'ml' || item.unit === 'L' || item.unit_size_unit === 'ml',
    servingOnly: knownGrams == null,
    brand: item.brand,
    about: [
      `In your inventory: ${Math.round(Number(item.quantity_remaining) * 100) / 100}${item.unit === 'units' ? '' : ` ${item.unit}`} in the ${item.storage_location}`,
      ...(knownGrams != null ? [`A serving is ${Math.round(knownGrams * 10) / 10} ${item.unit === 'ml' || item.unit === 'L' || item.unit_size_unit === 'ml' ? 'ml' : 'g'}`] : []),
      ...(item.unit === 'units' && item.unit_size ? [`One is ${Math.round(Number(item.unit_size))} ${item.unit_size_unit === 'ml' ? 'ml' : 'g'}`] : []),
      ...(item.piece_grams ? [`One piece weighs ${Math.round(Number(item.piece_grams) * 10) / 10} g`] : []),
      item.nutrition_source === 'estimate' ? 'Nutrition is an estimate, not from the label' : item.nutrition_source === 'barcode' ? 'Nutrition read from the barcode' : 'Nutrition as entered by the household',
    ],
  }
}

function customFoodToNormalized(food: CustomFood): NormalizedFoodResult {
  return {
    id: food.id,
    name: food.name,
    brand: food.brand ?? undefined,
    liquid: !!food.is_liquid,
    servingOnly: !!food.by_serving,
    milk: food.milk ?? undefined,
    source: 'custom',
    calories: food.calories_per_100g,
    protein: food.protein_per_100g,
    fat: food.fat_per_100g,
    carbs: food.carbs_per_100g,
    fiber: food.fiber_per_100g ?? undefined,
    sugar: food.sugar_per_100g ?? undefined,
    sodium: food.sodium_per_100g ?? undefined,
    micronutrients: food.micronutrients,
    // Its own serving comes first (a 473 ml latte is logged as one latte, not by the 100 ml):
    // the figures shown and the amount logged start from it
    // With sizes, the usual one goes by its name and the others follow, smallest first
    portions: [
      ...(food.serving_grams > 0
        ? [food.sizes?.length ? { description: food.serving_description?.trim() || 'Usual size', grams: food.serving_grams, size: true as const } : { description: 'serving', grams: food.serving_grams }]
        : []),
      ...[...(food.sizes ?? [])].sort((a, b) => a.grams - b.grams).map(size => ({ description: size.description, grams: size.grams, size })),
      ...(food.portions ?? []).filter(p => p.description !== 'serving').map(p => ({ description: p.description, grams: p.grams })),
    ],
    about: [
      ...(food.by_serving ? [] : [`A serving is ${food.weight_estimated ? 'about ' : ''}${Math.round(food.serving_grams * 10) / 10} ${food.is_liquid ? 'ml' : 'g'}${food.serving_description ? ` (${food.serving_description})` : ''}${food.weight_estimated ? '. The weight is an estimate' : ''}`]),
      food.kind === 'menu' ? `Nutrition from ${food.brand ?? 'the chain'}, for the standard recipe` : 'Nutrition as you entered it',
    ],
  }
}

function MacroText({ food }: { food: NormalizedFoodResult }) {
  // One of the household's own foods says what a serving of it is (a package,
  // a slice): that is the figure to log by, so it is shown ahead of per 100 g
  const serving = food.source === 'custom' ? food.portions?.[0] : undefined
  if (serving && serving.grams > 0) {
    const share = serving.grams / 100
    const unit = food.liquid ? 'ml' : 'g'
    return (
      <span className="text-xs text-text/50 shrink-0 ml-2 text-right" data-testid="per-serving">
        <span className="font-medium text-text/70">{Math.round(food.calories * share)}</span>
        <span> kcal {serving.size ? '·' : 'a'} {serving.description}{food.servingOnly ? '' : ` (${Math.round(serving.grams)} ${unit})`}</span>
        <span className="hidden sm:inline"> · P {(food.protein * share).toFixed(1)}g · C {(food.carbs * share).toFixed(1)}g · F {(food.fat * share).toFixed(1)}g</span>
        {serving.size
          ? <span className="block text-text/40">also {food.portions!.filter(portion => portion.size && portion !== serving).map(portion => portion.description).join(', ')}</span>
          : !food.servingOnly && <span className="block text-text/40">{Math.round(food.calories)} kcal per 100 {unit}</span>}
      </span>
    )
  }
  return (
    <span className="text-xs text-text/50 shrink-0 ml-2 text-right">
      <span className="font-medium text-text/70">{Math.round(food.calories)}</span>
      <span> kcal per 100 g</span>
      <span className="hidden sm:inline"> · P {food.protein.toFixed(1)}g · C {food.carbs.toFixed(1)}g · F {food.fat.toFixed(1)}g</span>
    </span>
  )
}

function SourceBadge({ source }: { source: NormalizedFoodResult['source'] }) {
  if (source === 'custom') return null
  return (
    <span className="shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded bg-secondary/60 text-text/50 leading-none">
      {source === 'cnf' ? 'CNF' : 'USDA'}
    </span>
  )
}

function LoadingSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      {[1, 2, 3].map(i => (
        <div key={i} className="h-12 rounded-[--radius-btn] bg-secondary/50 animate-pulse" />
      ))}
    </div>
  )
}

async function verifyFoodResults(
  foods: NormalizedFoodResult[],
): Promise<Record<string, VerificationResult>> {
  const results: Record<string, VerificationResult> = {}
  const top5 = foods.slice(0, 5)
  if (top5.length === 0) return results

  // One call checks all five (audit 2026-12-10: it was a call each). The function
  // reads each food's values under the name of their source.
  const { data, error } = await supabase.functions.invoke('verify-nutrition', {
    body: {
      foods: top5.map(food => ({
        id: food.id,
        foodName: food.name,
        [food.source === 'cnf' ? 'cnfValues' : 'usdaValues']: { calories: food.calories, protein: food.protein, fat: food.fat, carbs: food.carbs },
      })),
    },
  })
  if (error || !data?.results) return results
  for (const food of top5) {
    const answer = data.results[food.id] as { verified?: boolean; reason?: string; warnings?: unknown } | undefined
    if (!answer) continue
    const warnings = Array.isArray(answer.warnings) ? answer.warnings.filter((warning): warning is string => typeof warning === 'string') : []
    results[food.id] = {
      verified: answer.verified ?? false,
      warning: warnings[0] ?? undefined,
      reason: answer.reason ?? undefined,
    }
  }
  return results
}

const buildUnits = (food: NormalizedFoodResult): PortionUnit[] => {
  if (!food.servingOnly) return unitsForFood(food.portions, !!food.liquid)
  // No weight known: its sizes by name, or just the serving
  const sizes = (food.portions ?? []).filter(portion => portion.size)
  return sizes.length > 0 ? sizes.map(portion => ({ ...portion, label: portion.description })) : [{ description: 'serving', grams: 100, label: 'serving' }]
}

interface ResultRowProps {
  food: NormalizedFoodResult
  mode: 'log' | 'select'
  isExpanded: boolean
  onRowClick: () => void
  onViewDetails: (food: NormalizedFoodResult) => void
  onLog?: (food: NormalizedFoodResult, quantity: number, unit: PortionUnit, milk?: MilkName | null) => Promise<void>
  isLogging?: boolean
  logError?: boolean
  verification?: VerificationResult
  canEdit?: boolean
  onEdit?: () => void
  onDelete?: () => void
}

function ResultRow({
  food,
  mode,
  isExpanded,
  onRowClick,
  onViewDetails,
  onLog,
  isLogging,
  logError,
  verification,
  canEdit,
  onEdit,
  onDelete,
}: ResultRowProps) {
  const units = buildUnits(food)
  const [quantity, setQuantity] = useState(1.0)
  const [selectedUnit, setSelectedUnit] = useState<PortionUnit>(units[0])
  // What the chosen amount comes to, as it is typed
  const amount = quantity * selectedUnit.grams
  const [milk, setMilk] = useState<MilkName | null>(food.milk?.base ?? null)
  const each = nutritionWithMilk(food, selectedUnit, milk)
  const of = (perUnit: number) => Math.round(perUnit * quantity * 10) / 10
  const [showVerifTooltip, setShowVerifTooltip] = useState(false)

  return (
    <div
      className={`bg-surface rounded-[--radius-card] px-3 py-2.5 border transition-colors ${
        isExpanded ? 'border-primary/40' : 'border-secondary hover:border-primary/40'
      }`}
    >
      {/* Collapsed row content */}
      <div
        className="flex flex-wrap sm:flex-nowrap items-center gap-x-2 gap-y-1 cursor-pointer"
        onClick={onRowClick}
        role="button"
        aria-expanded={mode === 'log' ? isExpanded : undefined}
      >
        {/* On a phone the name has its own line, so the figures and buttons never squeeze it out */}
        <span className="text-sm text-text basis-full min-w-0 sm:basis-auto sm:flex-1 sm:truncate">{food.name}{food.brand ? <span className="text-text/50"> · {food.brand}</span> : null}</span>
        <SourceBadge source={food.source} />
        {/* Verification badges */}
        {verification?.verified && !verification.warning && (
          <div className="relative shrink-0">
            <button
              onClick={e => { e.stopPropagation(); setShowVerifTooltip(v => !v) }}
              className="text-xs text-blue-500 hover:text-blue-700 transition-colors leading-none"
              aria-label="AI verification info"
            >
              ⓘ
            </button>
            {showVerifTooltip && (
              <div className="absolute left-0 top-5 z-10 bg-white border border-secondary/60 rounded-lg shadow-lg p-2.5 text-xs text-text w-48">
                <p className="font-medium mb-0.5">AI Verified</p>
                <p className="text-text/60">{verification.reason ?? 'Nutrition values confirmed by AI.'}</p>
              </div>
            )}
          </div>
        )}
        {verification?.warning && (
          <div className="relative shrink-0">
            <button
              onClick={e => { e.stopPropagation(); setShowVerifTooltip(v => !v) }}
              className="text-xs text-amber-500 hover:text-amber-700 transition-colors leading-none"
              aria-label="Nutrition warning info"
            >
              ⚠
            </button>
            {showVerifTooltip && (
              <div className="absolute left-0 top-5 z-10 bg-white border border-amber-200 rounded-lg shadow-lg p-2.5 text-xs text-text w-48">
                <p className="font-medium mb-0.5 text-amber-700">Nutrition Warning</p>
                <p className="text-text/60">{verification.warning}</p>
              </div>
            )}
          </div>
        )}
        <MacroText food={food} />
        {mode === 'select' && (
          <span className="shrink-0 text-xs text-primary font-medium">Add to Recipe</span>
        )}
        <button
          onClick={e => { e.stopPropagation(); onViewDetails(food) }}
          className="shrink-0 text-xs text-primary/70 hover:text-primary border border-primary/30 hover:border-primary/60 rounded px-1.5 py-0.5 transition-colors"
          title="View full nutrition"
        >
          Details
        </button>
        {canEdit && onEdit && (
          <button
            onClick={e => { e.stopPropagation(); onEdit() }}
            className="shrink-0 text-text/40 hover:text-text transition-colors p-1"
            aria-label="Edit food"
          >
            ✎
          </button>
        )}
        {canEdit && onDelete && (
          <button
            onClick={e => { e.stopPropagation(); onDelete() }}
            className="shrink-0 text-text/40 hover:text-red-500 transition-colors p-1"
            aria-label={`Delete ${food.name}`}
          >
            ×
          </button>
        )}
      </div>

      {/* Expanded section — log mode only */}
      {isExpanded && mode === 'log' && (
        <div className="mt-2 pt-2 border-t border-secondary/40 flex flex-col gap-2">
          <PortionStepper
            value={quantity}
            onChange={setQuantity}
            units={units}
            selectedUnit={selectedUnit}
            onUnitChange={unit => { setQuantity(convertQuantity(quantity, selectedUnit, unit)); setSelectedUnit(unit) }}
          />
          {food.milk && (
            <label className="flex items-center gap-2 text-sm text-text/60">
              Milk
              <select
                value={milk ?? food.milk.base}
                onChange={e => setMilk(e.target.value as MilkName)}
                className="flex-1 min-w-0 rounded-[--radius-btn] border border-accent/30 bg-surface px-2 py-2 text-sm text-text focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                {[food.milk.base, ...MILK_NAMES.filter(name => name !== food.milk?.base)].map(name => (
                  <option key={name} value={name}>{MILKS[name].label}{name === food.milk?.base ? ' (standard)' : ''}</option>
                ))}
              </select>
            </label>
          )}
          <p className="text-xs text-text/60" data-testid="log-amount-nutrition">
            {food.servingOnly ? '' : `${Math.round(amount)} ${food.liquid ? 'ml' : 'g'} · `}<span className="font-semibold text-text">{Math.round(each.calories * quantity)} kcal</span> · P {of(each.protein)} g · C {of(each.carbs)} g · F {of(each.fat)} g
            {food.milk && milk !== food.milk.base && <span className="block text-text/50">An estimate: {food.brand ?? 'the chain'} gives figures for {MILKS[food.milk.base].label} only</span>}
          </p>
          {logError && (
            <p className="text-xs text-red-400">Could not save. Try again.</p>
          )}
          <button
            onClick={() => onLog?.(food, quantity, selectedUnit, milk)}
            disabled={isLogging}
            className="w-full rounded-[--radius-btn] bg-primary text-surface py-2 text-sm font-semibold disabled:opacity-50 hover:opacity-90 transition-opacity"
          >
            {isLogging ? 'Logging…' : 'Log Food'}
          </button>
        </div>
      )}
    </div>
  )
}

function SearchTab({
  query,
  mode,
  expandedId,
  onExpandToggle,
  onSelect,
  onViewDetails,
  onLog,
  loggingId,
  logErrorId,
}: {
  query: string
  mode: 'log' | 'select'
  expandedId: string | null
  onExpandToggle: (id: string) => void
  onSelect?: (food: NormalizedFoodResult) => void
  onViewDetails: (food: NormalizedFoodResult) => void
  onLog: (food: NormalizedFoodResult, quantity: number, unit: PortionUnit, milk?: MilkName | null) => Promise<void>
  loggingId: string | null
  logErrorId: string | null
}) {
  const { data, isLoading, error } = useFoodSearch(query)
  const [verificationMap, setVerificationMap] = useState<Record<string, VerificationResult>>({})

  // New results start unchecked; the check for older results is dropped
  const [checkedFor, setCheckedFor] = useState(data)
  if (data !== checkedFor) {
    setCheckedFor(data)
    setVerificationMap({})
  }
  useEffect(() => {
    if (!data || data.length === 0) return
    let current = true
    verifyFoodResults(data).then(results => { if (current) setVerificationMap(results) }).catch(() => {})
    return () => { current = false }
  }, [data])

  if (query.length < 2) {
    return <p className="text-sm text-text/50 text-center py-6">Type at least 2 characters to search all foods.</p>
  }
  if (isLoading) return <LoadingSkeleton />
  if (error) return <p className="text-sm text-red-500 text-center py-4">Search unavailable. Check your connection and try again.</p>
  if (!data || data.length === 0) {
    return (
      <div className="text-center py-8">
        <p className="text-sm font-medium text-text/70">No foods found</p>
        <p className="text-xs text-text/50 mt-1">Try a different spelling. No typo correction is available.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      {data.map(food => (
        <ResultRow
          key={food.id}
          food={food}
          mode={mode}
          isExpanded={expandedId === food.id}
          onRowClick={() => mode === 'select' ? onSelect?.(food) : onExpandToggle(food.id)}
          onViewDetails={onViewDetails}
          onLog={onLog}
          isLogging={loggingId === food.id}
          logError={logErrorId === food.id}
          verification={verificationMap[food.id]}
        />
      ))}
    </div>
  )
}

export function FoodSearchOverlay({
  mode,
  logDate,
  memberId,
  memberType,
  onClose,
  onSelect,
}: FoodSearchOverlayProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>('search')
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [loggingId, setLoggingId] = useState<string | null>(null)
  const [loggedName, setLoggedName] = useState<string | null>(null)
  const loggedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (loggedTimerRef.current) clearTimeout(loggedTimerRef.current) }, [])
  const [logErrorId, setLogErrorId] = useState<string | null>(null)
  const [detailFood, setDetailFood] = useState<NormalizedFoodResult | null>(null)
  const [showAddForm, setShowAddForm] = useState(false)
  const [editingFood, setEditingFood] = useState<CustomFood | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)
  // The ingredients recipes brought in, a thousand of them: listed when asked for, or found by typing
  const [showIngredients, setShowIngredients] = useState(false)
  // Eaten away from the house: what is logged from here takes nothing from the inventory
  const [ateOut, setAteOut] = useState(false)
  // Who it is logged for: the log that is open, and anyone else tapped (maple syrup for everyone)
  const [alsoFor, setAlsoFor] = useState<string[]>([])

  const searchInputRef = useRef<HTMLInputElement>(null)

  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const { data: customFoods, isPending: customLoading } = useCustomFoods()
  const { data: inventoryItems } = useInventoryItems()
  const deleteFood = useDeleteCustomFood()
  const insertLog = useInsertFoodLog()
  const { data: householdMembers = [] } = useHouseholdMembers()
  const { data: managedProfiles = [] } = useMemberProfiles()
  const people: { id: string; type: 'user' | 'profile'; name: string }[] = [
    ...householdMembers.map(member => ({ id: member.user_id, type: 'user' as const, name: member.profiles?.display_name ?? 'Member' })),
    ...managedProfiles.map(profile => ({ id: profile.id, type: 'profile' as const, name: profile.name })),
  ]
  const loggingFor = memberId && memberType
    ? [{ id: memberId, type: memberType }, ...people.filter(person => person.id !== memberId && alsoFor.includes(person.id))]
    : []
  const forWhom = (person: { id: string; type: 'user' | 'profile' }) =>
    person.type === 'user' ? { member_user_id: person.id } : { member_profile_id: person.id }
  const loggedFor = (name: string) => (loggingFor.length > 1 ? `${name} for ${loggingFor.length} people` : name)
  // What this member logged lately, to log the same again in one tap
  const { data: recentFoods = [] } = useRecentFoods(mode === 'log' ? membership?.household_id : undefined, memberId, memberType)

  const isAdmin = membership?.role === 'admin'

  // Autofocus search input on mount
  useEffect(() => {
    searchInputRef.current?.focus()
  }, [])

  // Debounce query with 300ms delay
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 300)
    return () => clearTimeout(timer)
  }, [query])

  function canEditFood(food: CustomFood): boolean {
    if (isAdmin) return true
    return food.created_by === session?.user.id
  }

  function handleRowToggle(id: string) {
    if (mode === 'select') return
    setExpandedId(prev => (prev === id ? null : id))
    setLogErrorId(null)
  }

  async function handleLog(food: NormalizedFoodResult, quantity: number, unit: PortionUnit, milk: MilkName | null = null) {
    if (!logDate || !memberId || !memberType) return

    const each = nutritionWithMilk(food, unit, milk)
    const name = withMilk(food, milk)

    const itemType = food.source === 'custom' ? 'food' : food.source

    setLoggingId(food.id)
    setLogErrorId(null)

    try {
      await Promise.all(loggingFor.map(person => insertLog.mutateAsync({
        ...forWhom(person),
        log_date: logDate,
        slot_name: null,
        meal_id: null,
        item_type: itemType,
        item_id: food.id,
        item_name: name,
        item_brand: food.brand ?? null,
        servings_logged: quantity,
        calories_per_serving: each.calories,
        protein_per_serving: each.protein,
        fat_per_serving: each.fat,
        carbs_per_serving: each.carbs,
        micronutrients: each.micronutrients,
        serving_unit: unit.description,
        serving_grams: food.servingOnly ? null : unit.grams,
        serving_is_liquid: !!food.liquid,
        is_private: false,
        ate_out: ateOut,
      })))
      setExpandedId(null)
      // Visible confirmation — without it users can't tell the log saved and
      // may log the same food twice.
      setLoggedName(loggedFor(name))
      if (loggedTimerRef.current) clearTimeout(loggedTimerRef.current)
      loggedTimerRef.current = setTimeout(() => setLoggedName(null), 2500)
    } catch {
      setLogErrorId(food.id)
    } finally {
      setLoggingId(null)
    }
  }

  // A recent food logged again: the same amount and nutrition as last time, on the day shown
  async function logAgain(row: FoodLog) {
    if (!logDate || !memberId || !memberType) return
    setLoggingId(row.id)
    setLogErrorId(null)
    try {
      await Promise.all(loggingFor.map(person => insertLog.mutateAsync({
        ...forWhom(person),
        log_date: logDate,
        slot_name: null,
        meal_id: null,
        // A side came with a planned meal; on its own it is a food, taken from the house when the day is closed
        item_type: row.item_type === 'side' ? 'food' : row.item_type,
        item_id: row.item_id,
        item_name: row.item_name,
        item_brand: row.item_brand ?? null,
        servings_logged: row.servings_logged,
        calories_per_serving: row.calories_per_serving,
        protein_per_serving: row.protein_per_serving,
        fat_per_serving: row.fat_per_serving,
        carbs_per_serving: row.carbs_per_serving,
        micronutrients: row.micronutrients ?? {},
        serving_unit: row.serving_unit,
        serving_grams: row.serving_grams ?? null,
        serving_is_liquid: row.serving_is_liquid ?? null,
        is_private: false,
        ate_out: ateOut,
      })))
      setLoggedName(loggedFor(row.item_name))
      if (loggedTimerRef.current) clearTimeout(loggedTimerRef.current)
      loggedTimerRef.current = setTimeout(() => setLoggedName(null), 2500)
    } catch {
      setLogErrorId(row.id)
    } finally {
      setLoggingId(null)
    }
  }

  async function handleDeleteCustomFood(id: string) {
    try {
      await deleteFood.mutateAsync(id)
    } finally {
      setDeleteConfirm(null)
    }
  }

  // A chain's menu is listed once the chain is named, and what recipes brought in after the household's own
  const found = findSavedFoods(customFoods ?? [], query)
  const chains = savedChains(customFoods ?? [])
  const foundCount = found.yours.length + found.menu.length + found.ingredients.length
  // Foods in the house that have a serving's nutrition saved, one of each name
  const inventoryFoods = (inventoryItems ?? [])
    .filter(item => !item.is_leftover && item.serving_calories != null)
    .filter((item, index, all) => all.findIndex(other => other.food_name.toLowerCase() === item.food_name.toLowerCase()) === index)
    .filter(item => !query || anyMatchesSearch([item.food_name, item.brand], query))
    .sort((first, second) => first.food_name.localeCompare(second.food_name))
    .map(inventoryItemToNormalized)

  // Listed first on My Foods, and above the search results it matches
  const inventorySection = inventoryFoods.length > 0 && (
    <div className="flex flex-col gap-2" data-testid="inventory-foods">
      <p className="text-xs text-text/50 font-sans pt-2">From your inventory</p>
      {inventoryFoods.map(food => (
        <ResultRow
          key={food.id}
          food={food}
          mode={mode}
          isExpanded={expandedId === food.id}
          onRowClick={() => {
            if (mode === 'select') {
              onSelect?.(food)
              onClose()
            } else {
              handleRowToggle(food.id)
            }
          }}
          onViewDetails={setDetailFood}
          onLog={handleLog}
          isLogging={loggingId === food.id}
          logError={logErrorId === food.id}
        />
      ))}
    </div>
  )

  // One of the saved foods, with its edit and delete buttons
  const customRow = (food: CustomFood) => {
    const normalized = customFoodToNormalized(food)
    return (
      <div key={food.id}>
        <ResultRow
          food={normalized}
          mode={mode}
          isExpanded={expandedId === food.id}
          onRowClick={() => {
            if (mode === 'select') {
              onSelect?.(normalized)
              onClose()
            } else {
              handleRowToggle(food.id)
            }
          }}
          onViewDetails={setDetailFood}
          onLog={handleLog}
          isLogging={loggingId === food.id}
          logError={logErrorId === food.id}
          canEdit={canEditFood(food)}
          onEdit={() => setEditingFood(food)}
          onDelete={() => setDeleteConfirm(food.id)}
        />
        {deleteConfirm === food.id && (
          <div className="flex items-center gap-2 text-xs px-3 py-1.5 bg-surface rounded-b-[--radius-card] border border-t-0 border-secondary -mt-1">
            <span className="text-text/60 flex-1">Delete {food.name.slice(0, 30)}?</span>
            <button onClick={() => handleDeleteCustomFood(food.id)} className="text-red-500 font-semibold min-h-[44px] px-2">Yes, delete</button>
            <button onClick={() => setDeleteConfirm(null)} className="text-primary min-h-[44px] px-2">Keep it</button>
          </div>
        )}
      </div>
    )
  }

  // "1.5 servings (45 g) · 180 kcal": the amount logged last time
  const recentAmount = (row: FoodLog) => {
    const count = Math.round(row.servings_logged * 100) / 100
    const unit = row.serving_unit?.trim() || 'serving'
    // "15 g", not "15 × g (15 g)"; "2 servings"; "0.5 oz (14 g)"
    const byWeight = /^(g|ml)$/i.test(unit)
    const named = unit === 'serving' && count !== 1 ? 'servings' : unit
    const grams = !byWeight && row.serving_grams ? ` (${Math.round(row.serving_grams * row.servings_logged)} ${row.serving_is_liquid ? 'ml' : 'g'})` : ''
    // A unit with its own number ("1 cup"): once it is that, else "2 × 1 cup"
    const amount = /^\d/.test(named) ? (count === 1 ? named : `${count} × ${named}`) : `${count} ${named}`
    return `${amount}${grams} · ${Math.round(row.calories_per_serving * row.servings_logged)} kcal`
  }
  const recentMatches = recentFoods.filter(row => !query || anyMatchesSearch([row.item_name, row.item_brand ?? null], query))
  const recentSection = mode === 'log' && recentMatches.length > 0 && (
    <div className="flex flex-col gap-2" data-testid="recent-foods">
      <p className="text-xs text-text/50 font-sans pt-2">Recent</p>
      {recentMatches.map(row => (
        <div key={row.id} className="bg-surface rounded-[--radius-card] px-3 py-2.5 border border-secondary flex items-center gap-2">
          <span className="text-sm text-text flex-1 min-w-0">
            {row.item_name}{row.item_brand ? <span className="text-text/50"> · {row.item_brand}</span> : null}
            <span className="block text-xs text-text/50">{recentAmount(row)}</span>
            {logErrorId === row.id && <span className="block text-xs text-red-500">Could not log it. Try again.</span>}
          </span>
          <button
            type="button"
            onClick={() => logAgain(row)}
            disabled={loggingId === row.id}
            aria-label={`Log ${row.item_name} again`}
            className="shrink-0 w-9 h-9 rounded-full bg-primary/10 text-primary text-lg font-medium hover:bg-primary/20 disabled:opacity-50"
          >
            +
          </button>
        </div>
      ))}
    </div>
  )

  return (
    <div
      className="fixed inset-0 z-50 bg-background flex flex-col transition-opacity duration-150"
      role="dialog"
      aria-label="Log Food"
    >
      {/* Logged confirmation toast */}
      {loggedName && (
        <div
          role="status"
          className="absolute top-14 left-1/2 -translate-x-1/2 z-10 rounded-[--radius-btn] bg-primary text-white text-sm px-4 py-2 shadow-lg"
        >
          Logged {loggedName} ✓
        </div>
      )}
      {/* Header */}
      <div className="bg-surface border-b border-secondary px-4 py-3 flex items-center gap-3">
        <button
          onClick={detailFood ? () => setDetailFood(null) : onClose}
          className="text-text/60 hover:text-text transition-colors"
          aria-label="Back to home"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>
        <span className="text-base font-semibold text-text flex-1">Log Food</span>
        {mode === 'select' && (
          <button
            onClick={onClose}
            className="text-sm text-text/60 hover:text-text transition-colors"
          >
            Cancel
          </button>
        )}
      </div>

      {/* Search input */}
      <div className="px-4 py-4 bg-surface border-b border-secondary">
        <input
          ref={searchInputRef}
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search foods…"
          className="w-full bg-transparent text-sm text-text placeholder:text-text/40 focus:outline-none"
          autoFocus
        />
        {mode === 'log' && (
          <label className="flex items-center gap-2 mt-3 cursor-pointer text-sm text-text/70" data-testid="ate-out-toggle">
            <input type="checkbox" checked={ateOut} onChange={event => setAteOut(event.target.checked)} className="accent-primary" />
            Ate out: nothing comes out of the inventory
          </label>
        )}
        {mode === 'log' && memberId && people.length > 1 && (
          <div className="flex items-center gap-2 flex-wrap mt-3 text-sm text-text/70" role="group" aria-label="Logging for" data-testid="logging-for">
            <span>Logging for</span>
            {people.map(person => {
              const open = person.id === memberId
              const picked = open || alsoFor.includes(person.id)
              return (
                <button
                  key={person.id}
                  type="button"
                  aria-pressed={picked}
                  disabled={open}
                  onClick={() => setAlsoFor(current => (current.includes(person.id) ? current.filter(id => id !== person.id) : [...current, person.id]))}
                  className={`px-2.5 py-1 rounded-full border text-xs ${picked ? 'bg-primary text-white border-primary' : 'border-secondary text-text/70'}`}
                >
                  {person.name}
                </button>
              )
            })}
            {loggingFor.length > 1 && <span className="text-xs text-text/50">the same amount each</span>}
          </div>
        )}
      </div>

      {/* Tab bar */}
      <div className="flex border-b border-secondary bg-surface px-4">
        <button
          onClick={() => setActiveTab('search')}
          className={`py-2.5 text-sm font-medium mr-4 border-b-2 -mb-px transition-colors ${
            activeTab === 'search'
              ? 'text-primary border-primary'
              : 'text-text/50 border-transparent hover:text-text'
          }`}
        >
          Search
        </button>
        <button
          onClick={() => setActiveTab('myfoods')}
          className={`py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
            activeTab === 'myfoods'
              ? 'text-primary border-primary'
              : 'text-text/50 border-transparent hover:text-text'
          }`}
        >
          My Foods
        </button>
      </div>

      {/* Scrollable results */}
      <div className="flex-1 overflow-y-auto px-4 py-2 flex flex-col gap-2">
        {activeTab === 'search' && recentSection}
        {activeTab === 'search' && query.length >= 2 && found.menu.length > 0 && (
          <div className="flex flex-col gap-2" data-testid="menu-foods">
            <p className="text-xs text-text/50 font-sans pt-2">On the menu</p>
            {[...found.yours, ...found.menu].map(customRow)}
          </div>
        )}
        {activeTab === 'search' && query.length >= 2 && inventorySection}
        {activeTab === 'search' && (
          <SearchTab
            query={debouncedQuery}
            mode={mode}
            expandedId={expandedId}
            onExpandToggle={handleRowToggle}
            onSelect={food => { onSelect?.(food); onClose() }}
            onViewDetails={setDetailFood}
            onLog={handleLog}
            loggingId={loggingId}
            logErrorId={logErrorId}
          />
        )}

        {activeTab === 'myfoods' && (
          <div className="flex flex-col gap-2">
            <div className="flex justify-end pt-1">
              <button
                onClick={() => setShowAddForm(true)}
                className="text-sm bg-primary/10 text-primary hover:bg-primary/20 rounded-[--radius-btn] px-3 py-1.5 font-medium transition-colors"
              >
                + Add Custom Food
              </button>
            </div>

            {inventorySection}

            {customLoading ? (
              <LoadingSkeleton />
            ) : foundCount === 0 ? inventoryFoods.length > 0 ? null : (
              <div className="text-center py-8">
                <p className="text-sm font-medium text-text/70">No custom foods yet</p>
                <p className="text-xs text-text/50 mt-1">Add your own foods with custom nutrition data.</p>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {found.yours.map(customRow)}
                {found.menu.length > 0 && <p className="text-xs text-text/50 font-sans pt-2">On the menu</p>}
                {found.menu.map(customRow)}
                {found.ingredients.length > 0 && (query.trim() || showIngredients) && <p className="text-xs text-text/50 font-sans pt-2">Ingredients from your recipes</p>}
                {(query.trim() || showIngredients) && found.ingredients.map(customRow)}
                {found.ingredients.length > 0 && !query.trim() && !showIngredients && (
                  <button type="button" onClick={() => setShowIngredients(true)} className="text-sm text-primary min-h-[44px]">
                    Show {found.ingredients.length} ingredients from your recipes
                  </button>
                )}
                {!query.trim() && chains.length > 0 && (
                  <p className="text-xs text-text/50 text-center pb-2">Type {chains.join(' or ')} to see the menu.</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Food detail panel */}
      {detailFood && (
        <FoodDetailPanel
          food={detailFood}
          onClose={() => setDetailFood(null)}
          onAdd={mode === 'select' ? (food) => { onSelect?.(food); onClose() } : undefined}
        />
      )}

      {/* Add custom food modal */}
      {showAddForm && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowAddForm(false)} />
          <div className="relative bg-surface rounded-t-2xl sm:rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto p-5">
            <ModalCloseButton onClose={() => setShowAddForm(false)} />
            <h2 className="font-bold text-lg text-primary mb-4">Add Custom Food</h2>
            <CustomFoodForm
              onSave={() => setShowAddForm(false)}
              onCancel={() => setShowAddForm(false)}
              onSaveAndLog={mode === 'log' ? created => {
                // One serving of it, as the food gives its serving
                setShowAddForm(false)
                const saved = customFoodToNormalized(created)
                handleLog(saved, 1, unitsForFood(saved.portions, !!saved.liquid)[0])
              } : undefined}
            />
          </div>
        </div>
      )}

      {/* Edit custom food modal */}
      {editingFood && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setEditingFood(null)} />
          <div className="relative bg-surface rounded-t-2xl sm:rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto p-5">
            <ModalCloseButton onClose={() => setEditingFood(null)} />
            <h2 className="font-bold text-lg text-primary mb-4">Edit Food</h2>
            <CustomFoodForm
              food={editingFood}
              onSave={() => setEditingFood(null)}
              onCancel={() => setEditingFood(null)}
            />
          </div>
        </div>
      )}

    </div>
  )
}
