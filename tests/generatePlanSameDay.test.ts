import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

const source = fs.readFileSync(path.join(__dirname, '..', 'supabase/functions/generate-plan/index.ts'), 'utf8')

describe('generate-plan same-day guardrail', () => {
  it('runs after every other swap and before the eat-slot fill', () => {
    const guard = source.indexOf('// ── Same-day guardrail (deterministic)')
    expect(guard).toBeGreaterThan(source.indexOf('// ── Only what we have (deterministic)'))
    expect(guard).toBeGreaterThan(source.indexOf('// ── Budget fit (deterministic)'))
    expect(guard).toBeLessThan(source.indexOf('const eatFill = fillEatSlots('))
  })

  it('keeps dinner, never takes the house shorter, and labels the swap', () => {
    const block = source.slice(source.indexOf('// ── Same-day guardrail'), source.indexOf('// The week as it stands before the fill'))
    expect(block).toContain('const keepOrder = ["Dinner", "Lunch", "Breakfast", "Snacks"]')
    expect(block).toContain('return shortCount(trial) <= shortBefore')
    expect(block).toContain('is not two meals the same day')
  })
})

describe('generate-plan model time limits', () => {
  it('cuts off a slow assign answer and asks the small model before the platform limit', () => {
    expect(source).toContain('const ASSIGN_ABORT_AT_MS = 70000')
    expect(source).toContain('const ASSIGN_RETRY_ABORT_AT_MS = 105000')
    expect(source).toContain('assignResponse = await askAssign(SMALL_MODEL, msUntil(ASSIGN_RETRY_ABORT_AT_MS))')
    expect(source).toMatch(/shortlistResponse = await fetch\([^)]*\{\s*signal: AbortSignal\.timeout\(25000\)/)
  })
})

describe('generate-plan daily limit', () => {
  it('counts only plans that did not fail', () => {
    const block = source.slice(source.indexOf('// Rate limiting'), source.indexOf('if ((recentJobCount ?? 0) >= 10)'))
    expect(block).toContain('.eq("kind", "plan")')
    expect(block).toContain('.not("status", "in", "(error,timeout)")')
  })
})
