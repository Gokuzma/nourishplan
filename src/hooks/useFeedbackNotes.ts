import { useMutation } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { useHousehold } from './useHousehold'

export type FeedbackKind = 'bug' | 'idea'

/**
 * Saves a bug or idea to feedback_notes, with the screen it was written on.
 * The table is insert-only: Claude Code reads the notes with scripts/feedback.mjs.
 */
export function useSaveFeedbackNote() {
  const { session } = useAuth()
  const { data: membership } = useHousehold()

  return useMutation({
    mutationFn: async ({ kind, body }: { kind: FeedbackKind; body: string }): Promise<void> => {
      const { error } = await supabase.from('feedback_notes').insert({
        author_email: session?.user.email ?? '',
        household_id: membership?.household_id ?? null,
        kind,
        body,
        route: window.location.pathname + window.location.search,
        context: {
          viewport: { w: window.innerWidth, h: window.innerHeight },
          userAgent: navigator.userAgent,
          installed: window.matchMedia('(display-mode: standalone)').matches,
        },
      })

      if (error) throw error
    },
  })
}
