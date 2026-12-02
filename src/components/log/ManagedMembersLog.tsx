import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useHousehold, useHouseholdMembers, useMemberProfiles } from '../../hooks/useHousehold'
import { SectionHead, Rule } from '../editorial'
import type { FoodLog } from '../../types/database'

interface ManagedMembersLogProps {
  date: string
  /** The member whose journal the page already shows: not repeated here. */
  shownMemberId: string
  /** Switches the page to a member, to log for them. */
  onLogFor: (profileId: string) => void
  /** Opens one of their entries to change it. */
  onEdit?: (log: FoodLog) => void
}

type ManagedLog = FoodLog

/**
 * What the members who do not log for themselves (the children) were given
 * to eat on the day, whoever logged it, always in view on the Today page. A
 * parent sees at a glance what the other one fed them.
 */
export function ManagedMembersLog({ date, shownMemberId, onLogFor, onEdit }: ManagedMembersLogProps) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const { data: profiles = [] } = useMemberProfiles()
  const { data: members = [] } = useHouseholdMembers()
  const others = profiles.filter(profile => profile.id !== shownMemberId)

  const { data: logs = [] } = useQuery({
    // Re-read when the page comes back from logging for one of them, and now and then for what the other parent adds
    queryKey: ['food-logs', householdId, 'managed', date, shownMemberId],
    refetchInterval: 60000,
    queryFn: async (): Promise<ManagedLog[]> => {
      const { data, error } = await supabase
        .from('food_logs')
        .select('*')
        .eq('household_id', householdId!)
        .eq('log_date', date)
        .not('member_profile_id', 'is', null)
        .order('created_at', { ascending: true })
      if (error) throw error
      return (data ?? []) as unknown as ManagedLog[]
    },
    enabled: !!householdId && profiles.length > 0,
  })

  if (others.length === 0) return null
  const loggerName = (userId: string) => members.find(member => member.user_id === userId)?.profiles?.display_name ?? null

  return (
    <div data-testid="managed-members-log" style={{ marginTop: 16 }}>
      {others.map(profile => {
        const entries = logs.filter(log => log.member_profile_id === profile.id && log.item_type !== 'water')
        const calories = entries.reduce((sum, log) => sum + log.calories_per_serving * log.servings_logged, 0)
        return (
          <div key={profile.id} style={{ marginBottom: 12 }}>
            <SectionHead label={profile.name} aux={entries.length > 0 ? `${Math.round(calories)} kcal` : 'nothing logged'} />
            <Rule />
            <div className="py-2">
              {entries.map(log => {
                const by = loggerName(log.logged_by)
                const servings = Math.round(log.servings_logged * 100) / 100
                return (
                  <div key={log.id} style={{ padding: '4px 0', fontSize: 14 }}>
                    {log.item_name}{log.item_brand ? <span style={{ color: 'var(--ink-soft)' }}> · {log.item_brand}</span> : null}
                    {servings !== 1 && <span style={{ color: 'var(--ink-dim)' }}> × {servings}</span>}
                    {onEdit && (
                      <button type="button" onClick={() => onEdit(log)} aria-label={`Edit ${log.item_name} for ${profile.name}`} style={{ marginLeft: 8, fontSize: 12, color: 'var(--ink-dim)', background: 'none', border: 0, padding: 0, cursor: 'pointer' }}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: 'inline', verticalAlign: '-2px' }}><path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" /></svg></button>
                    )}
                    <span className="block" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
                      {log.slot_name ? `${log.slot_name} · ` : ''}
                      {new Date(log.created_at).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })}
                      {by ? ` · logged by ${by}` : ''}
                    </span>
                  </div>
                )
              })}
              <button type="button" className="btn btn-sm mt-1" onClick={() => onLogFor(profile.id)} aria-label={`Log something for ${profile.name}`}>
                Log for {profile.name}
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}
