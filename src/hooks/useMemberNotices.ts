import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryKeys } from '../lib/queryKeys'
import { useAuth } from './useAuth'

export interface MemberNotice {
  id: string
  message: string
  created_at: string
}

/**
 * Notices for the signed-in person that they have not dismissed yet: someone
 * else in the household changed their diet or won't-eat list (written by a
 * database trigger, migration 052).
 */
export function useMemberNotices() {
  const { session } = useAuth()
  const userId = session?.user.id

  return useQuery({
    queryKey: queryKeys.memberNotices.unread(userId),
    queryFn: async (): Promise<MemberNotice[]> => {
      const { data, error } = await supabase
        .from('member_notices')
        .select('id, message, created_at')
        .eq('user_id', userId!)
        .is('read_at', null)
        .order('created_at', { ascending: true })
      if (error) throw error
      return data ?? []
    },
    enabled: !!userId,
  })
}

export function useDismissMemberNotice() {
  const { session } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (noticeId: string) => {
      const { error } = await supabase
        .from('member_notices')
        .update({ read_at: new Date().toISOString() })
        .eq('id', noticeId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.memberNotices.unread(session?.user.id) })
    },
  })
}
