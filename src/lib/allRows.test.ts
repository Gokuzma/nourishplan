import { describe, expect, it } from 'vitest'
import { allRows, PAGE_ROWS } from './allRows'

const table = (count: number) => {
  const asked: [number, number][] = []
  const page = async (from: number, to: number) => {
    asked.push([from, to])
    return { data: Array.from({ length: count }, (_, i) => i).slice(from, Math.min(to + 1, from + PAGE_ROWS)), error: null }
  }
  return { page, asked }
}

describe('allRows', () => {
  it('reads past the first thousand', async () => {
    const { page, asked } = table(1124)
    const rows = await allRows(page)
    expect(rows).toHaveLength(1124)
    expect(new Set(rows).size).toBe(1124)
    expect(asked).toEqual([[0, 999], [1000, 1999]])
  })

  it('asks once for a short list, and stops at exactly a full page', async () => {
    const short = table(20)
    expect(await allRows(short.page)).toHaveLength(20)
    expect(short.asked).toHaveLength(1)
    expect(await allRows(table(1000).page)).toHaveLength(1000)
  })

  it('throws what the database says went wrong', async () => {
    await expect(allRows(async () => ({ data: null, error: new Error('no') }))).rejects.toThrow('no')
  })
})
