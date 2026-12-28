import { describe, it, expect } from 'vitest'
import { jsonObjectsIn } from '../supabase/functions/_shared/jsonObjects'

describe('jsonObjectsIn', () => {
  it('reads the list when the model explains itself after it', () => {
    const reply = '```json\n{ "unsafe": [{ "id": "a", "reason": "raw {egg} \\"mayo\\"" }] }\n```\n\n**Note:** the "tuna" {canned} is fine.'
    expect(jsonObjectsIn(reply)).toEqual([{ unsafe: [{ id: 'a', reason: 'raw {egg} "mayo"' }] }])
  })

  it('gives both lists when there is a corrected one, and nothing for no list', () => {
    expect(jsonObjectsIn('{"unsafe":[]} Wait: {"unsafe":[{"id":"b"}]}')).toEqual([{ unsafe: [] }, { unsafe: [{ id: 'b' }] }])
    expect(jsonObjectsIn('All safe.')).toEqual([])
    expect(jsonObjectsIn('{"unsafe":[')).toEqual([])
  })
})
