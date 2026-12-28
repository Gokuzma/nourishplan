import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryKeys } from '../lib/queryKeys'
import { useLiveRows } from './useLiveRows'
import type { GroceryItem } from '../types/database'

/**
 * A grocery list's items. With `live` (the Grocery page, where two phones shop
 * the same list) changes made on another device arrive as they happen. Other
 * pages pass `live: false`: an open live channel keeps the database reading its
 * change log several times a second for as long as the page is open.
 */
export function useGroceryItems(listId: string | undefined, { live = true }: { live?: boolean } = {}) {
  const query = useQuery({
    queryKey: queryKeys.grocery.items(listId),
    queryFn: async (): Promise<GroceryItem[]> => {
      const { data, error } = await supabase
        .from('grocery_items')
        .select('*')
        .eq('list_id', listId!)
        .order('category')
        .order('food_name')
      if (error) throw error
      return (data ?? []) as unknown as GroceryItem[]
    },
    enabled: !!listId,
  })

  useLiveRows({
    channel: `grocery-items-${listId}`,
    table: 'grocery_items',
    filter: `list_id=eq.${listId}`,
    queryKey: queryKeys.grocery.items(listId),
    enabled: !!listId && live,
  })

  return query
}
