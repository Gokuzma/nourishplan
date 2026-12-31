import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useHousehold } from '../hooks/useHousehold'
import { useGroceryList } from '../hooks/useGroceryList'
import { useGroceryItems } from '../hooks/useGroceryItems'
import { useGenerateGroceryList } from '../hooks/useGenerateGroceryList'
import { useToggleGroceryItem } from '../hooks/useToggleGroceryItem'
import { useAddManualGroceryItem } from '../hooks/useAddManualGroceryItem'
import { useUpdateGroceryItem, useDeleteGroceryItem } from '../hooks/useUpdateGroceryItem'
import { useBulkAddInventoryItems, useInventoryItems, useUpdateInventoryItem } from '../hooks/useInventory'
import { useCreateSpendLog } from '../hooks/useSpendLog'
import { useMealPlan, usePlanWeekStart } from '../hooks/useMealPlan'
import { useSwapGroceryItem } from '../hooks/useSwapGroceryItem'
import { useMoveToNextWeek, useMoveToThisWeek } from '../hooks/useMoveToNextWeek'
import { formatCost, formatFoodPriceDetail } from '../utils/cost'
import { STORE_CATEGORIES, isNonFoodCategory, estimateOwnItemCost, priceSource, NON_FOOD_CATEGORY, PHARMACY_CATEGORY } from '../utils/groceryGeneration'
import { useWeeklySpend } from '../hooks/useWeeklySpend'
import { BoughtName } from '../components/grocery/BoughtName'
import { useAlwaysOnHand, refillJars } from '../hooks/useAlwaysOnHand'
import { isBasicFor } from '../../supabase/functions/_shared/foodNames'
import { ReceiptReader } from '../components/grocery/ReceiptReader'
import { isGeneralName, nameFromLine, productsFor, saysAllOf, type KnownProduct } from '../utils/boughtName'
import { matchReceipt, type ReceiptLine } from '../utils/receiptMatch'
import { useCustomFoods } from '../hooks/useCustomFoods'
import { homeFoods } from '../lib/savedFoods'
import { useFoodPrices, useReferencePrices, useSaveHouseholdItemPrice, useSavePurchasedFoodPrice } from '../hooks/useFoodPrices'
import { SIZE_UNITS, isCountUnit, isOwnEntryNote, missingForSavedFood, productTitle, savedFoodPrice, sizeOfOne, type SizeUnit } from '../utils/savedFood'

/** Marks a list item whose cost is a sale price (kept in its note). */
const SALE_NOTE = 'sale price'
/** Marks a one-off list item that should not be remembered as a saved food (kept in its note). */
const ONE_OFF_NOTE = 'one-off'
import { defaultStorageForCategory } from '../utils/inventory'
import { isOffTheList, MOVED_NOTE, REMOVED_NOTE } from '../utils/missingIngredients'
import { CarryOverItems } from '../components/grocery/CarryOverItems'
import { ListCharges } from '../components/grocery/ListCharges'
import { chargesTotal, useListCharges } from '../hooks/useListCharges'
import { ScreenshotImport } from '../components/grocery/ScreenshotImport'
import { ProductPicker } from '../components/grocery/ProductPicker'
import { isPlaceholder } from '../utils/groceryPlaceholder'
import { ManualAddItemInput } from '../components/grocery/ManualAddItemInput'
import type { SavedPack } from '../utils/savedFoods'
import { Nameplate, StoryHead, SectionHead, Folio, Rule, Chip } from '../components/editorial'
import { Icon } from '../components/Icon'
import { ShoppingMode } from '../components/grocery/ShoppingMode'
import type { GroceryItem, InventoryItem, InventoryUnit } from '../types/database'
import { localToday } from '../utils/localDate'
import { SuggestInput } from '../components/SuggestInput'
import { useAuth } from '../hooks/useAuth'
import { GroceryLabelModal } from '../components/grocery/GroceryLabelModal'
import { usePastLabels } from '../hooks/usePastLabels'
import { labelOf } from '../utils/labelFields'
import { AddInventoryItemModal } from '../components/inventory/AddInventoryItemModal'

interface UndoToast {
  itemId: string
  message: string
}

/**
 * What goes on the list when a saved price is picked: one pack of it, at the
 * pack's price. A per-kilo price has no pack, so only the name is added.
 */
function packOf(price: { store: string | null; pack_size?: string | null; pack_price?: number | null; pack_count?: number | null }): SavedPack | undefined {
  if (price.pack_price == null || !price.pack_size || price.pack_size === 'per kg') return undefined
  const cost = Number(price.pack_price)
  if (price.pack_count != null) return { quantity: Number(price.pack_count), unit: 'units', cost, store: price.store }
  if (price.pack_size === 'each') return { quantity: 1, unit: 'units', cost, store: price.store }
  const simple = price.pack_size.match(/^(\d+(?:\.\d+)?) ?(g|kg|ml|L)$/)
  return simple
    ? { quantity: Number(simple[1]), unit: simple[2], cost, store: price.store }
    : { quantity: null, unit: null, cost, store: price.store }
}

/**
 * The store an item on the list comes from: the one named on an item you added
 * yourself, else the store of the saved price it is costed from.
 */
// The label columns of a stock row, from a label carried in with a bought item
function labelColumns(label: NonNullable<ReturnType<typeof labelOf>> & { nutrition_source: 'estimate' | 'barcode' | null }) {
  return {
    serving_description: label.serving_description,
    serving_unit: label.serving_unit,
    serving_grams: label.serving_grams,
    servings_per_unit: label.servings_per_unit,
    serving_calories: label.serving_calories,
    serving_protein_g: label.serving_protein_g,
    serving_carbs_g: label.serving_carbs_g,
    serving_fat_g: label.serving_fat_g,
    serving_fiber_g: label.serving_fiber_g,
    serving_sugar_g: label.serving_sugar_g,
    serving_sodium_mg: label.serving_sodium_mg,
    serving_micronutrients: label.serving_micronutrients,
    nutrition_source: label.nutrition_source,
  }
}

/** A bought item as corrected before it is recorded: how much, what was paid, and whether that is its price now. */
interface BoughtEdit {
  /** The product bought, as it goes into the inventory: the list's own name until it is said */
  name: string
  /** Its brand, when the receipt shows one */
  brand?: string | null
  quantity: string
  unit: string
  price: string
  savePrice: boolean
}
/** A receipt line not on the list, to be added; or one left out. */
const RECEIPT_ADD = 'add'
const RECEIPT_SKIP = 'skip'
const BOUGHT_UNITS = ['g', 'kg', 'ml', 'L', 'units']

function storeOfItem(item: GroceryItem, foodPrices: { food_id: string; food_name: string; store: string | null }[]): string {
  if (item.is_manual) {
    const named = (item.notes ?? '').split(' · ').slice(1).find(part => part !== SALE_NOTE && part !== ONE_OFF_NOTE)
    if (named) return named
  }
  const nameLower = item.food_name.toLowerCase()
  const price = (item.food_id !== null ? foodPrices.find(p => p.food_id === item.food_id) : undefined)
    ?? foodPrices.find(p => p.food_name.toLowerCase() === nameLower)
  return price?.store || 'No store yet'
}

function daysAfter(date: string, days: number): string {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function shortDate(date: string): string {
  return new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

export function GroceryPage() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const weeklyBudget = membership?.households?.weekly_budget ?? null
  const thisWeekStart = usePlanWeekStart()
  // Next week's list can be looked at, added to and built ahead of time. It is
  // the week of the next plan when there is one, or seven days on, which is
  // where "Next week" on an item puts it.
  // From the last day of this week, shopping is for next week: its list opens first
  const [viewChoice, setViewChoice] = useState<boolean | null>(null)
  const viewNext = viewChoice ?? localToday() >= daysAfter(thisWeekStart, 6)
  const sevenDaysOn = daysAfter(thisWeekStart, 7)
  // Which week's budget the shop counts towards: next week's on its last day or
  // when shopping from next week's list, unless chosen (a Saturday shop for next week)
  const [shopForNextChoice, setShopForNextChoice] = useState<boolean | null>(null)
  const shopForNext = shopForNextChoice ?? (viewNext || localToday() >= daysAfter(thisWeekStart, 6))
  const { data: nextPlanStart } = useQuery({
    queryKey: ['meal-plan', householdId, 'after', thisWeekStart],
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await supabase
        .from('meal_plans')
        .select('week_start')
        .eq('household_id', householdId!)
        .gt('week_start', thisWeekStart)
        .lte('week_start', sevenDaysOn)
        .order('week_start', { ascending: false })
        .limit(1)
      if (error) throw error
      return data?.[0]?.week_start ?? null
    },
    enabled: !!householdId,
  })
  const nextWeekStart = nextPlanStart ?? sevenDaysOn
  const weekStart = viewNext ? nextWeekStart : thisWeekStart

  const { data: list, isPending: listLoading } = useGroceryList(weekStart)
  const { data: items = [] } = useGroceryItems(list?.id)
  const { data: mealPlan, isPending: planLoading } = useMealPlan(weekStart)

  const generateMutation = useGenerateGroceryList()
  const toggleItem = useToggleGroceryItem()
  const { session } = useAuth()
  const addManualItem = useAddManualGroceryItem()
  const updateItem = useUpdateGroceryItem()
  const deleteItem = useDeleteGroceryItem()

  const queryClient = useQueryClient()
  const [showRegenerateConfirm, setShowRegenerateConfirm] = useState(false)
  const [showClearConfirm, setShowClearConfirm] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [clearError, setClearError] = useState(false)
  const [removingTicked, setRemovingTicked] = useState(false)
  const [removeTickedError, setRemoveTickedError] = useState(false)
  const [pantryStatus, setPantryStatus] = useState<'idle' | 'adding' | 'done'>('idle')
  const bulkAddInventoryItems = useBulkAddInventoryItems()
  const saveHouseholdItemPrice = useSaveHouseholdItemPrice()
  const [groupBy, setGroupBy] = useState<'aisle' | 'store' | 'recipe'>('aisle')
  // The item being changed to something else for its recipes, and what is typed
  const [swappingId, setSwappingId] = useState<string | null>(null)
  const [swapText, setSwapText] = useState('')
  const swapItem = useSwapGroceryItem()
  const moveToNextWeek = useMoveToNextWeek()
  const moveToThisWeek = useMoveToThisWeek()
  // A list item just marked as in the house: offered for the stock too, and the one being added
  const [haveOffer, setHaveOffer] = useState<string | null>(null)
  const [stockingName, setStockingName] = useState<string | null>(null)
  const savePurchasedFoodPrice = useSavePurchasedFoodPrice()
  const createSpendLog = useCreateSpendLog()
  const updateInventoryItem = useUpdateInventoryItem()
  const { data: pantryItems = [] } = useInventoryItems()
  const { data: householdSupplies = [] } = useInventoryItems('household')
  // What is in the house, offered while typing a replacement
  const stockNames = useMemo(
    () => [...new Set(pantryItems.filter(stockItem => stockItem.removed_at === null && Number(stockItem.quantity_remaining) > 0).map(stockItem => stockItem.food_name))].sort(),
    [pantryItems],
  )
  const { data: foodPrices = [] } = useFoodPrices()
  // The house's own foods, offered when using something else
  const { data: savedFoods } = useCustomFoods()
  const customFoods = useMemo(() => homeFoods(savedFoods ?? []), [savedFoods])
  const ownFoodNames = useMemo(() => customFoods.map(food => food.name), [customFoods])
  // Products bought before, by the name their store price is saved under
  const boughtProductNames = useMemo(() => [...new Set(foodPrices.filter(price => price.store).map(price => price.food_name))], [foodPrices])
  // Foods the household already knows, offered while typing a new list item
  const knownStores = useMemo(
    () => [...new Set(foodPrices.map(price => price.store).filter(Boolean))].sort(),
    [foodPrices],
  )
  // Each saved price is its own entry (store, product and price), so the same
  // food bought at two stores shows twice. Inventory items are not offered: they
  // have no price or store, so they are not saved foods.
  // Products that have a saved price under their own store title
  const titledNotes = useMemo(
    () => new Set(foodPrices
      .filter(price => productTitle(price.source_note)?.toLowerCase() === price.food_name.toLowerCase())
      .map(price => `${price.store}|${price.source_note}`)),
    [foodPrices],
  )
  const savedFoodNames = useMemo(
    () => [
      ...foodPrices.map(price => ({
        name: price.food_name,
        // A product saved under its store title is offered by that title, whichever of its names was typed
        title: titledNotes.has(`${price.store}|${price.source_note}`) ? productTitle(price.source_note) ?? undefined : undefined,
        group: price.source_note && !isOwnEntryNote(price.source_note) ? `${price.store}|${price.source_note}` : undefined,
        pack: packOf(price),
        store: price.store ?? undefined,
        detail: [
          price.store,
          price.brand,
          // The product the price was read from, without the bracketed working
          price.source_note && !isOwnEntryNote(price.source_note) ? price.source_note.split(' (')[0].split(' $')[0] : null,
          formatFoodPriceDetail(price),
        ].filter(Boolean).join(' · '),
      })),
    ],
    [foodPrices, titledNotes],
  )
  const { data: referencePrices = [] } = useReferencePrices()
  // Products from store prices (past orders), offered when choosing a replacement
  // with the stores (and pack sizes) each was bought at
  const savedProducts = useMemo(() => {
    const byName = new Map<string, { name: string; stores: string[] }>()
    for (const price of foodPrices) {
      const key = price.food_name.trim().toLowerCase()
      const entry = byName.get(key) ?? { name: price.food_name.trim(), stores: [] }
      const where = [price.store, price.pack_size, price.pack_price != null ? formatCost(Number(price.pack_price)) : null].filter(Boolean).join(' ')
      if (where && !entry.stores.includes(where)) entry.stores.push(where)
      byName.set(key, entry)
    }
    return new Map([...byName.values()].map(entry => [entry.name, entry.stores.join(', ')]))
  }, [foodPrices])
  const [collapseHave, setCollapseHave] = useState(true)
  const [undoToast, setUndoToast] = useState<UndoToast | null>(null)
  const [undoTimerId, setUndoTimerId] = useState<ReturnType<typeof setTimeout> | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  // In the store: the compact list, nothing else
  const [shopping, setShopping] = useState(false)
  // The list item whose nutrition is open, and the labels foods had in stock before
  const [labelItemId, setLabelItemId] = useState<string | null>(null)
  // The placeholder being swapped for a saved product
  const [pickingItemId, setPickingItemId] = useState<string | null>(null)
  const { data: pastLabels } = usePastLabels()
  // Foods just recorded as bought that went into the stock with no label from
  // the package (none at all, or an estimate), and the stock row being labelled
  const [unlabelledBought, setUnlabelledBought] = useState<string[]>([])
  const [labelStockItem, setLabelStockItem] = useState<InventoryItem | null>(null)

  const needToBuy = items.filter((i: GroceryItem) => i.notes !== 'inventory-covered' && !isOffTheList(i.notes))
  // Jotted by name, to be swapped for the product bought
  const placeholders = needToBuy.filter((i: GroceryItem) => isPlaceholder(i)).map((i: GroceryItem) => ({ id: i.id, listId: i.list_id, name: i.food_name }))
  // Rows someone took off the list; the Plan page warns when a meal still needs one
  const offTheList = items.filter((i: GroceryItem) => isOffTheList(i.notes))
  const alreadyHave = items.filter((i: GroceryItem) => i.notes === 'inventory-covered')

  // The list is grouped by aisle, by the store each thing comes from (with a
  // subtotal per store, so each order's cost is visible), or by the recipe each
  // thing is for (one used by two recipes shows under both).
  const categoriesMap = new Map<string, GroceryItem[]>()
  for (const item of needToBuy) {
    const cats = groupBy === 'store'
      ? [storeOfItem(item, foodPrices)]
      : groupBy === 'recipe'
        ? (item.for_recipes && item.for_recipes.length > 0 ? item.for_recipes : [item.is_manual ? 'Added by hand' : item.is_staple_restock ? 'Restocking staples' : 'Other'])
        : [item.category]
    for (const cat of cats) {
      const existing = categoriesMap.get(cat) ?? []
      existing.push(item)
      categoriesMap.set(cat, existing)
    }
  }
  const categories = Array.from(categoriesMap.entries()).sort(([a], [b]) => a.localeCompare(b))

  // Delivery, service fees and tip for the shop, on top of the items
  const { data: charges = [] } = useListCharges(list?.id)
  const sumOf = (kind: 'fees' | 'tax' | 'discount') => charges.filter(charge => charge.kind === kind).reduce((sum, charge) => sum + charge.amount, 0)
  const listFees = sumOf('fees')
  // A loyalty credit or promo, taken off the total
  const listDiscount = sumOf('discount')
  // The stores show prices before tax
  const listTax = sumOf('tax')
  const estimatedTotal = Math.max(0, needToBuy.reduce((sum, item) => sum + (item.estimated_cost ?? 0), 0) + chargesTotal(charges))
  const checkedCount = needToBuy.filter(i => i.is_checked).length
  const pendingPantryCount = needToBuy.filter(i => i.is_checked && i.notes !== 'pantry-added').length
  const checkedTotal = needToBuy.filter(i => i.is_checked).reduce((s, i) => s + (i.estimated_cost ?? 0), 0)
  const haveTotal = alreadyHave.reduce((s, i) => s + (i.estimated_cost ?? 0), 0)
  // As the Plan page's "Remaining": the budget less what was spent this week and what is still to buy
  const { data: weekSpend } = useWeeklySpend(householdId, weekStart)
  const spentThisWeek = weekSpend?.totalSpend ?? 0
  const stillToBuy = Math.max(0, needToBuy.filter(i => i.notes !== 'pantry-added').reduce((s, i) => s + (i.estimated_cost ?? 0), 0) + (list?.fees_logged_at ? 0 : chargesTotal(charges)))
  const leftAfterList = weeklyBudget != null ? weeklyBudget - spentThisWeek - stillToBuy : null
  const isOverBudget = weeklyBudget != null && estimatedTotal > weeklyBudget
  const overAmount = weeklyBudget != null ? estimatedTotal - weeklyBudget : 0

  function handleToggle(itemId: string) {
    const item = items.find((i: GroceryItem) => i.id === itemId)
    if (!item) return
    if (undoTimerId) clearTimeout(undoTimerId)
    toggleItem.mutate({ item })
    if (!item.is_checked) {
      // A newly checked item re-arms "Add purchased" for the next batch
      if (pantryStatus === 'done') setPantryStatus('idle')
      setUndoToast({ itemId, message: 'Item checked' })
      const timer = setTimeout(() => setUndoToast(null), 4000)
      setUndoTimerId(timer)
    } else {
      setUndoToast(null)
    }
  }

  // Ticks every item still to buy, or unticks them all when they are all ticked
  const allChecked = needToBuy.length > 0 && checkedCount === needToBuy.length
  const [checkingAll, setCheckingAll] = useState(false)
  async function handleCheckAll() {
    if (!list || needToBuy.length === 0 || checkingAll) return
    const check = !allChecked
    const ids = needToBuy.filter(item => item.is_checked !== check).map(item => item.id)
    setCheckingAll(true)
    await supabase
      .from('grocery_items')
      .update({ is_checked: check, checked_by: check ? session?.user.id ?? null : null, checked_at: check ? new Date().toISOString() : null })
      .in('id', ids)
    setCheckingAll(false)
    if (check && pantryStatus === 'done') setPantryStatus('idle')
    queryClient.invalidateQueries({ queryKey: ['grocery-items', list.id] })
  }

  function handleUndo() {
    if (!undoToast) return
    const item = items.find((i: GroceryItem) => i.id === undoToast.itemId)
    if (item) toggleItem.mutate({ item })
    if (undoTimerId) clearTimeout(undoTimerId)
    setUndoToast(null)
    setUndoTimerId(null)
  }

  function handleGenerate() {
    generateMutation.mutate(weekStart)
  }

  // Before the ticked items are recorded as bought: a look at them, to say which go into the inventory.
  // All of them count as spent; only the ones left ticked there are added to the inventory
  const [reviewingBought, setReviewingBought] = useState(false)
  const [keepOut, setKeepOut] = useState<string[]>([])
  // Corrections to what was bought, from the receipt or typed in: how much and what was paid
  const [boughtEdits, setBoughtEdits] = useState<Record<string, BoughtEdit>>({})
  // The store the shop was at, for saving a corrected price
  const [boughtStore, setBoughtStore] = useState('')
  // A receipt read, each line with the list item it is taken for (or added, or left out)
  const [receiptRead, setReceiptRead] = useState<{ lines: ReceiptLine[]; choices: string[]; total: number | null } | null>(null)
  // A receipt's tax, from its printed total less its lines: spent with the trip
  const [receiptTax, setReceiptTax] = useState(0)
  const [applyingReceipt, setApplyingReceipt] = useState(false)
  const [receiptFailed, setReceiptFailed] = useState(false)
  const editOf = (item: GroceryItem, edits: Record<string, BoughtEdit> = boughtEdits): BoughtEdit => edits[item.id] ?? {
    name: item.food_name,
    quantity: item.quantity != null ? String(item.quantity) : '',
    unit: item.unit ?? '',
    price: item.estimated_cost != null ? String(item.estimated_cost) : '',
    savePrice: false,
  }
  const editBought = (item: GroceryItem, patch: Partial<BoughtEdit>) => setBoughtEdits(current => ({ ...current, [item.id]: { ...editOf(item, current), ...patch } }))
  // A ticked item as bought: how much and at what price, as corrected
  const asBought = (item: GroceryItem): GroceryItem => {
    const edit = boughtEdits[item.id]
    if (!edit) return item
    const quantity = Number(edit.quantity)
    const price = Number(edit.price)
    return {
      ...item,
      food_name: edit.name.trim() || item.food_name,
      quantity: edit.quantity.trim() !== '' && quantity > 0 ? quantity : item.quantity,
      unit: edit.unit || item.unit,
      estimated_cost: edit.price.trim() !== '' && price >= 0 ? price : item.estimated_cost,
    }
  }
  // Where a corrected price is saved: the store of the shop, or else the one the item is bought at
  const priceStoreOf = (item: GroceryItem) => {
    const usual = storeOfItem(item, foodPrices)
    return boughtStore.trim() || (usual === 'No store yet' ? '' : usual)
  }
  const boughtNow = needToBuy.filter(i => i.is_checked && i.notes !== 'pantry-added')
  const boughtTotal = boughtNow.map(asBought).reduce((sum, item) => sum + (item.estimated_cost ?? 0), 0)

  // The products the household has had, to say which one a general name on the list was
  const knownProducts = useMemo<KnownProduct[]>(() => [
    ...[...(pastLabels?.values() ?? [])].map(past => ({ name: past.name, brand: past.brand })),
    ...foodPrices.map(price => ({ name: price.food_name, brand: price.brand ?? null })),
  ], [pastLabels, foodPrices])
  const productNames = useMemo(() => knownProducts.map(product => product.name), [knownProducts])
  // A jar of the spice rack keeps its plain name in the stock, whatever its brand: that is how the rack knows it
  const { data: jars = [] } = useAlwaysOnHand()
  const jarOf = (name: string) => jars.find(jar => isBasicFor(jar.name, name))
  const hasGeneralName = (item: GroceryItem) => !jarOf(item.food_name) && item.category !== PHARMACY_CATEGORY && item.category !== NON_FOOD_CATEGORY && isGeneralName(item.food_name, item.brand, knownProducts)

  function handleReceiptRead(read: { lines: ReceiptLine[]; store: string; total: number | null }) {
    setReceiptFailed(false)
    const open = needToBuy.filter(i => i.notes !== 'pantry-added')
    const matched = matchReceipt(read.lines, open)
    setReceiptRead({ lines: read.lines, choices: matched.map(id => id ?? RECEIPT_ADD), total: read.total })
    // The receipt's store, as the household names it ("Costco Wholesale" is "Costco")
    const printed = read.store.trim().toLowerCase()
    const known = knownStores.filter(known => printed !== '' && (printed.includes(known.toLowerCase()) || known.toLowerCase().includes(printed)))
    if (!boughtStore.trim() && printed !== '') setBoughtStore(known.sort((a, b) => b.length - a.length)[0] ?? read.store.trim())
  }

  // The receipt's lines go onto the list: each one taken for an item ticks it
  // with the amount and price paid; one not on the list is added, ticked
  async function applyReceipt() {
    if (!receiptRead) return
    setApplyingReceipt(true)
    setReceiptFailed(false)
    try {
      const edits = { ...boughtEdits }
      const toTick: string[] = []
      let currentListId = list?.id
      for (const [index, line] of receiptRead.lines.entries()) {
        const choice = receiptRead.choices[index]
        if (choice === RECEIPT_SKIP) continue
        if (choice === RECEIPT_ADD) {
          const name = jarOf(line.plainName || line.name)?.name ?? nameFromLine(line, '', false)
          const added = await addManualItem.mutateAsync({
            listId: currentListId,
            weekStart,
            name,
            pack: line.price != null ? { quantity: line.quantity, unit: line.unit, cost: line.price, store: boughtStore.trim() || null } : undefined,
          })
          currentListId = added.list_id
          toTick.push(added.id)
          if (line.brand) {
            edits[added.id] = { name, brand: line.brand, quantity: line.quantity != null && line.unit ? String(line.quantity) : '', unit: line.unit ?? '', price: line.price != null ? String(line.price) : '', savePrice: false }
          }
          continue
        }
        const item = needToBuy.find(i => i.id === choice)
        if (!item) continue
        toTick.push(item.id)
        edits[item.id] = {
          ...editOf(item, edits),
          name: jarOf(item.food_name) ? item.food_name : nameFromLine(line, item.food_name, hasGeneralName(item)),
          brand: line.brand ?? null,
          ...(line.quantity != null && line.unit ? { quantity: String(line.quantity), unit: line.unit } : {}),
          ...(line.price != null ? { price: String(line.price) } : {}),
        }
      }
      if (toTick.length > 0) {
        const { error } = await supabase.from('grocery_items').update({ is_checked: true }).in('id', toTick)
        if (error) throw error
      }
      if (receiptRead.total != null) {
        const linesPaid = receiptRead.lines.reduce((sum, line, index) => sum + (receiptRead.choices[index] === RECEIPT_SKIP ? 0 : line.price ?? 0), 0)
        const allLines = receiptRead.lines.reduce((sum, line) => sum + (line.price ?? 0), 0)
        // Only when every line is taken: a skipped line's tax is not this trip's
        const tax = Math.round((receiptRead.total - allLines) * 100) / 100
        if (linesPaid === allLines && tax > 0) setReceiptTax(tax)
      }
      setBoughtEdits(edits)
      setReceiptRead(null)
      queryClient.invalidateQueries({ queryKey: ['grocery-items', currentListId] })
    } catch {
      setReceiptFailed(true)
    } finally {
      setApplyingReceipt(false)
    }
  }

  async function handleAddToPantry() {
    const purchased = needToBuy.filter(i => i.is_checked && i.notes !== 'pantry-added').map(asBought)
    if (purchased.length === 0) return
    setReviewingBought(false)
    setPantryStatus('adding')
    // Each one's name on the list. A product bought in place of another ("0%"
    // for "2%") takes neither the label nor the size filled in for that one
    const listNames = new Map(needToBuy.map(item => [item.id, item.food_name]))
    const isTheListed = (item: GroceryItem) => saysAllOf(item.food_name, listNames.get(item.id) ?? item.food_name)
    const sizedPriceOf = (item: GroceryItem) => {
      const sized = (name: string) => foodPrices.find(price => price.food_name.toLowerCase() === name.toLowerCase() && price.grams_per_unit != null)
      return sized(item.food_name) ?? (isTheListed(item) ? sized(listNames.get(item.id) ?? item.food_name) : undefined)
    }
    // What was paid and how much, as corrected, kept on the list...
    const corrected = purchased.filter(item => boughtEdits[item.id])
    await Promise.all(corrected.map(item => supabase.from('grocery_items').update({ quantity: item.quantity, unit: item.unit, estimated_cost: item.estimated_cost }).eq('id', item.id)))
    // ...and saved as the item's price where asked (a sale price is not, unless asked)
    for (const item of corrected) {
      const store = priceStoreOf(item)
      if (!boughtEdits[item.id].savePrice || !store || item.estimated_cost == null) continue
      const sizeFromPrice = sizedPriceOf(item)
      const gramsEach = item.unit_size != null ? Number(item.unit_size) : sizeFromPrice ? Number(sizeFromPrice.grams_per_unit) : null
      const eachUnit = (item.unit_size != null ? item.unit_size_unit : sizeFromPrice?.unit_size_unit) === 'ml' ? 'ml' as const : 'g' as const
      const price = savedFoodPrice({ name: item.food_name, category: item.category, quantity: item.quantity, unit: item.unit, cost: item.estimated_cost, store, gramsEach, eachUnit })
      if (price) await savePurchasedFoodPrice.mutateAsync({ name: item.food_name, store, packPrice: item.estimated_cost, sourceNote: `${item.food_name} (${price.packSize})`, brand: item.brand ?? undefined, ...price })
    }
    const validUnits: InventoryUnit[] = ['g', 'kg', 'ml', 'L', 'units']
    // Merge into an existing pantry row of the same food instead of stacking
    // a new row every shopping trip — keeps the inventory list readable.
    // Batched: parallel merges + one bulk insert, not a round trip per item.
    const today = localToday()
    const merges: { id: string; updates: Partial<InventoryItem> }[] = []
    const unlabelled: string[] = []
    const newRows: Parameters<typeof bulkAddInventoryItems.mutateAsync>[0] = []
    for (const item of purchased) {
      // Medicine is bought with the groceries but not kept count of
      if (item.category === PHARMACY_CATEGORY) continue
      // Toilet paper, dish soap and the like go to the household supplies, not the food
      const isSupply = item.category === NON_FOOD_CATEGORY
      // Bought and counted as spent, but not wanted in the inventory
      if (keepOut.includes(item.id)) continue
      const unit = validUnits.includes(item.unit as InventoryUnit) ? (item.unit as InventoryUnit) : 'units'
      const quantity = item.quantity ?? 1
      const sizeFromPrice = sizedPriceOf(item)
      // Route by store category — milk to the fridge, frozen peas to the
      // freezer. No use-by date is guessed: a date on an item is one the
      // household entered.
      const location = isSupply ? 'household' as const : defaultStorageForCategory(item.category).location
      const expiresAt = null
      const existing = (isSupply ? householdSupplies : pantryItems).find(p =>
        p.food_name.toLowerCase() === item.food_name.toLowerCase() &&
        p.unit === unit &&
        p.storage_location === location &&
        !p.is_leftover,
      )
      // The label goes in with the food: the one filled in on The List, or else
      // the one this food had the last time it was in stock
      const ownLabel = isSupply || !isTheListed(item) ? null : labelOf(item)
      const boughtBrand = boughtEdits[item.id]?.brand ?? null
      const past = ownLabel || isSupply ? null : pastLabels?.get(item.food_name.trim().toLowerCase()) ?? null
      const carried = ownLabel
        ? { ...ownLabel, nutrition_source: null, brand: item.brand ?? null, unit_size: item.unit_size != null ? Number(item.unit_size) : null, unit_size_unit: item.unit_size_unit ?? null }
        : past
          ? { ...past.label, nutrition_source: past.source, brand: past.brand, unit_size: past.unit_size, unit_size_unit: past.unit_size_unit }
          : null
      const labelledAfter = carried
        ? carried.nutrition_source == null || (!!existing && existing.serving_calories != null && existing.nutrition_source == null && !ownLabel)
        : !!existing && existing.serving_calories != null && existing.nutrition_source == null
      if (!labelledAfter && !isSupply) unlabelled.push(item.food_name)
      if (existing) {
        merges.push({
          id: existing.id,
          updates: {
            quantity_remaining: existing.quantity_remaining + quantity,
            purchased_at: today,
            // Fresh purchase extends the merged row's life
            expires_at: expiresAt ?? existing.expires_at,
            // A label typed on The List replaces the stock's; one carried from
            // before only fills a row that has none
            ...(carried && (ownLabel || existing.serving_calories == null)
              ? {
                  ...labelColumns(carried),
                  ...(carried.brand ? { brand: carried.brand } : {}),
                  ...(existing.unit === 'units' && existing.unit_size == null && carried.unit_size != null
                    ? { unit_size: carried.unit_size, unit_size_unit: carried.unit_size_unit ?? 'g' }
                    : {}),
                  ...(existing.unit !== 'units' ? { servings_per_unit: null } : {}),
                }
              : {}),
          },
        })
      } else {
        newRows.push({
          food_name: item.food_name,
          food_id: item.food_id ?? undefined,
          quantity_remaining: quantity,
          unit,
          storage_location: location,
          expires_at: expiresAt,
          purchase_price: item.estimated_cost ?? null,
          ...(boughtBrand ? { brand: boughtBrand } : {}),
          // Snacks are eaten as they are: the planner will not cook with them
          eat_as_is: item.category === 'Snacks',
          // A counted food keeps the size of one from its saved price (2 units of 945 ml)
          ...(unit === 'units' && sizeFromPrice ? { unit_size: Number(sizeFromPrice.grams_per_unit), unit_size_unit: sizeFromPrice.unit_size_unit === 'ml' ? 'ml' as const : 'g' as const } : {}),
          // ...or the size given with its label
          ...(unit === 'units' && carried?.unit_size != null ? { unit_size: carried.unit_size, unit_size_unit: carried.unit_size_unit ?? 'g' } : {}),
          ...(carried ? { ...labelColumns(carried), brand: carried.brand ?? boughtBrand ?? undefined } : {}),
          ...(carried && unit !== 'units' ? { servings_per_unit: null } : {}),
        })
      }
    }
    await Promise.all(merges.map(m => updateInventoryItem.mutateAsync(m)))
    if (householdId && merges.length > 0) {
      const merged = new Set(merges.map(m => m.id))
      await refillJars(householdId, pantryItems.filter(item => merged.has(item.id)).map(item => item.food_name))
    }
    if (newRows.length > 0) {
      await bulkAddInventoryItems.mutateAsync(newRows)
    }
    // Record the trip as real grocery spend so the purse tracks receipts,
    // not just what got cooked.
    // Fees and tip are spent with the first trip of the list, once
    const firstTrip = !!list && !list.fees_logged_at && (listFees > 0 || listDiscount > 0 || listTax > 0)
    // ...and so is a discount, taken off once
    const feesToLog = firstTrip ? listFees + listTax - listDiscount : 0
    const tripTotal = Math.max(0, purchased.reduce((s, i) => s + (i.estimated_cost ?? 0), 0) + feesToLog + receiptTax)
    setReceiptTax(0)
    if (tripTotal > 0) {
      await createSpendLog.mutateAsync({ amount: tripTotal, is_partial: false, source: 'grocery', for_week: shopForNext ? 'next' : 'this' })
      setShopForNextChoice(null)
    }
    if (list && firstTrip) {
      await supabase.from('grocery_lists').update({ fees_logged_at: new Date().toISOString() }).eq('id', list.id)
      queryClient.invalidateQueries({ queryKey: ['grocery', householdId] })
    }
    // Durably mark these rows so a second batch (or a page reload) can't
    // re-add them to inventory.
    await supabase
      .from('grocery_items')
      .update({ notes: 'pantry-added' })
      .in('id', purchased.map(i => i.id))
    queryClient.invalidateQueries({ queryKey: ['grocery-items', list?.id] })
    setKeepOut([])
    setBoughtEdits({})
    setUnlabelledBought(unlabelled)
    setPantryStatus('done')
  }

  // Empties the list: every item, and the fees, tax and discount lines of old
  // orders. The next order's fees are then recorded at its own checkout.
  // Ticked and already recorded as bought: these can go, leaving what is still to buy
  const recordedTicked = needToBuy.filter(i => i.is_checked && i.notes === 'pantry-added')
  async function handleRemoveTicked() {
    if (!list || recordedTicked.length === 0) return
    setRemovingTicked(true)
    setRemoveTickedError(false)
    const { error } = await supabase.from('grocery_items').delete().in('id', recordedTicked.map(i => i.id)).eq('list_id', list.id)
    setRemovingTicked(false)
    queryClient.invalidateQueries({ queryKey: ['grocery', householdId] })
    queryClient.invalidateQueries({ queryKey: ['grocery-items', list.id] })
    if (error) setRemoveTickedError(true)
  }

  async function handleClearList() {
    if (!list) return
    setClearing(true)
    setClearError(false)
    const itemsResult = await supabase.from('grocery_items').delete().eq('list_id', list.id)
    const chargesResult = await supabase.from('grocery_list_charges').delete().eq('list_id', list.id)
    const listResult = await supabase.from('grocery_lists').update({ fees_logged_at: null }).eq('id', list.id)
    setClearing(false)
    queryClient.invalidateQueries({ queryKey: ['grocery', householdId] })
    queryClient.invalidateQueries({ queryKey: ['grocery-items', list.id] })
    if (itemsResult.error || chargesResult.error || listResult.error) {
      setClearError(true)
      return
    }
    setShowClearConfirm(false)
  }

  function handleRegenerate() {
    setShowRegenerateConfirm(false)
    generateMutation.mutate(weekStart)
  }

  // One tap takes a row off the list. A row the plan generated is kept as
  // "removed" so the Plan page can warn if a meal still needs it and it is not
  // in the inventory; a row you added yourself is simply deleted.
  function handleRemove(item: GroceryItem) {
    if (item.is_manual) deleteItem.mutate({ id: item.id, list_id: item.list_id })
    else updateItem.mutate({ id: item.id, list_id: item.list_id, notes: REMOVED_NOTE })
    if (editingId === item.id) setEditingId(null)
  }

  function handleManualAdd(name: string, pack?: SavedPack) {
    addManualItem.mutate({ listId: list?.id, weekStart, name, pack })
  }

  useEffect(() => {
    return () => { if (undoTimerId) clearTimeout(undoTimerId) }
  }, [undoTimerId])

  const isLoading = listLoading || planLoading

  if (isLoading && !householdId) {
    return (
      <div className="paper px-4 md:px-8 pt-4 md:pt-6 pb-24 font-sans">
        <p className="serif-italic" style={{ fontSize: 16, color: 'var(--ink-soft)' }}>Loading…</p>
      </div>
    )
  }

  if (shopping && needToBuy.length > 0) {
    return <ShoppingMode sections={categories} onToggle={handleToggle} onDone={() => { setShopping(false); window.scrollTo(0, 0) }} />
  }

  return (
    <div className="paper px-4 md:px-8 pt-4 md:pt-6 pb-24 md:pb-8 font-sans">
      {/* Nameplate */}
      <div className="hidden md:block">
        <Nameplate
          left={list ? `For week of ${shortDate(weekStart)}` : listLoading ? 'Loading…' : 'No list yet'}
          title={<>The <span className="amp">List</span></>}
          right={items.length > 0 ? `${needToBuy.length} items · ${categories.length} aisles` : '—'}
        />
      </div>
      <StoryHead
        kicker="GROCERY"
        headline="The List"
        byline={list && estimatedTotal > 0 ? `${formatCost(estimatedTotal)} estimated\n${checkedCount} of ${needToBuy.length} checked` : null}
        size="sm"
      />

      {/* Which week's list */}
      <div className="flex gap-1 mt-3" role="group" aria-label="Which week's list" data-testid="grocery-week-switch">
        {[false, true].map(next => (
          <button
            key={next ? 'next' : 'this'}
            type="button"
            onClick={() => setViewChoice(next)}
            aria-pressed={viewNext === next}
            className={`btn btn-sm ${viewNext === next ? 'btn-primary' : ''}`}
          >
            {next ? 'Next week' : 'This week'} · {shortDate(next ? nextWeekStart : thisWeekStart)}
          </button>
        ))}
        {needToBuy.length > 0 && (
          <button type="button" onClick={() => { setShopping(true); window.scrollTo(0, 0) }} className="btn btn-sm ml-auto" data-testid="start-shopping">
            Shopping mode
          </button>
        )}
      </div>

      {/* Regenerate confirmation banner */}
      {showRegenerateConfirm && (
        <div
          className="mt-4"
          style={{ background: 'var(--paper-2)', border: '1.5px dashed var(--rule-c)', padding: 14 }}
        >
          <p className="serif" style={{ fontSize: 15, marginBottom: 10 }}>Regenerate List — checked items will be reset. Continue?</p>
          <div className="flex gap-2">
            <button type="button" onClick={handleRegenerate} disabled={generateMutation.isPending} className="btn btn-primary btn-sm">
              {generateMutation.isPending ? 'Regenerating…' : 'Confirm'}
            </button>
            <button type="button" onClick={() => setShowRegenerateConfirm(false)} className="btn btn-sm">Cancel</button>
          </div>
        </div>
      )}

      {/* Clear list confirmation banner */}
      {showClearConfirm && (
        <div className="mt-4" style={{ background: 'var(--paper-2)', border: '1.5px dashed var(--rule-c)', padding: 14 }}>
          <p className="serif" style={{ fontSize: 15, marginBottom: 10 }}>
            Clear the list? Every item goes, checked or not, with the fees, tax and discount lines. This cannot be undone. The inventory and money already recorded as spent are not touched.
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={handleClearList} disabled={clearing} className="btn btn-primary btn-sm">
              {clearing ? 'Clearing…' : 'Clear the list'}
            </button>
            <button type="button" onClick={() => setShowClearConfirm(false)} className="btn btn-sm">Keep it</button>
          </div>
          {clearError && <p role="alert" className="mt-2 text-xs text-red-600">The list could not be cleared. Try again.</p>}
        </div>
      )}

      {/* While the week's plan and list are read (slow right after an update) */}
      {isLoading && (
        <p className="serif-italic py-16 text-center" style={{ fontSize: 16, color: 'var(--ink-soft)' }} data-testid="grocery-loading">Loading the list…</p>
      )}

      {/* Empty states */}
      {!mealPlan && !planLoading && (
        <div className="py-16 text-center">
          <p className="serif-italic" style={{ fontSize: 20, color: 'var(--ink-soft)', marginBottom: 12 }}>{viewNext ? '— next week is not planned yet —' : '— no active meal plan —'}</p>
          <p className="serif" style={{ fontSize: 14, color: 'var(--ink-dim)', marginBottom: 16 }}>
            {viewNext
              ? 'Plan next week and its grocery list can be made here. Things you move to next week, or add below, wait on this list until then.'
              : 'Create a meal plan for this week to generate your grocery list.'}
          </p>
          <Link to="/plan" className="btn btn-primary btn-sm">Go to Plan</Link>
        </div>
      )}

      {mealPlan && !list && !listLoading && (
        <div className="py-16 text-center">
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generateMutation.isPending}
            className="btn btn-primary"
          >
            {generateMutation.isPending ? 'Generating…' : 'Generate Grocery List'}
          </button>
          {generateMutation.isError && (
            <p className="serif-italic mt-3" style={{ color: 'var(--tomato)', fontSize: 14 }}>
              Couldn&apos;t generate your list. Check your connection and try again.
            </p>
          )}
        </div>
      )}

      {/* Before any list exists: things you already know you will buy */}
      {!list && !listLoading && householdId && (
        <div className="max-w-md mx-auto" data-testid="pre-list-add">
          <p className="serif" style={{ fontSize: 14, color: 'var(--ink-dim)' }}>
            Already know something you will buy {viewNext ? 'next week' : 'this week'}? Add it here. Generate Plan can count it as food you will have.
          </p>
          {!viewNext && <CarryOverItems weekStart={weekStart} />}
          <ManualAddItemInput onAdd={handleManualAdd} suggestions={savedFoodNames} />
          <ScreenshotImport weekStart={weekStart} namesOnList={items.map((i: GroceryItem) => i.food_name.trim().toLowerCase())} knownStores={knownStores} placeholders={placeholders} />
        </div>
      )}

      {list && (
        <div className="grid gap-0 md:gap-8 mt-2" style={{ gridTemplateColumns: '1fr' }}>
          <div className="md:grid md:gap-8" style={{ gridTemplateColumns: '2.2fr 1fr' }}>
            {/* LEFT — aisles */}
            <div>
              {/* Aisle jump bar */}
              {categories.length > 0 && (
                <div
                  className="flex gap-2 items-center flex-wrap py-2"
                  style={{ borderBottom: '1px solid var(--rule-c)' }}
                >
                  <span className="eyebrow" style={{ marginRight: 8 }}>Jump to —</span>
                  {categories.map(([cat, items]) => (
                    <a key={cat} href={`#aisle-${cat}`} style={{ textDecoration: 'none' }}>
                      <Chip kind="butter">
                        {cat} <span className="tnum" style={{ marginLeft: 4, opacity: 0.7 }}>·{items.length}</span>
                      </Chip>
                    </a>
                  ))}
                </div>
              )}

              {/* Last week's unticked things, at the top where they are seen when the week starts */}
              {!viewNext && (
                <div className="mt-3">
                  <CarryOverItems weekStart={weekStart} listId={list?.id} />
                </div>
              )}

              {/* Bought, and in the stock with no label from the package: to put one on now */}
              {pantryStatus === 'done' && unlabelledBought.length > 0 && (
                <div className="mt-3" data-testid="unlabelled-bought" style={{ border: '1px solid var(--rule-c)', padding: '10px 12px' }}>
                  <div className="eyebrow">No label from the package yet</div>
                  <p style={{ fontSize: 13, color: 'var(--ink-dim)', margin: '4px 0 6px' }}>
                    These went into the stock with no nutrition, or only an estimate. They are under Needs checking on The Stock too.
                  </p>
                  <ul>
                    {unlabelledBought.map(name => {
                      const row = pantryItems
                        .filter(p => p.food_name.toLowerCase() === name.toLowerCase() && !p.is_leftover)
                        .sort((a, b) => (b.purchased_at ?? '').localeCompare(a.purchased_at ?? ''))[0]
                      const done = !!row && row.serving_calories != null && row.nutrition_source == null
                      return (
                        <li key={name} className="flex items-center gap-2" style={{ padding: '3px 0', fontSize: 13 }}>
                          <span className="flex-1 min-w-0">{name}</span>
                          {done
                            ? <span className="mono" style={{ fontSize: 10, color: 'var(--ink-soft)' }}>LABELLED ✓</span>
                            : row && <button type="button" className="btn btn-sm" onClick={() => setLabelStockItem(row)}>Add label</button>}
                        </li>
                      )
                    })}
                  </ul>
                  <button type="button" className="btn btn-sm mt-2" onClick={() => setUnlabelledBought([])}>Done for now</button>
                </div>
              )}

              {/* The ticked items, before they are recorded: all are spent, and each can be kept out of the inventory */}
              {reviewingBought && (
                <div className="mt-3" data-testid="bought-review" style={{ border: '1px solid var(--rule-c)', padding: '10px 12px' }}>
                  <div className="eyebrow">Recording {boughtNow.length} as bought</div>
                  {/* The receipt, to tick what was bought and put in what was paid */}
                  {receiptRead ? (
                    <div className="mt-2" data-testid="receipt-lines" style={{ border: '1px dashed var(--rule-c)', padding: '8px 10px' }}>
                      <p style={{ fontSize: 13 }}>The receipt's lines, and what each one is on the list. Change any that are wrong.</p>
                      <ul className="mt-1" style={{ maxHeight: 300, overflowY: 'auto' }}>
                        {receiptRead.lines.map((line, index) => (
                          <li key={index} className="flex items-center gap-2 flex-wrap" style={{ padding: '4px 0', fontSize: 13, borderTop: '1px dashed var(--rule-soft)' }}>
                            <span className="flex-1 min-w-0">
                              {line.name}
                              {line.plainName && <span style={{ color: 'var(--ink-dim)' }}> ({line.plainName})</span>}
                            </span>
                            <span className="tnum">{line.price != null ? formatCost(line.price) : '—'}</span>
                            <select
                              value={receiptRead.choices[index]}
                              onChange={e => setReceiptRead(current => current && { ...current, choices: current.choices.map((choice, i) => (i === index ? e.target.value : choice)) })}
                              aria-label={`What ${line.name} is on the list`}
                              style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '3px 4px', fontSize: 12, color: 'var(--ink)', maxWidth: '100%' }}
                            >
                              <option value={RECEIPT_ADD}>Not on the list: add it</option>
                              <option value={RECEIPT_SKIP}>Leave it out</option>
                              {needToBuy.filter(i => i.notes !== 'pantry-added').map(i => <option key={i.id} value={i.id}>{i.food_name}</option>)}
                            </select>
                          </li>
                        ))}
                      </ul>
                      {receiptRead.total != null && (
                        <p className="mt-1" style={{ fontSize: 12, color: 'var(--ink-dim)' }}>
                          Receipt total {formatCost(receiptRead.total)}, tax included. The lines come to {formatCost(receiptRead.lines.reduce((sum, line) => sum + (line.price ?? 0), 0))}.
                        </p>
                      )}
                      <div className="flex gap-2 flex-wrap mt-2">
                        <button type="button" className="btn btn-primary btn-sm" disabled={applyingReceipt} onClick={applyReceipt}>{applyingReceipt ? 'Putting them on…' : 'Tick these off'}</button>
                        <button type="button" className="btn btn-sm" onClick={() => setReceiptRead(null)}>Cancel</button>
                      </div>
                      {receiptFailed && <p role="alert" className="mt-1 text-xs text-red-600">Could not put those on the list. Try again.</p>}
                    </div>
                  ) : (
                    <div className="mt-2">
                      <ReceiptReader onRead={handleReceiptRead} />
                    </div>
                  )}
                  <label className="flex items-center gap-2 mt-2" style={{ fontSize: 13 }}>
                    <span style={{ whiteSpace: 'nowrap' }}>Bought at</span>
                    <SuggestInput value={boughtStore} onValueChange={setBoughtStore} options={knownStores} maxLength={60} placeholder="the store, for saving prices" aria-label="Store bought at" className="flex-1 min-w-0" style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '4px 6px', fontSize: 13, color: 'var(--ink)' }} />
                  </label>
                  <div className="flex items-center gap-2 mt-2" style={{ fontSize: 13 }} role="group" aria-label="Which week this shop is for">
                    <span style={{ whiteSpace: 'nowrap' }}>This shop is for</span>
                    <button type="button" className={`btn btn-sm${shopForNext ? '' : ' btn-primary'}`} aria-pressed={!shopForNext} onClick={() => setShopForNextChoice(false)} data-testid="shop-this-week">This week</button>
                    <button type="button" className={`btn btn-sm${shopForNext ? ' btn-primary' : ''}`} aria-pressed={shopForNext} onClick={() => setShopForNextChoice(true)} data-testid="shop-next-week">Next week</button>
                  </div>
                  {boughtNow.length > 0 && (
                  <p style={{ fontSize: 13, marginTop: 6 }}>
                    <strong>{formatCost(boughtTotal)}</strong> comes off {shopForNext ? 'next' : 'this'} week's budget for all of them. Correct the product, how much and the price paid if they differ. Untick anything that should not go into the inventory.
                  </p>
                  )}
                  <ul style={{ marginTop: 6, maxHeight: 360, overflowY: 'auto' }}>
                    {boughtNow.map(item => {
                      const nonFood = item.category === PHARMACY_CATEGORY
                      const edit = editOf(item)
                      const renamed = edit.name.trim() !== '' && edit.name.trim().toLowerCase() !== item.food_name.trim().toLowerCase()
                      const priceChanged = edit.price.trim() !== '' && Number(edit.price) !== (item.estimated_cost ?? -1)
                      const priceStore = priceStoreOf(item)
                      const editStyle = { background: 'transparent', border: '1px solid var(--rule-c)', padding: '3px 4px', fontSize: 12, color: 'var(--ink)' }
                      return (
                        <li key={item.id} style={{ padding: '5px 0', fontSize: 13, borderTop: '1px dashed var(--rule-soft)' }}>
                          <div className="flex items-start gap-2">
                            <input
                              type="checkbox"
                              style={{ marginTop: 6 }}
                              checked={!nonFood && !keepOut.includes(item.id)}
                              disabled={nonFood}
                              onChange={() => setKeepOut(current => (current.includes(item.id) ? current.filter(id => id !== item.id) : [...current, item.id]))}
                              aria-label={`Put ${item.food_name} into the inventory`}
                            />
                            {nonFood || item.category === NON_FOOD_CATEGORY || jarOf(item.food_name) ? (
                              <span className="flex-1 min-w-0">{item.food_name}{nonFood ? ' (medicine: never added)' : item.category === NON_FOOD_CATEGORY ? ' (to household supplies)' : ' (full again on the spice rack)'}</span>
                            ) : (
                              <BoughtName
                                listName={item.food_name}
                                value={edit.name}
                                onChange={name => editBought(item, { name, brand: null })}
                                general={hasGeneralName(item)}
                                before={hasGeneralName(item) ? productsFor(item.food_name, knownProducts) : []}
                                options={productNames}
                              />
                            )}
                          </div>
                          <div className="flex items-center gap-1 mt-1" style={{ paddingLeft: 22 }}>
                            <input type="number" inputMode="decimal" min={0} step="any" value={edit.quantity} onChange={e => editBought(item, { quantity: e.target.value })} aria-label={`How much ${item.food_name} was bought`} className="mono tnum" style={{ ...editStyle, width: 70 }} />
                            <select value={edit.unit} onChange={e => editBought(item, { unit: e.target.value })} aria-label={`Unit for ${item.food_name}`} style={editStyle}>
                              {!BOUGHT_UNITS.includes(edit.unit) && <option value={edit.unit}>{edit.unit || 'unit'}</option>}
                              {BOUGHT_UNITS.map(unit => <option key={unit} value={unit}>{unit}</option>)}
                            </select>
                            <span style={{ marginLeft: 6 }}>$</span>
                            <input type="number" inputMode="decimal" min={0} step="0.01" value={edit.price} onChange={e => editBought(item, { price: e.target.value })} aria-label={`Price paid for ${item.food_name}`} className="mono tnum" style={{ ...editStyle, width: 80 }} />
                          </div>
                          {(priceChanged || renamed) && !nonFood && item.category !== NON_FOOD_CATEGORY && (
                            <label className="flex items-center gap-2 mt-1" style={{ paddingLeft: 22, fontSize: 12, color: 'var(--ink-soft)' }}>
                              <input type="checkbox" checked={edit.savePrice} disabled={!priceStore} onChange={e => editBought(item, { savePrice: e.target.checked })} aria-label={`Save the new price of ${item.food_name}`} />
                              {priceStore ? `Save as its price at ${priceStore} (leave unticked for a sale)` : 'Say the store above to save this as its price'}
                            </label>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                  <div className="flex gap-2 flex-wrap mt-2">
                    <button type="button" className="btn btn-sm" onClick={() => setKeepOut(boughtNow.map(item => item.id))}>None into the inventory</button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={handleAddToPantry} disabled={boughtNow.length === 0}>Record as bought</button>
                    <button type="button" className="btn btn-sm" onClick={() => setReviewingBought(false)}>Not yet</button>
                  </div>
                </div>
              )}

              {/* Regenerate button (top right) */}
              {!showRegenerateConfirm && (
                <div className="flex justify-end items-center gap-2 flex-wrap mt-3">
                  {/* Everything at once, at the left of the row: the same box as beside each item, in the buttons' lettering */}
                  {needToBuy.length > 0 && (
                    <span className="flex items-center gap-2 no-print" style={{ marginRight: 'auto' }} data-testid="check-all">
                      <button
                        type="button"
                        className={`check ${allChecked ? 'on' : ''}`}
                        onClick={handleCheckAll}
                        disabled={checkingAll}
                        aria-pressed={allChecked}
                        aria-label={allChecked ? 'Uncheck all' : 'Check all'}
                      >
                        {allChecked && <Icon name="check" size={14} />}
                      </button>
                      <button
                        type="button"
                        onClick={handleCheckAll}
                        disabled={checkingAll}
                        className="mono"
                        style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', fontWeight: 500, color: 'var(--ink)' }}
                      >
                        {allChecked ? 'Uncheck all' : 'Check all'}
                      </button>
                    </span>
                  )}
                  {pendingPantryCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setReviewingBought(true)}
                      disabled={pantryStatus === 'adding' || reviewingBought}
                      className="btn btn-sm"
                    >
                      {pantryStatus === 'adding' ? 'Recording…' : `Record ${pendingPantryCount} as bought…`}
                    </button>
                  )}
                  {pendingPantryCount === 0 && needToBuy.length > 0 && !reviewingBought && (
                    <button type="button" onClick={() => setReviewingBought(true)} className="btn btn-sm">
                      Tick off from a receipt…
                    </button>
                  )}
                  {pantryStatus === 'done' && pendingPantryCount === 0 && (
                    <span className="mono self-center" style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>
                      Recorded as bought ✓
                    </span>
                  )}
                  <div className="flex gap-1" role="group" aria-label="Group the list by">
                    {(['aisle', 'store', 'recipe'] as const).map(way => (
                      <button
                        key={way}
                        type="button"
                        onClick={() => setGroupBy(way)}
                        aria-pressed={groupBy === way}
                        className={`btn btn-sm ${groupBy === way ? 'btn-primary' : ''}`}
                      >
                        {way === 'aisle' ? 'By aisle' : way === 'store' ? 'By store' : 'By recipe'}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowRegenerateConfirm(true)}
                    disabled={generateMutation.isPending}
                    className="btn btn-sm"
                  >
                    Regenerate list
                  </button>
                  {recordedTicked.length > 0 && (
                    <button
                      type="button"
                      onClick={handleRemoveTicked}
                      disabled={removingTicked || clearing || generateMutation.isPending}
                      className="btn btn-sm"
                      title="Takes off the ticked items already recorded as bought. Unticked items stay."
                    >
                      {removingTicked ? 'Removing…' : `Remove ${recordedTicked.length} ticked`}
                    </button>
                  )}
                  {removeTickedError && <span role="alert" className="self-center text-xs text-red-600">Could not remove them. Try again.</span>}
                  <button
                    type="button"
                    onClick={() => { setClearError(false); setShowClearConfirm(true) }}
                    disabled={clearing || generateMutation.isPending}
                    className="btn btn-sm"
                  >
                    Clear list
                  </button>
                </div>
              )}

              {/* Aisle sections */}
              {categories.length > 0 ? (
                categories.map(([category, categoryItems]) => {
                  const sorted = [...categoryItems].sort((a, b) => {
                    if (a.is_checked !== b.is_checked) return a.is_checked ? 1 : -1
                    return a.food_name.localeCompare(b.food_name)
                  })
                  // By store, the section's subtotal is the whole order: its fees and tax, less its discounts
                  const storeCharges = groupBy === 'store' ? chargesTotal(charges, category) : 0
                  const aisleSubtotal = categoryItems.reduce((s, i) => s + (i.estimated_cost ?? 0), 0) + storeCharges
                  return (
                    <div key={category} id={`aisle-${category}`} className="pt-2" data-testid="list-section">
                      <SectionHead
                        label={category}
                        aux={`${categoryItems.length} item${categoryItems.length === 1 ? '' : 's'} · ${formatCost(aisleSubtotal)}${storeCharges !== 0 ? ' with fees, tax and discounts' : ''}`}
                      />
                      <Rule />
                      {sorted.map(item => {
                        const isDone = item.is_checked
                        const isEditing = editingId === item.id
                        return (
                          <div key={`${category}|${item.id}`} style={{ borderBottom: '1px dashed var(--rule-softer)' }}>
                            <div
                              className="grid items-baseline"
                              style={{
                                gridTemplateColumns: '28px 1fr auto auto 24px',
                                gap: 14,
                                padding: '12px 0',
                                opacity: isDone ? 0.45 : 1,
                                textDecoration: isDone ? 'line-through' : 'none',
                              }}
                            >
                              <button
                                type="button"
                                className={`check ${isDone ? 'on' : ''}`}
                                onClick={() => handleToggle(item.id)}
                                aria-label={isDone ? `Uncheck ${item.food_name}` : `Check ${item.food_name}`}
                                aria-pressed={isDone}
                              >
                                {isDone && <Icon name="check" size={14} />}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(isEditing ? null : item.id)}
                                aria-expanded={isEditing}
                                aria-label={`Edit ${item.food_name}`}
                                style={{ minWidth: 0, textAlign: 'left', background: 'transparent', border: 0, padding: 0, cursor: 'pointer' }}
                              >
                                <div className="serif" style={{ fontSize: 16 }}>{item.food_name}</div>
                                {item.for_recipes && item.for_recipes.length > 0 && (
                                  <div data-testid="for-recipes" style={{ fontSize: 12, color: 'var(--ink-soft)', marginTop: 2 }}>for {item.for_recipes.join(', ')}</div>
                                )}
                                {item.notes && item.notes !== 'inventory-covered' && item.notes !== 'pantry-added' && (
                                  <div className="serif-italic" style={{ fontSize: 12, color: 'var(--ink-soft)', marginTop: 2 }}>— {item.notes}</div>
                                )}
                                {!item.is_manual && (
                                  <div className="mono" data-testid="price-source" style={{ fontSize: 10, color: 'var(--ink-soft)', marginTop: 2, letterSpacing: '0.02em' }}>
                                    {priceSource(item.food_id, item.food_name, foodPrices, referencePrices).text}
                                  </div>
                                )}
                              </button>
                              <span className="mono tnum" style={{ fontSize: 11, color: 'var(--ink-dim)', letterSpacing: '0.06em' }}>
                                {item.quantity}{item.unit ? ` ${item.unit}` : ''}
                              </span>
                              <span className="mono tnum" style={{ fontSize: 14, color: 'var(--tomato)', minWidth: 54, textAlign: 'right' }}>
                                {item.estimated_cost != null ? formatCost(item.estimated_cost) : '—'}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemove(item)}
                                aria-label={`Take ${item.food_name} off the list`}
                                title="Take off the list"
                                style={{ background: 'transparent', border: 0, padding: 2, color: 'var(--ink-soft)', cursor: 'pointer', lineHeight: 0 }}
                              >
                                <Icon name="x" size={14} />
                              </button>
                            </div>
                            {(isPlaceholder(item) || !isNonFoodCategory(item.category) || !isDone) && (
                              <div className="flex gap-3 flex-wrap" style={{ paddingLeft: 42, marginTop: -8, paddingBottom: 8 }}>
                                {!isDone && !viewNext && (
                                  <button
                                    type="button"
                                    onClick={() => moveToNextWeek.mutate({ item, toWeekStart: nextWeekStart })}
                                    data-testid="next-week"
                                    className="mono"
                                    style={{ background: 'transparent', border: 0, padding: 0, cursor: 'pointer', fontSize: 11, letterSpacing: '0.02em', color: 'var(--ink-soft)', textDecoration: 'underline' }}
                                  >
                                    Next week
                                  </button>
                                )}
                                {!isDone && viewNext && (
                                  <button
                                    type="button"
                                    onClick={() => moveToThisWeek.mutate({ item, toWeekStart: thisWeekStart })}
                                    data-testid="this-week"
                                    className="mono"
                                    style={{ background: 'transparent', border: 0, padding: 0, cursor: 'pointer', fontSize: 11, letterSpacing: '0.02em', color: 'var(--ink-soft)', textDecoration: 'underline' }}
                                  >
                                    This week
                                  </button>
                                )}
                                {!isDone && !item.is_manual && (
                                  <button
                                    type="button"
                                    onClick={() => { updateItem.mutate({ id: item.id, list_id: item.list_id, notes: 'inventory-covered', marked_have: true }); setHaveOffer(item.food_name) }}
                                    data-testid="we-have-it"
                                    className="mono"
                                    style={{ background: 'transparent', border: 0, padding: 0, cursor: 'pointer', fontSize: 11, letterSpacing: '0.02em', color: 'var(--ink-soft)', textDecoration: 'underline' }}
                                  >
                                    We have it
                                  </button>
                                )}
                                {mealPlan && !isDone && item.for_recipes && item.for_recipes.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => { setSwappingId(swappingId === item.id ? null : item.id); setSwapText(''); swapItem.reset() }}
                                    data-testid="use-something-else"
                                    className="mono"
                                    style={{ background: 'transparent', border: 0, padding: 0, cursor: 'pointer', fontSize: 11, letterSpacing: '0.02em', color: 'var(--ink-soft)', textDecoration: 'underline' }}
                                  >
                                    Use something else
                                  </button>
                                )}
                                {isPlaceholder(item) && (
                                  <button
                                    type="button"
                                    onClick={() => setPickingItemId(item.id)}
                                    data-testid="pick-product"
                                    className="mono"
                                    style={{ background: 'transparent', border: 0, padding: 0, cursor: 'pointer', fontSize: 11, letterSpacing: '0.02em', color: 'var(--tomato)', textDecoration: 'underline' }}
                                  >
                                    To pick: choose the product
                                  </button>
                                )}
                                {!isNonFoodCategory(item.category) && <button
                                  type="button"
                                  onClick={() => setLabelItemId(item.id)}
                                  data-testid="grocery-nutrition"
                                  className="mono"
                                  style={{ background: 'transparent', border: 0, padding: 0, cursor: 'pointer', fontSize: 11, letterSpacing: '0.02em', color: item.serving_calories != null ? 'var(--ink-dim)' : 'var(--ink-soft)', textDecoration: 'underline' }}
                                >
                                  {item.serving_calories != null
                                    ? `Label: ${Math.round(Number(item.serving_calories))} kcal per ${item.serving_description ?? (item.serving_grams != null ? `${Number(item.serving_grams)} ${item.serving_unit ?? 'g'}` : 'serving')}${item.brand ? ` · ${item.brand}` : ''}`
                                    : pastLabels?.has(item.food_name.trim().toLowerCase()) ? '+ Nutrition (from stock)' : '+ Nutrition'}
                                </button>}
                              </div>
                            )}
                            {swappingId === item.id && mealPlan && (
                              <SwapForm
                                item={item}
                                text={swapText}
                                onText={setSwapText}
                                stockNames={stockNames}
                                listNames={[...new Set(needToBuy.filter(other => other.id !== item.id).map(other => other.food_name))]}
                                saved={savedProducts}
                                ownFoods={ownFoodNames}
                                busy={swapItem.isPending}
                                failed={swapItem.isError}
                                onSave={withName => swapItem.mutate({ item, planId: mealPlan.id, withName, prices: { saved: foodPrices, reference: referencePrices } }, { onSuccess: () => setSwappingId(null) })}
                                onCancel={() => setSwappingId(null)}
                              />
                            )}
                            {isEditing && (
                              <GroceryItemEdit
                                item={item}
                                knownStores={knownStores}
                                brandFor={name => foodPrices.find(price => price.food_name.toLowerCase() === name.trim().toLowerCase() && price.brand)?.brand ?? ''}
                                plainNameFor={name => {
                                  // A price saved under another name for the same product (its note begins with this item's name, then its pack)
                                  const lower = name.trim().toLowerCase()
                                  const alias = foodPrices.find(price => (price.source_note ?? '').toLowerCase().startsWith(`${lower} `) && price.food_name.toLowerCase() !== lower)
                                  return alias?.food_name ?? ''
                                }}
                                sizeOfOneFor={name => {
                                  const known = foodPrices.find(price => price.food_name.toLowerCase() === name.trim().toLowerCase() && price.grams_per_unit != null)
                                  return known ? { amount: Number(known.grams_per_unit), unit: known.unit_size_unit === 'ml' ? 'ml' : 'g' } : null
                                }}
                                onSave={(patch, store, typedCost, extra) => {
                                  updateItem.mutate({
                                    id: item.id, list_id: item.list_id, ...patch,
                                    ...(item.is_manual ? { notes: ['Added by you', store, extra.isSale ? SALE_NOTE : '', extra.dontSave ? ONE_OFF_NOTE : ''].filter(Boolean).join(' · ') } : {}),
                                  })
                                  // Once nothing is missing, the price is remembered for next time
                                  const complete = {
                                    name: patch.food_name ?? item.food_name,
                                    category: patch.category ?? item.category,
                                    quantity: patch.quantity ?? null,
                                    unit: patch.unit ?? null,
                                    cost: typedCost,
                                    store,
                                    gramsEach: extra.gramsEach,
                                    eachUnit: extra.eachUnit,
                                  }
                                  // A sale price is for this shop only: the saved regular price stays
                                  if (item.is_manual && !extra.isSale && !extra.dontSave && missingForSavedFood(complete).length === 0 && typedCost != null) {
                                    if (isNonFoodCategory(complete.category)) {
                                      const count = complete.unit === 'units' && complete.quantity && complete.quantity > 0 ? complete.quantity : 1
                                      saveHouseholdItemPrice.mutate({ name: complete.name, store, costEach: typedCost / count })
                                    } else {
                                      const price = savedFoodPrice(complete)
                                      if (price) {
                                        // Saved under the item's own name, and under its plain name so recipes find the price
                                        const plainName = extra.plainName.trim()
                                        if (plainName && plainName.toLowerCase() !== complete.name.toLowerCase()) {
                                          const sourceNote = `${complete.name} (${price.packSize})`
                                          savePurchasedFoodPrice.mutate({ name: complete.name, store, packPrice: typedCost, sourceNote, brand: extra.brand, ...price })
                                          savePurchasedFoodPrice.mutate({ name: plainName, store, packPrice: typedCost, sourceNote, brand: extra.brand, ...price })
                                        } else {
                                          savePurchasedFoodPrice.mutate({ name: complete.name, store, packPrice: typedCost, brand: extra.brand, ...price })
                                        }
                                      }
                                    }
                                  }
                                  setEditingId(null)
                                }}
                                onDelete={() => {
                                  deleteItem.mutate({ id: item.id, list_id: item.list_id })
                                  setEditingId(null)
                                }}
                                onCancel={() => setEditingId(null)}
                                estimateCost={(food_name, quantity, unit, store) => estimateOwnItemCost(
                                  food_name, quantity, unit,
                                  // A store named on the item overrides the usual in-person-first order
                                  store ? [...foodPrices.filter(price => price.store === store), ...foodPrices.filter(price => price.store !== store)] : foodPrices,
                                  referencePrices,
                                )}
                              />
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )
                })
              ) : (
                <div className="py-12 text-center">
                  <p className="serif-italic" style={{ fontSize: 18, color: 'var(--ink-soft)' }}>
                    — no ingredients to shop for —
                  </p>
                  <p className="serif" style={{ fontSize: 14, color: 'var(--ink-dim)', marginTop: 8 }}>
                    Nothing to buy right now. If {viewNext ? "next week's" : "this week's"} plan has meals, tap Regenerate list to work out what they need.
                  </p>
                </div>
              )}

              {/* Manual add */}
              <div className="mt-4">
          <ManualAddItemInput onAdd={handleManualAdd} suggestions={savedFoodNames} />
          <ScreenshotImport listId={list?.id} weekStart={weekStart} namesOnList={items.map((i: GroceryItem) => i.food_name.trim().toLowerCase())} knownStores={knownStores} placeholders={placeholders} />
                {list && <ListCharges listId={list.id} charges={charges} knownStores={knownStores} />}
              </div>

              {/* Taken off the list — kept so a mistake can be undone */}
              {offTheList.length > 0 && (
                <div className="mt-4" data-testid="off-the-list">
                  <p className="mono" style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>
                    Taken off the list — {offTheList.length}
                  </p>
                  {offTheList.map(item => (
                    <div key={item.id} className="flex items-baseline justify-between gap-3" style={{ padding: '6px 0', borderBottom: '1px dashed var(--rule-softer)' }}>
                      <span className="serif" style={{ fontSize: 14, color: 'var(--ink-dim)', textDecoration: 'line-through' }}>{item.food_name}</span>
                      {item.notes === MOVED_NOTE ? (
                        <span className="mono" style={{ fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>On next week&apos;s list</span>
                      ) : <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => updateItem.mutate({ id: item.id, list_id: item.list_id, notes: null })}
                        aria-label={`Put ${item.food_name} back on the list`}
                      >
                        Put back
                      </button>}
                    </div>
                  ))}
                </div>
              )}

              {/* Already have — collapsible */}
              {alreadyHave.length > 0 && (
                <div className="mt-6">
                  <button
                    type="button"
                    onClick={() => setCollapseHave(v => !v)}
                    className="w-full flex items-center justify-between"
                    style={{
                      cursor: 'pointer',
                      padding: '14px 16px',
                      border: '1.5px dashed var(--rule-c)',
                      background: 'rgba(217, 232, 90, 0.06)',
                    }}
                    aria-expanded={!collapseHave}
                  >
                    <span className="mono" style={{ fontSize: 11, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--chartreuse)' }}>
                      ◇ Already have — {alreadyHave.length} items saved {formatCost(haveTotal)}
                    </span>
                    <Icon name={collapseHave ? 'arrow-down' : 'minus'} size={14} />
                  </button>
                  {!collapseHave && (
                    <div className="pt-2">
                      {alreadyHave.map(item => (
                        <div
                          key={item.id}
                          className="grid"
                          style={{
                            gridTemplateColumns: '1fr auto auto',
                            gap: 12,
                            padding: '10px 0',
                            borderBottom: '1px dashed var(--rule-softer)',
                          }}
                        >
                          <span className="serif" style={{ fontSize: 14, color: 'var(--ink-dim)' }}>
                            {item.food_name}
                            <span className="mono" style={{ fontSize: 10, color: 'var(--ink-soft)', letterSpacing: '0.1em', textTransform: 'uppercase', marginLeft: 8 }}>
                              in {item.category.toLowerCase()}
                            </span>
                          </span>
                          <span className="mono" style={{ fontSize: 10, color: 'var(--chartreuse)', letterSpacing: '0.14em', textTransform: 'uppercase' }}>
                            saved {formatCost(item.estimated_cost ?? 0)}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateItem.mutate({ id: item.id, list_id: item.list_id, notes: null, marked_have: false })}
                            data-testid="need-it"
                            className="mono"
                            style={{ background: 'transparent', border: 0, padding: 0, cursor: 'pointer', fontSize: 10, letterSpacing: '0.02em', color: 'var(--ink-soft)', textDecoration: 'underline' }}
                          >
                            Need it
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* RIGHT — Receipt sidebar (desktop only) */}
            <div
              className="hidden md:block"
              style={{
                background: 'var(--paper-2)',
                border: '1px solid var(--rule-c)',
                padding: 22,
                alignSelf: 'start',
                position: 'sticky',
                top: 16,
              }}
            >
              <div style={{ textAlign: 'center', paddingBottom: 14, borderBottom: '1px dashed var(--rule-soft)' }}>
                <div className="mono" style={{ fontSize: 9, letterSpacing: '0.26em', color: 'var(--butter)' }}>— RECEIPT —</div>
                <div className="serif" style={{ fontSize: 26, marginTop: 6, letterSpacing: '-0.02em', lineHeight: 1.05 }}>
                  The total,<br />so far.
                </div>
              </div>

              <div style={{ padding: '16px 0', borderBottom: '1px dashed var(--rule-soft)' }}>
                <ReceiptRow label="Items" value={String(needToBuy.length)} />
                <ReceiptRow label="Checked off" value={String(checkedCount)} />
                {listFees > 0 && <ReceiptRow label="Fees and tip" value={formatCost(listFees)} />}
                {listTax > 0 && <ReceiptRow label="Tax" value={formatCost(listTax)} />}
                {listDiscount > 0 && <ReceiptRow label="Discount" value={`−${formatCost(listDiscount)}`} accent="chart" />}
                {alreadyHave.length > 0 && (
                  <ReceiptRow label="Saved by 'have'" value={`−${formatCost(haveTotal)}`} accent="chart" />
                )}
              </div>

              <div style={{ padding: '20px 0 10px', textAlign: 'right' }}>
                <div className="mono" style={{ fontSize: 9, letterSpacing: '0.22em', color: 'var(--ink-soft)' }}>ESTIMATED TOTAL</div>
                <div
                  className="serif tnum"
                  style={{ fontSize: 48, lineHeight: 1, color: 'var(--tomato)', letterSpacing: '-0.03em', marginTop: 4 }}
                >
                  {formatCost(estimatedTotal)}
                </div>
                {weeklyBudget != null && (
                  <div className="mono tnum" style={{ fontSize: 10, color: 'var(--ink-dim)', letterSpacing: '0.14em', textTransform: 'uppercase', marginTop: 6 }}>
                    of {formatCost(weeklyBudget)} weekly cap
                  </div>
                )}
                {leftAfterList != null && (
                  <div className="tnum" data-testid="left-after-list" style={{ fontSize: 12, color: 'var(--ink-soft)', marginTop: 6 }}>
                    {formatCost(spentThisWeek)} already spent this week · {formatCost(stillToBuy)} still to buy ·{' '}
                    {leftAfterList < 0 ? `${formatCost(-leftAfterList)} over` : `${formatCost(leftAfterList)} left`}, as on the Plan page
                  </div>
                )}
              </div>

              {isOverBudget && weeklyBudget != null && (
                <div className="mono" style={{ fontSize: 10, color: 'var(--tomato)', letterSpacing: '0.14em', textTransform: 'uppercase', padding: '8px 0', textAlign: 'center' }}>
                  ⚠ OVER BY {formatCost(overAmount)}
                </div>
              )}

              <div style={{ padding: '16px 0 4px', borderTop: '1px dashed var(--rule-soft)' }}>
                <div className="mono" style={{ fontSize: 10, color: 'var(--ink-soft)', letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 8 }}>
                  In-store progress
                </div>
                <div style={{ height: 10, background: 'rgba(255, 245, 225, 0.08)', border: '1px solid var(--rule-soft)' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${needToBuy.length > 0 ? (checkedCount / needToBuy.length) * 100 : 0}%`,
                      background: 'var(--tomato)',
                    }}
                  />
                </div>
                <div className="mono tnum" style={{ fontSize: 10, color: 'var(--ink-dim)', marginTop: 6, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                  {checkedCount} of {needToBuy.length} · {formatCost(checkedTotal)} in cart
                </div>
              </div>
            </div>
          </div>

          {/* MOBILE — sticky-ish total bar (renders after the list, before tabbar) */}
          <div
            className="md:hidden mt-6"
            style={{
              padding: '16px 4px',
              borderTop: '2px solid var(--rule-c)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <div className="mono" style={{ fontSize: 9, letterSpacing: '0.22em', color: 'var(--ink-soft)' }}>TOTAL</div>
              <div className="serif tnum" style={{ fontSize: 28, color: 'var(--tomato)', lineHeight: 1 }}>
                {formatCost(estimatedTotal)}
              </div>
            </div>
            <div className="mono tnum" style={{ fontSize: 11, letterSpacing: '0.08em', color: 'var(--ink-dim)', textTransform: 'uppercase' }}>
              {checkedCount} / {needToBuy.length}
            </div>
          </div>
        </div>
      )}

      {/* Folio — desktop only */}
      <div className="hidden md:block">
        <Folio
          num="06"
          title="The List"
          tagline="Shop aisle by aisle, with a plan."
          pageOf="PAGE 6 OF 10"
        />
      </div>

      {/* Undo toast */}
      {undoToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[72px] left-1/2 -translate-x-1/2 z-40 flex items-center gap-3"
          style={{
            background: 'var(--paper-2)',
            border: '1.5px solid var(--rule-c)',
            boxShadow: '4px 4px 0 var(--tomato)',
            padding: '10px 16px',
          }}
        >
          <span className="serif" style={{ fontSize: 13 }}>Item checked</span>
          <button type="button" onClick={handleUndo} className="mono" style={{ background: 'none', border: 0, color: 'var(--tomato)', fontSize: 11, letterSpacing: '0.14em', textTransform: 'uppercase', cursor: 'pointer', fontWeight: 600 }}>
            Undo
          </button>
        </div>
      )}

      {haveOffer && (
        <div
          role="status"
          data-testid="have-offer"
          className="fixed bottom-[124px] left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 flex-wrap"
          style={{ background: 'var(--paper-2)', border: '1.5px solid var(--rule-c)', boxShadow: '4px 4px 0 var(--chartreuse)', padding: '10px 16px', maxWidth: 'calc(100vw - 24px)' }}
        >
          <span className="serif" style={{ fontSize: 13 }}>{haveOffer} moved to Already have. Add it to the stock too?</span>
          <button type="button" className="btn btn-sm" onClick={() => { setStockingName(haveOffer); setHaveOffer(null) }}>Add to stock</button>
          <button type="button" className="btn btn-sm" onClick={() => setHaveOffer(null)}>No</button>
        </div>
      )}
      <AddInventoryItemModal isOpen={!!stockingName} startName={stockingName ?? undefined} onClose={() => setStockingName(null)} />

      <AddInventoryItemModal isOpen={!!labelStockItem} editItem={labelStockItem} onClose={() => setLabelStockItem(null)} />

      {(() => {
        const picking = pickingItemId ? items.find((i: GroceryItem) => i.id === pickingItemId) : null
        if (!picking) return null
        return (
          <ProductPicker
            name={picking.food_name}
            products={savedFoodNames}
            saving={updateItem.isPending}
            onClose={() => setPickingItemId(null)}
            photo={
              <ScreenshotImport
                listId={picking.list_id}
                weekStart={weekStart}
                namesOnList={[]}
                knownStores={knownStores}
                placeholders={[{ id: picking.id, listId: picking.list_id, name: picking.food_name }]}
                forPlaceholder
                onDone={() => setPickingItemId(null)}
              />
            }
            onPick={product => {
              // The placeholder becomes the product: its name, pack, price and store, as if picked when it was added.
              // A product saved without a pack keeps its name and store; the item opens for the amount and price
              const pack = product.pack
              const store = pack?.store ?? product.store ?? null
              updateItem.mutate(
                {
                  id: picking.id,
                  list_id: picking.list_id,
                  food_name: product.name,
                  ...(pack ? { quantity: pack.quantity, unit: pack.unit, estimated_cost: pack.cost } : {}),
                  notes: store ? `Added by you · ${store}` : 'Added by you',
                },
                {
                  onSuccess: () => {
                    setPickingItemId(null)
                    if (!pack) setEditingId(picking.id)
                  },
                },
              )
            }}
          />
        )
      })()}

      {(() => {
        const labelItem = labelItemId ? items.find((i: GroceryItem) => i.id === labelItemId) : null
        if (!labelItem) return null
        return (
          <GroceryLabelModal
            key={labelItem.id}
            item={labelItem}
            pastLabel={pastLabels?.get(labelItem.food_name.trim().toLowerCase()) ?? null}
            labels={pastLabels}
            ownFoods={customFoods}
            products={boughtProductNames}
            onSave={label => {
              updateItem.mutate({ id: labelItem.id, list_id: labelItem.list_id, label })
              setLabelItemId(null)
            }}
            onClose={() => setLabelItemId(null)}
          />
        )
      })()}
    </div>
  )
}

function ReceiptRow({ label, value, accent }: { label: string; value: string; accent?: 'chart' }) {
  return (
    <div className="flex justify-between" style={{ padding: '4px 0' }}>
      <span className="mono" style={{ fontSize: 11, letterSpacing: '0.1em' }}>{label}</span>
      <span className="mono tnum" style={{ color: accent === 'chart' ? 'var(--chartreuse)' : 'var(--ink)' }}>{value}</span>
    </div>
  )
}

interface GroceryItemEditProps {
  item: GroceryItem
  /** `typedCost` is the cost the person typed, null when it was left blank to be estimated. */
  onSave: (
    patch: { food_name?: string; quantity?: number | null; unit?: string | null; category?: string; estimated_cost?: number | null },
    store: string,
    typedCost: number | null,
    extra: { gramsEach: number | null; eachUnit: 'g' | 'ml'; isSale: boolean; dontSave: boolean; plainName: string; brand: string },
  ) => void
  /** Stores the household already has prices from, offered while typing. */
  knownStores: string[]
  /** What one of this food weighs, when a saved price already says. */
  sizeOfOneFor: (name: string) => { amount: number; unit: SizeUnit } | null
  /** The plain name this item's price is also saved under, for recipes; '' when none. */
  plainNameFor: (name: string) => string
  /** The brand saved with this item's price; '' when none. */
  brandFor: (name: string) => string
  onDelete: () => void
  onCancel: () => void
  /** Estimates a cost from the amount when the cost is left blank; null when it cannot. */
  estimateCost: (food_name: string, quantity: number | null, unit: string | null, store: string) => number | null
}

function GroceryItemEdit({ item, onSave, onDelete, onCancel, estimateCost, knownStores, sizeOfOneFor, plainNameFor, brandFor }: GroceryItemEditProps) {
  // The store is kept on an item you added yourself as "Added by you · Store"
  const noteParts = item.is_manual ? (item.notes ?? '').split(' · ').slice(1) : []
  const [store, setStore] = useState<string>(noteParts.find(part => part !== SALE_NOTE && part !== ONE_OFF_NOTE) ?? '')
  // A one-off buy: on the list and in the budget, never remembered as a saved food
  const [dontSave, setDontSave] = useState(noteParts.includes(ONE_OFF_NOTE))
  // A sale price counts on this list but leaves the saved regular price alone
  const [isSale, setIsSale] = useState(noteParts.includes(SALE_NOTE))
  // The size of one piece of a counted food, in the unit it is sold in (945 ml, 50 g)
  const [eachAmount, setEachAmount] = useState<string>(() => {
    const known = sizeOfOneFor(item.food_name)
    return known != null ? String(known.amount) : ''
  })
  const [eachSizeUnit, setEachSizeUnit] = useState<SizeUnit>(() => sizeOfOneFor(item.food_name)?.unit ?? 'g')
  const each = sizeOfOne(eachAmount.trim() === '' ? null : Number(eachAmount), eachSizeUnit)
  const [name, setName] = useState(item.food_name)
  // What recipes call this food ("lemon juice" for "ReaLemon Lemon Juice")
  const [plainName, setPlainName] = useState(() => plainNameFor(item.food_name))
  const [brand, setBrand] = useState(() => brandFor(item.food_name))
  const [quantity, setQuantity] = useState<string>(item.quantity != null ? String(item.quantity) : '')
  const [unit, setUnit] = useState<string>(item.unit ?? '')
  const [category, setCategory] = useState<string>(item.category)
  const [cost, setCost] = useState<string>(item.estimated_cost != null ? String(item.estimated_cost) : '')
  // Only how many changed (2 lemons, not 1): the cost goes up with the count, and
  // the saved price of one stays as it is, so nothing about the product is rewritten
  const startCost = item.estimated_cost != null ? String(item.estimated_cost) : ''
  const newAmount = quantity.trim() === '' ? null : Number(quantity)
  const amountOnly = item.quantity != null && item.quantity > 0 && newAmount != null && newAmount > 0 &&
    newAmount !== item.quantity && cost === startCost && name.trim() === item.food_name && unit === (item.unit ?? '')

  // What this item still needs before its price can be remembered
  const stillMissing = missingForSavedFood({
    name: name.trim() || item.food_name,
    category,
    quantity: quantity.trim() === '' ? null : Number(quantity),
    unit: unit.trim() === '' ? null : unit.trim(),
    cost: cost.trim() === '' ? null : Number(cost),
    store,
    gramsEach: each.gramsEach,
    eachUnit: each.eachUnit,
  })

  function handleSave() {
    const food_name = name.trim() || item.food_name
    const amount = quantity.trim() === '' ? null : Number(quantity)
    const amountUnit = unit.trim() === '' ? null : unit.trim()
    if (amountOnly) {
      const scaledCost = item.estimated_cost != null ? Math.round(item.estimated_cost * amount! / item.quantity! * 100) / 100 : null
      onSave({ food_name, quantity: amount, unit: amountUnit, category, estimated_cost: scaledCost }, store.trim(), null, { gramsEach: each.gramsEach, eachUnit: each.eachUnit, isSale, dontSave, plainName, brand })
      return
    }
    onSave({
      food_name,
      quantity: amount,
      unit: amountUnit,
      category,
      estimated_cost: cost.trim() === '' ? estimateCost(food_name, amount, amountUnit, store.trim()) : Number(cost),
    }, store.trim(), cost.trim() === '' ? null : Number(cost), { gramsEach: each.gramsEach, eachUnit: each.eachUnit, isSale, dontSave, plainName, brand })
  }

  return (
    <div style={{ background: 'var(--paper-2)', padding: 12, marginBottom: 4, border: '1px dashed var(--rule-c)' }}>
      <div className="grid gap-2" style={{ gridTemplateColumns: '1fr' }}>
        <label className="block">
          <span className="eyebrow">Item</span>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            className="w-full mt-1"
            style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '6px 8px', fontSize: 14, color: 'var(--ink)' }}
          />
        </label>
        {item.is_manual && !isNonFoodCategory(category) && (
          <label className="block">
            <span className="eyebrow">Brand (optional)</span>
            <input
              type="text"
              value={brand}
              onChange={e => setBrand(e.target.value)}
              maxLength={60}
              placeholder="e.g. No Name, Kirkland Signature"
              className="w-full mt-1"
              style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '6px 8px', fontSize: 14, color: 'var(--ink)' }}
            />
          </label>
        )}
        {item.is_manual && !isNonFoodCategory(category) && (
          <label className="block">
            <span className="eyebrow">In recipes as (optional)</span>
            <input
              type="text"
              value={plainName}
              onChange={e => setPlainName(e.target.value)}
              maxLength={60}
              placeholder="the plain food name, e.g. lemon juice"
              className="w-full mt-1"
              style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '6px 8px', fontSize: 14, color: 'var(--ink)' }}
            />
          </label>
        )}
        <div className="grid gap-2" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <label className="block">
            <span className="eyebrow">Quantity</span>
            <input
              type="number"
              inputMode="decimal"
              value={quantity}
              onChange={e => setQuantity(e.target.value)}
              className="w-full mt-1 mono tnum"
              style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '6px 8px', fontSize: 14, color: 'var(--ink)' }}
            />
          </label>
          <label className="block">
            <span className="eyebrow">Unit</span>
            <input
              type="text"
              value={unit}
              onChange={e => setUnit(e.target.value)}
              placeholder="g · ml · ea"
              className="w-full mt-1 mono"
              style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '6px 8px', fontSize: 14, color: 'var(--ink)' }}
            />
          </label>
        </div>
        <div className="grid gap-2" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <label className="block">
            <span className="eyebrow">Category</span>
            <select
              value={category}
              onChange={e => setCategory(e.target.value)}
              className="w-full mt-1"
              style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '6px 8px', fontSize: 14, color: 'var(--ink)' }}
            >
              {STORE_CATEGORIES.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="eyebrow">Estimated cost</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              value={cost}
              onChange={e => setCost(e.target.value)}
              className="w-full mt-1 mono tnum"
              style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '6px 8px', fontSize: 14, color: 'var(--ink)' }}
            />
          </label>
        </div>
        {item.is_manual && (
          <label className="block">
            <span className="eyebrow">Store</span>
            <SuggestInput
              value={store}
              onValueChange={setStore}
              options={knownStores}
              placeholder="e.g. Costco"
              maxLength={40}
              className="w-full mt-1"
              style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '6px 8px', fontSize: 14, color: 'var(--ink)' }}
            />
          </label>
        )}
        {item.is_manual && !isNonFoodCategory(category) && isCountUnit(unit) && (
          <div className="block">
            <span className="eyebrow">Size of one</span>
            <div className="flex gap-2 mt-1">
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={eachAmount}
                onChange={e => setEachAmount(e.target.value)}
                placeholder="e.g. 50 for a large egg"
                aria-label="Size of one"
                className="flex-1 min-w-0 mono tnum"
                style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '6px 8px', fontSize: 14, color: 'var(--ink)' }}
              />
              <select
                value={eachSizeUnit}
                onChange={e => setEachSizeUnit(e.target.value as SizeUnit)}
                aria-label="Unit for the size of one"
                style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '6px 8px', fontSize: 14, color: 'var(--ink)' }}
              >
                {SIZE_UNITS.map(sizeUnit => <option key={sizeUnit} value={sizeUnit}>{sizeUnit}</option>)}
              </select>
            </div>
          </div>
        )}
        {item.is_manual && (
          <label className="flex items-center gap-2 cursor-pointer" style={{ fontSize: 13 }}>
            <input type="checkbox" checked={isSale} onChange={e => setIsSale(e.target.checked)} />
            This is a sale price
          </label>
        )}
        {item.is_manual && (
          <label className="flex items-center gap-2 cursor-pointer" style={{ fontSize: 13 }}>
            <input type="checkbox" checked={dontSave} onChange={e => setDontSave(e.target.checked)} />
            Don&apos;t save this to my foods
          </label>
        )}
        {item.is_manual && (
          <p style={{ fontSize: 12, fontWeight: 600, color: dontSave || isSale || stillMissing.length === 0 ? 'var(--ink)' : 'var(--tomato)' }} data-testid="saved-food-status" role="status">
            {amountOnly
              ? 'Only the amount changes: the cost follows it, and your saved price is left as it is.'
              : dontSave
              ? 'One-off: it counts on this list and is not saved to your foods.'
              : isSale
              ? 'Sale price: it counts on this list, and your saved regular price is left as it is.'
              : stillMissing.length === 0
                ? '✓ Complete. Saving will remember this with its price and store.'
                : `Not saved to your foods yet. Still needed: ${stillMissing.join(', ')}.`}
          </p>
        )}
        <p className="serif-italic" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
          The cost counts towards the week&apos;s budget. Leave it blank and give an amount in g, kg, ml or L to have it estimated.
        </p>
      </div>
      <div className="flex gap-2 mt-3">
        <button type="button" onClick={handleSave} className="btn btn-primary btn-sm">Save</button>
        <button type="button" onClick={onCancel} className="btn btn-sm">Cancel</button>
        <button type="button" onClick={onDelete} className="btn btn-sm" style={{ marginLeft: 'auto', color: 'var(--sky)', borderColor: 'var(--sky)' }}>Remove</button>
      </div>
    </div>
  )
}

interface SwapFormProps {
  item: GroceryItem
  text: string
  onText: (text: string) => void
  stockNames: string[]
  /** What else is on the list to buy, such as a product added by hand. */
  listNames: string[]
  /** Products with a saved store price (from past orders), with where each was bought. */
  saved: Map<string, string>
  /** The house's own foods (My Foods). */
  ownFoods: string[]
  busy: boolean
  failed: boolean
  onSave: (withName: string | null) => void
  onCancel: () => void
}

// Something else used for a list item in the recipes it is for this week, or
// the item left out of them
function SwapForm({ item, text, onText, stockNames, listNames, saved, ownFoods, busy, failed, onSave, onCancel }: SwapFormProps) {
  const typed = text.trim().toLowerCase()
  const onList = typed !== '' && listNames.some(name => name.toLowerCase() === typed)
  const inHouse = !onList && typed !== '' && stockNames.some(name => name.toLowerCase() === typed)
  // Each typed word is found in the name, spaces and dashes aside ("multigrain" finds "Multi-grain")
  const bare = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '')
  const words = typed.split(/\s+/).map(bare).filter(Boolean)
  const found = (names: string[]) => names.filter(name => words.every(word => bare(name).includes(word)))
  // What is on the list first, then the house, then what was bought before; each name once
  const shown = new Set<string>()
  const listed = (names: string[], where: (name: string) => string) => found(names).map(name => ({ name, where: where(name) }))
  const matches = typed === '' || inHouse || onList ? [] : [
    ...listed(listNames, () => 'on the list'),
    ...listed(stockNames, () => 'in stock'),
    ...listed([...saved.keys()], name => saved.get(name) || 'bought before'),
    ...listed(ownFoods, () => 'your food'),
  ]
    .filter(match => !shown.has(match.name.toLowerCase()) && !!shown.add(match.name.toLowerCase()))
    .slice(0, 10)
  const recipes = item.for_recipes ?? []
  return (
    <div data-testid="swap-form" style={{ paddingLeft: 42, paddingBottom: 12 }}>
      <p style={{ fontSize: 12, color: 'var(--ink-soft)', marginBottom: 6 }}>
        Instead of {item.food_name} in {recipes.join(' and ')} this week:
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={text}
          onChange={event => onText(event.target.value)}
          maxLength={200}
          placeholder="Use instead…"
          aria-label={`Use instead of ${item.food_name}`}
          className="flex-1 min-w-[160px] bg-transparent border border-accent/30 rounded-[--radius-btn] px-2 py-1 text-sm"
        />
        <button type="button" className="btn btn-sm btn-primary" disabled={busy || typed === ''} onClick={() => onSave(text)}>Use this</button>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onSave(null)}>Leave it out</button>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
      {typed !== '' && (
        <p style={{ fontSize: 12, marginTop: 6, color: inHouse ? 'var(--color-primary)' : 'var(--ink-soft)' }}>
          {onList ? '✓ Already on the list: these recipes use it too' : inHouse ? 'In the stock. It goes on the list to buy; tap "We have it" if there is enough.' : matches.length > 0 ? 'On the list, in the house, bought before or your own foods:' : 'Not on the list or in the stock: it goes on the list to buy'}
        </p>
      )}
      {matches.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-1">
          {matches.map(match => (
            <button key={match.name} type="button" onClick={() => onText(match.name)} className="text-xs border border-accent/40 rounded-full px-2 py-1 text-left">
              {match.name}
              <span style={{ color: 'var(--ink-soft)' }}> · {match.where}</span>
            </button>
          ))}
        </div>
      )}
      {failed && <p role="alert" style={{ fontSize: 12, color: 'var(--tomato)', marginTop: 6 }}>That could not be changed. Try again.</p>}
    </div>
  )
}
