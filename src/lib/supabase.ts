import { createClient } from '@supabase/supabase-js'
import type { Database } from '../types/database.gen'

export const supabase = createClient<Database>(
  import.meta.env.VITE_SUPABASE_URL as string,
  import.meta.env.VITE_SUPABASE_ANON_KEY as string,
  {
    global: {
      // Never answer from the browser's own cache: an error the database sent
      // once (a 300 is cacheable) was being replayed long after it was fixed,
      // and the Plan page showed an empty week (L-code in lessons.md).
      fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }),
    },
  },
)
