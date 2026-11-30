import { describe, it, expect } from 'vitest'
import { LARGE_MODEL, SMALL_MODEL, modelParams, replyText } from '../supabase/functions/_shared/claudeModels'

describe('replyText', () => {
  it('finds the text when the reply begins with a thinking block', () => {
    expect(replyText({ content: [{ type: 'thinking' }, { type: 'text', text: '{"slots": []}' }] })).toBe('{"slots": []}')
  })

  it('reads a plain reply, and gives an empty string when there is no text', () => {
    expect(replyText({ content: [{ type: 'text', text: 'hello' }] })).toBe('hello')
    expect(replyText({ content: [] })).toBe('')
    expect(replyText(null)).toBe('')
  })
})

describe('modelParams', () => {
  it('turns extended thinking off on the large model only (the small one rejects the field)', () => {
    expect(modelParams(LARGE_MODEL)).toEqual({ thinking: { type: 'between_tools' } })
    expect(modelParams(SMALL_MODEL)).toEqual({})
  })
})
