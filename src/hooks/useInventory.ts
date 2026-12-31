import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'
import { refillJars } from './useAlwaysOnHand'
import { queryKeys } from '../lib/queryKeys'
import type { InventoryItem, StorageLocation, InventoryUnit, RemovalReason } from '../types/database'
import { normaliseToCostPer100g, purchasePriceEntry } from '../utils/cost'
import type { ConsolidationPlan } from '../utils/inventory'
import { useSaveFoodPrice } from './useFoodPrices'
import { localToday } from '../utils/localDate'
import type { Database } from '../types/database.gen'

export function useInventoryItems(location?: StorageLocation) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  return useQuery({
    queryKey: location
      ? queryKeys.inventory.byLocation(householdId, location)
      : queryKeys.inventory.list(householdId),
    queryFn: async (): Promise<InventoryItem[]> => {
      let query = supabase
        .from('inventory_items')
        .select('*')
        .eq('household_id', householdId!)
        .is('removed_at', null)
        .order('expires_at', { ascending: true, nullsFirst: false })
      // Household supplies only when asked for: everything else reads stock as food
      query = location ? query.eq('storage_location', location) : query.neq('storage_location', 'household')
      const { data, error } = await query
      if (error) throw error
      return (data ?? []) as unknown as InventoryItem[]
    },
    enabled: !!householdId,
    // A food added without its label is looked up on the server within a
    // minute or so (migration 137): check back until it is filled in
    refetchInterval: query =>
      query.state.data?.some(i => i.label_lookup === 'pending' || i.label_lookup === 'working') ? 20_000 : false,
  })
}

interface AddInventoryItemParams {
  food_name: string
  /** Eaten as it is (a snack): the planner does not cook with it. */
  eat_as_is?: boolean
  brand?: string
  food_id?: string
  quantity_remaining: number
  unit: InventoryUnit
  storage_location: StorageLocation
  is_opened?: boolean
  is_staple?: boolean
  purchased_at?: string
  expires_at?: string | null
  purchase_price?: number | null
  is_leftover?: boolean
  leftover_from_recipe_id?: string | null
  is_ready_meal?: boolean
  ready_meal_slots?: string[] | null
  serving_grams?: number | null
  servings_per_unit?: number | null
  serving_calories?: number | null
  serving_protein_g?: number | null
  serving_carbs_g?: number | null
  serving_fat_g?: number | null
  serving_fiber_g?: number | null
  serving_description?: string | null
  serving_unit?: 'g' | 'ml' | null
  serving_sugar_g?: number | null
  serving_sodium_mg?: number | null
  serving_micronutrients?: Record<string, number> | null
  /** What one piece weighs (a slice, a pancake's worth): saved with the item. */
  piece_grams?: number | null
  nutrition_source?: 'estimate' | 'barcode' | null
  // Weight of one unit (counted items only) — prices the food per unit; not stored on the item.
  unit_grams?: number | null
  /** The size of one unit, kept on the item (grams or ml). */
  unit_size?: number | null
  unit_size_unit?: 'g' | 'ml' | null
  /** Where it was bought: saved with the price. */
  store?: string
  /** The shelf price before receipt savings: the saved price uses it, so a sale doesn't become the usual price. */
  regular_price?: number | null
}

function readyMealColumns(params: AddInventoryItemParams) {
  return {
    is_ready_meal: params.is_ready_meal ?? false,
    ready_meal_slots: params.ready_meal_slots ?? null,
    serving_grams: params.serving_grams ?? null,
    servings_per_unit: params.servings_per_unit ?? null,
    serving_calories: params.serving_calories ?? null,
    serving_protein_g: params.serving_protein_g ?? null,
    serving_carbs_g: params.serving_carbs_g ?? null,
    serving_fat_g: params.serving_fat_g ?? null,
    serving_fiber_g: params.serving_fiber_g ?? null,
    serving_description: params.serving_description ?? null,
    serving_unit: params.serving_unit ?? null,
    serving_sugar_g: params.serving_sugar_g ?? null,
    serving_sodium_mg: params.serving_sodium_mg ?? null,
    serving_micronutrients: params.serving_micronutrients ?? {},
    nutrition_source: params.nutrition_source ?? null,
  }
}

export function useAddInventoryItem() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const saveFoodPrice = useSaveFoodPrice()

  return useMutation({
    mutationFn: async (params: AddInventoryItemParams) => {
      const userId = session?.user.id
      if (!userId) throw new Error('Not authenticated')
      const householdId = membership?.household_id
      if (!householdId) throw new Error('No household found')

      const { data, error } = await supabase
        .from('inventory_items')
        .insert({
          household_id: householdId,
          added_by: userId,
          food_name: params.food_name,
          brand: params.brand ?? null,
          food_id: params.food_id ?? null,
          quantity_remaining: params.quantity_remaining,
          unit: params.unit,
          storage_location: params.storage_location,
          is_opened: params.is_opened ?? false,
          unit_size: params.unit_size ?? null,
          unit_size_unit: params.unit_size != null ? (params.unit_size_unit ?? 'g') : null,
          // Dropped before (L-098): the piece weight typed on a new item was never saved
          piece_grams: params.piece_grams ?? null,
          is_staple: params.is_staple ?? false,
          purchased_at: params.purchased_at ?? localToday(),
          expires_at: params.expires_at ?? null,
          purchase_price: params.purchase_price ?? null,
          is_leftover: params.is_leftover ?? false,
          eat_as_is: params.eat_as_is ?? false,
          leftover_from_recipe_id: params.leftover_from_recipe_id ?? null,
          ...readyMealColumns(params),
        } as never)
        .select()
        .single()
      if (error) throw error
      if (!params.is_leftover) await refillJars(householdId, [params.food_name])
      return { data, params, householdId }
    },
    onSuccess: async ({ data: _data, params, householdId }) => {
      queryClient.invalidateQueries({ queryKey: ['inventory', householdId] })

      // D-04 price integration: save food price when price + food_id present and unit is weight-based
      if (
        params.purchase_price != null &&
        params.food_id &&
        params.unit !== 'units'
      ) {
        const costUnit = params.unit.toLowerCase() as 'g' | 'kg' | 'ml' | 'l'
        const cost_per_100g = normaliseToCostPer100g(
          params.purchase_price,
          params.quantity_remaining,
          costUnit
        )
        await saveFoodPrice.mutateAsync({
          food_id: params.food_id,
          food_name: params.food_name,
          store: params.store?.trim() ?? '',
          cost_per_100g,
        })
      }
    },
  })
}

export function useBulkAddInventoryItems() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const { data: membership } = useHousehold()

  return useMutation({
    mutationFn: async (items: AddInventoryItemParams[]) => {
      const userId = session?.user.id
      if (!userId) throw new Error('Not authenticated')
      const householdId = membership?.household_id
      if (!householdId) throw new Error('No household found')

      const today = localToday()
      const { error } = await supabase.from('inventory_items').insert(
        items.map(params => ({
          household_id: householdId,
          added_by: userId,
          food_name: params.food_name,
          brand: params.brand ?? null,
          food_id: params.food_id ?? null,
          quantity_remaining: params.quantity_remaining,
          unit: params.unit,
          storage_location: params.storage_location,
          is_opened: params.is_opened ?? false,
          unit_size: params.unit_size ?? null,
          unit_size_unit: params.unit_size != null ? (params.unit_size_unit ?? 'g') : null,
          // Dropped before (L-098): the piece weight typed on a new item was never saved
          piece_grams: params.piece_grams ?? null,
          is_staple: params.is_staple ?? false,
          purchased_at: params.purchased_at ?? today,
          expires_at: params.expires_at ?? null,
          purchase_price: params.purchase_price ?? null,
          is_leftover: params.is_leftover ?? false,
          eat_as_is: params.eat_as_is ?? false,
          leftover_from_recipe_id: params.leftover_from_recipe_id ?? null,
          ...readyMealColumns(params),
        }))
      )
      if (error) throw error
      await refillJars(householdId, items.filter(item => !item.is_leftover).map(item => item.food_name))

      // D-04 price integration, bulk form: every priced item becomes a Food
      // Prices entry (per 100 g, or each for counted food), keyed by food id or
      // by name. Deduped — upsert can't touch the same row twice.
      // A receipt names its store: its prices are saved for that store (Costco,
      // never Costco Instacart), at the shelf price, with the pack it came in.
      const priceRows = new Map<string, Database['public']['Tables']['food_prices']['Insert'] & { store: string }>()
      for (const params of items) {
        const store = params.store?.trim() ?? ''
        const shelfPrice = params.regular_price ?? params.purchase_price
        const entry = purchasePriceEntry({
          food_id: params.food_id,
          food_name: params.food_name,
          purchase_price: shelfPrice,
          quantity: params.quantity_remaining,
          unit: params.unit,
          unit_grams: params.unit_grams,
        })
        if (!entry) continue
        const key = entry.food_id + '|' + store
        if (priceRows.has(key)) continue
        const savingsNote = params.regular_price != null && params.purchase_price != null
          ? '; $' + params.purchase_price.toFixed(2) + ' with savings that day'
          : ''
        const pack = store && shelfPrice != null
          ? {
              pack_size: params.unit === 'units' ? params.quantity_remaining + ' ct' : params.quantity_remaining + ' ' + params.unit,
              pack_price: shelfPrice,
              pack_count: params.unit === 'units' ? params.quantity_remaining : null,
              source_note: params.food_name + ' (receipt ' + today + savingsNote + ')',
              source_date: today,
            }
          : {}
        priceRows.set(key, { ...entry, ...pack, household_id: householdId, store, created_by: userId })
      }
      if (priceRows.size > 0) {
        // The newest price wins: drop older entries for the same food name
        // that are stored under a different key. Only those with no store: a
        // price saved for a store (from a receipt, a cart or by hand) is kept.
        const { data: existing } = await supabase
          .from('food_prices')
          .select('id, food_id, food_name')
          .eq('household_id', householdId)
          .eq('store', '')
        const newByName = new Map([...priceRows.values()].filter(r => r.store === '').map(r => [r.food_name.toLowerCase(), r.food_id]))
        const staleIds = (existing ?? [])
          .filter(p => {
            const newKey = newByName.get(p.food_name.toLowerCase())
            return newKey !== undefined && newKey !== p.food_id
          })
          .map(p => p.id)
        if (staleIds.length > 0) {
          const { error: deleteError } = await supabase.from('food_prices').delete().in('id', staleIds)
          if (deleteError) throw deleteError
        }
        const { error: priceError } = await supabase
          .from('food_prices')
          .upsert([...priceRows.values()], { onConflict: 'household_id,food_id,store' })
        if (priceError) throw priceError
      }
      return { householdId }
    },
    onSuccess: ({ householdId }) => {
      queryClient.invalidateQueries({ queryKey: ['inventory', householdId] })
      queryClient.invalidateQueries({ queryKey: queryKeys.foodPrices.list(householdId) })
    },
  })
}

export function useUpdateInventoryItem() {
  const queryClient = useQueryClient()
  const { data: membership } = useHousehold()

  return useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: Partial<InventoryItem> }) => {
      // The micronutrient column is never null in the database: an empty set, not null
      const { serving_micronutrients: micronutrients, ...otherUpdates } = updates
      const { data, error } = await supabase
        .from('inventory_items')
        .update({ ...otherUpdates, ...(micronutrients !== undefined ? { serving_micronutrients: micronutrients ?? {} } : {}) })
        .eq('id', id)
        .select()
        .single()
      if (error) throw error
      return data
    },
    onSuccess: () => {
      const householdId = membership?.household_id
      queryClient.invalidateQueries({ queryKey: ['inventory', householdId] })
    },
  })
}

export function useConsolidateInventory() {
  const queryClient = useQueryClient()
  const { data: membership } = useHousehold()

  return useMutation({
    mutationFn: async (plan: ConsolidationPlan) => {
      for (const survivor of plan.survivors) {
        const { error } = await supabase
          .from('inventory_items')
          .update({ quantity_remaining: survivor.quantity_remaining, expires_at: survivor.expires_at })
          .eq('id', survivor.id)
        if (error) throw error
      }
      if (plan.removeIds.length > 0) {
        const { error } = await supabase
          .from('inventory_items')
          .update({ removed_at: new Date().toISOString(), removed_reason: 'merged' })
          .in('id', plan.removeIds)
        if (error) throw error
      }
      return plan.duplicateCount
    },
    onSuccess: () => {
      const householdId = membership?.household_id
      queryClient.invalidateQueries({ queryKey: ['inventory', householdId] })
    },
  })
}

export function useDiscardInventoryItems() {
  const queryClient = useQueryClient()
  const { data: membership } = useHousehold()

  return useMutation({
    mutationFn: async (ids: string[]) => {
      if (ids.length === 0) return
      const { error } = await supabase
        .from('inventory_items')
        .update({ removed_at: new Date().toISOString(), removed_reason: 'discarded' })
        .in('id', ids)
      if (error) throw error
    },
    onSuccess: () => {
      const householdId = membership?.household_id
      queryClient.invalidateQueries({ queryKey: ['inventory', householdId] })
    },
  })
}

/**
 * Part of one stock item becomes an item of its own (the opened jar of two, put in the
 * fridge): a copy with `part`'s changes is added, and the item itself takes `rest`.
 */
export function useSplitInventoryItem() {
  const queryClient = useQueryClient()
  const { data: membership } = useHousehold()

  return useMutation({
    mutationFn: async ({ item, part, rest }: { item: InventoryItem; part: Partial<InventoryItem>; rest: Partial<InventoryItem> }) => {
      const { id, created_at, updated_at, ...copy } = item as InventoryItem & { created_at?: string; updated_at?: string }
      void created_at
      void updated_at
      const { data, error } = await supabase
        .from('inventory_items')
        .insert({ ...copy, ...part } as never)
        .select('id')
        .single()
      if (error) throw error
      const { error: restError } = await supabase.from('inventory_items').update(rest as never).eq('id', id)
      if (restError) throw restError
      return data as { id: string }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory', membership?.household_id] })
    },
  })
}

/** What was said to be gone in the stock check since a moment, on any phone. */
export function useGoneInCheck(since: string) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  return useQuery({
    queryKey: queryKeys.inventory.goneInCheck(householdId),
    queryFn: async (): Promise<InventoryItem[]> => {
      const { data, error } = await supabase
        .from('inventory_items')
        .select('*')
        .eq('household_id', householdId!)
        .eq('removed_reason', 'used')
        .gte('removed_at', since)
        .gte('checked_at', since)
      if (error) throw error
      // Looked at first and eaten later is not gone in the check
      return ((data ?? []) as unknown as InventoryItem[]).filter(item => item.checked_at === item.removed_at)
    },
    enabled: !!householdId,
  })
}

export function useRemoveInventoryItem() {
  const queryClient = useQueryClient()
  const { data: membership } = useHousehold()

  return useMutation({
    mutationFn: async ({ id, reason, inCheck }: {
      id: string
      reason: RemovalReason
      /** Said to be gone during the stock check: the check can still show it after a reload */
      inCheck?: boolean
    }) => {
      const now = new Date().toISOString()
      const { error } = await supabase
        .from('inventory_items')
        .update({ removed_at: now, removed_reason: reason, ...(inCheck ? { checked_at: now } : {}) })
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      const householdId = membership?.household_id
      queryClient.invalidateQueries({ queryKey: ['inventory', householdId] })
    },
  })
}
