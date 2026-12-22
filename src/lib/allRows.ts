/** The most rows the database gives back for one request. */
export const PAGE_ROWS = 1000

type Page<T> = { data: T[] | null; error: unknown }

/**
 * Reads a list that can be longer than one request gives back, a page at a time.
 * The query needs a fixed order (end it with the id), or rows can be missed or doubled.
 */
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<Page<T>>): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE_ROWS - 1)
    if (error) throw error
    rows.push(...(data ?? []))
    if ((data ?? []).length < PAGE_ROWS) return rows
  }
}
