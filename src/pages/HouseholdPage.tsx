import { useHousehold, useHouseholdMembers, useMemberProfiles } from '../hooks/useHousehold'
import { MemberList } from '../components/household/MemberList'
import { InviteLink } from '../components/household/InviteLink'
import { MemberProfileForm } from '../components/household/MemberProfileForm'
import { HouseholdDetails } from '../components/household/HouseholdDetails'
import { ProfilesSection } from '../components/settings/ProfilesSection'
import { useAuth } from '../contexts/AuthContext'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { Nameplate, StoryHead, SectionHead, Folio, Rule } from '../components/editorial'

export function HouseholdPage() {
  const { session } = useAuth()
  const { data: membership, isPending } = useHousehold()
  const { data: members = [] } = useHouseholdMembers()
  const { data: profiles = [] } = useMemberProfiles()
  const queryClient = useQueryClient()

  // The day new weeks begin on. Weeks already planned keep the day they started.
  async function handleWeekStartDay(day: number) {
    if (!membership) return
    await supabase.from('households').update({ week_start_day: day }).eq('id', membership.household_id)
    queryClient.invalidateQueries({ queryKey: ['household'] })
    queryClient.invalidateQueries({ queryKey: ['meal-plan', membership.household_id] })
  }

  if (isPending) {
    return (
      <div className="paper px-4 md:px-8 pt-4 md:pt-6 pb-24 font-sans">
        <p className="serif-italic" style={{ fontSize: 16, color: 'var(--ink-soft)' }}>Loading…</p>
      </div>
    )
  }

  if (!membership) {
    return (
      <div className="paper px-4 md:px-8 pt-4 md:pt-6 pb-24 font-sans">
        <Nameplate left="—" title="The Table" right="—" />
        <p className="serif-italic mt-6" style={{ fontSize: 18, color: 'var(--ink-soft)', textAlign: 'center', padding: 60 }}>
          — you are not in a household yet —
        </p>
      </div>
    )
  }

  const household = membership.households
  const isAdmin = membership.role === 'admin'
  const adminCount = members.filter(m => m.role === 'admin').length
  const memberCount = members.filter(m => m.role !== 'admin').length
  const total = members.length + profiles.length

  return (
    <div className="paper px-4 md:px-8 pt-4 md:pt-6 pb-24 md:pb-8 font-sans">
      {/* Nameplate */}
      <div className="hidden md:block">
        <Nameplate
          left={household?.name ? household.name.toUpperCase() : '—'}
          title={<>The <span className="amp">Table</span></>}
          right={`${total} at the table`}
        />
      </div>
      <div className="md:hidden">
        <Nameplate
          left="FAM"
          title="The Table"
          right={String(total)}
          size="sm"
        />
      </div>

      <StoryHead
        kicker="HOUSEHOLD"
        headline="The Table"
        byline={`${adminCount} admin${adminCount === 1 ? '' : 's'} · ${memberCount} member${memberCount === 1 ? '' : 's'}\n${household?.name ?? ''}`.trim()}
        size="sm"
      />

      {/* 2-col layout on desktop, stacked on mobile */}
      <div className="grid gap-0 md:gap-8 mt-4" style={{ gridTemplateColumns: '1fr' }}>
        <div className="md:grid md:gap-8" style={{ gridTemplateColumns: '2fr 1fr' }}>
          {/* LEFT — members ledger */}
          <div>
            <SectionHead
              label="At the table"
              aux={`${total} ${total === 1 ? 'person' : 'people'} · your role: ${membership.role}`}
            />
            <Rule />
            <div className="py-2">
              <MemberList />
            </div>

            {session && (
              <>
                <SectionHead label="Profiles" aux="diet, foods & schedule" />
                <Rule />
                <p className="serif-italic mt-3" style={{ fontSize: 14, color: 'var(--ink-dim)' }}>
                  Use “Diet &amp; schedule” on each person to set their dietary restrictions, foods they won&apos;t eat, and weekly schedule.
                </p>
                <ProfilesSection
                  householdId={membership.household_id}
                  currentUserId={session.user.id}
                  isAdmin={isAdmin}
                  weekStartDay={household?.week_start_day}
                />
              </>
            )}

            <SectionHead label="Household details" aux={isAdmin ? 'admin' : undefined} />
            <Rule />
            <HouseholdDetails householdId={membership.household_id} household={household} isAdmin={isAdmin} householdSize={total} />

            {/* Invite block — admins only */}
            {isAdmin && (
              <>
                <SectionHead label="Invite to the household" />
                <Rule />
                <div
                  className="mt-4"
                  style={{
                    padding: 20,
                    border: '1.5px dashed var(--rule-c)',
                    background: 'rgba(217, 232, 90, 0.05)',
                  }}
                >
                  <InviteLink />
                </div>

                <SectionHead label="Managed profiles" aux="children & dependents" />
                <Rule />
                <p className="serif-italic mt-3" style={{ fontSize: 14, color: 'var(--ink-dim)' }}>
                  Add children or other members whose nutrition you manage.
                </p>
                <div className="mt-4">
                  <MemberProfileForm />
                </div>
              </>
            )}
          </div>

          {/* RIGHT — household ledger (desktop only) */}
          <div className="hidden md:block">
            <SectionHead label="Household ledger" />
            <Rule />
            <div className="py-3">
              <LedgerRow k="Established" v={household?.created_at ? new Date(household.created_at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : '—'} />
              <LedgerRow k="People" v={`${members.length} member${members.length === 1 ? '' : 's'}${profiles.length > 0 ? ` + ${profiles.length} managed` : ''}`} />
              <LedgerRow k="Admins" v={String(adminCount)} />
              <LedgerRow k="Your role" v={membership.role.charAt(0).toUpperCase() + membership.role.slice(1)} />
              {household?.weekly_budget != null && (
                <LedgerRow k="Weekly budget" v={`$${household.weekly_budget.toFixed(0)}`} />
              )}
              {household?.week_start_day != null && (
                <LedgerRow
                  k="Week starts"
                  v={isAdmin ? (
                    <select
                      aria-label="First day of the week"
                      value={household.week_start_day}
                      onChange={e => handleWeekStartDay(Number(e.target.value))}
                      style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '2px 6px', font: 'inherit', color: 'inherit' }}
                    >
                      {WEEK_DAYS.map((name, day) => <option key={name} value={day}>{name}</option>)}
                    </select>
                  ) : WEEK_DAYS[household.week_start_day]}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Folio — desktop only */}
      <div className="hidden md:block">
        <Folio
          num="08"
          title="The Table"
          tagline="The people this plan is for."
          pageOf="PAGE 8 OF 10"
        />
      </div>
    </div>
  )
}

const WEEK_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function LedgerRow({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div
      className="grid"
      style={{
        gridTemplateColumns: '1fr auto',
        padding: '10px 0',
        borderBottom: '1px dashed var(--rule-softer)',
        alignItems: 'baseline',
      }}
    >
      <span className="mono" style={{ fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-dim)' }}>{k}</span>
      <span className="serif" style={{ fontSize: 16 }}>{v}</span>
    </div>
  )
}
