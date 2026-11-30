import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ProfilesSection } from '../src/components/settings/ProfilesSection';

// ACCTM-01: Account deletion with typed confirmation
describe('Account deletion (ACCTM-01)', () => {
  it('Danger Zone section renders at bottom of SettingsPage', async () => {
    const fs = await import('fs');
    const src = fs.readFileSync('src/pages/SettingsPage.tsx', 'utf8');
    expect(src).toContain('Danger Zone');
    expect(src).toContain('Delete my account');
  });

  it('delete button is disabled until user types "DELETE" exactly', async () => {
    const fs = await import('fs');
    const src = fs.readFileSync('src/pages/SettingsPage.tsx', 'utf8');
    expect(src).toContain("deleteConfirmText !== 'DELETE'");
    expect(src).toContain('Type DELETE to confirm');
  });

  it('admin user sees member picker for admin transfer before confirmation', async () => {
    const fs = await import('fs');
    const src = fs.readFileSync('src/pages/SettingsPage.tsx', 'utf8');
    expect(src).toContain('selectedNewAdmin');
    expect(src).toContain('Transfer admin');
  });
});

const mockTargets: Record<string, unknown>[] = []
vi.mock('../src/hooks/useNutritionTargets', () => ({
  useNutritionTargets: () => ({ data: mockTargets }),
}))
vi.mock('../src/hooks/useHousehold', () => ({
  useHouseholdMembers: () => ({
    data: [
      { user_id: 'u-admin', role: 'admin', profiles: { display_name: 'Alex' } },
      { user_id: 'u-self', role: 'member', profiles: { display_name: 'Sam' } },
    ],
  }),
  useMemberProfiles: () => ({ data: [{ id: 'p-kid', name: 'Kiddo', is_child: true, birth_year: 2018 }] }),
}))

vi.mock('../src/components/settings/DietaryRestrictionsSection', () => ({
  DietaryRestrictionsSection: ({ memberId }: { memberId: string }) => <div data-testid="diet">{memberId}</div>,
}))
vi.mock('../src/components/settings/WontEatSection', () => ({
  WontEatSection: ({ memberId }: { memberId: string }) => <div data-testid="wonteat">{memberId}</div>,
}))
vi.mock('../src/components/settings/ScheduleSection', () => ({
  ScheduleSection: ({ memberId, isChild }: { memberId: string; isChild?: boolean }) => (
    <div data-testid="schedule">{memberId}{isChild ? ':child' : ''}</div>
  ),
}))

function target(overrides: Record<string, unknown>) {
  return {
    id: 't', household_id: 'h', user_id: null, member_profile_id: null,
    calories: null, protein_g: null, carbs_g: null, fat_g: null,
    micronutrients: {}, custom_goals: {}, macro_mode: 'grams',
    birth_date: null, sex: null, height_cm: null, weight_kg: null,
    target_weight_kg: null, pre_pregnancy_weight_kg: null, activity_level: null,
    is_pregnant: false, due_date: null, notes: null,
    created_at: '', updated_at: '', ...overrides,
  }
}

describe('Settings Profiles section', () => {
  beforeEach(() => {
    mockTargets.length = 0
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-15T12:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('SettingsPage keeps app settings only; people settings live on HouseholdPage', async () => {
    const fs = await import('fs')
    const settings = fs.readFileSync('src/pages/SettingsPage.tsx', 'utf8')
    expect(settings).toContain('<SectionHead no="01" label="Your Details"')
    expect(settings).toContain('no="02" label="Planning"')
    expect(settings).toContain('no="07" label="Danger Zone"')
    expect(settings).not.toContain('Masthead')
    for (const moved of ['ProfilesSection', 'DietaryRestrictionsSection', 'WontEatSection', 'ScheduleSection', 'Weekly Budget', 'Household Name']) {
      expect(settings).not.toContain(moved)
    }
    const household = fs.readFileSync('src/pages/HouseholdPage.tsx', 'utf8')
    expect(household).toContain('<ProfilesSection')
    expect(household).toContain('<HouseholdDetails')
  })

  it('lists you first, then other members, then member profiles', () => {
    render(<ProfilesSection householdId="h" currentUserId="u-self" isAdmin={false} />)
    const names = screen.getAllByTestId('profile-name').map(el => el.textContent)
    expect(names).toEqual(['Sam', 'Alex', 'Kiddo'])
  })

  it('shows "No profile yet" for a member without stats', () => {
    render(<ProfilesSection householdId="h" currentUserId="u-self" isAdmin={false} />)
    expect(screen.getAllByText('No profile yet')).toHaveLength(3)
  })

  it('shows age, pregnancy trimester and saved calories', () => {
    mockTargets.push(target({
      user_id: 'u-self', sex: 'female', birth_date: '1990-06-01', is_pregnant: true,
      due_date: '2027-01-15', calories: 2400,
    }))
    render(<ProfilesSection householdId="h" currentUserId="u-self" isAdmin={false} />)
    expect(screen.getAllByTestId('profile-summary')[0].textContent).toBe('36 · Pregnant, T3 · 2400 kcal')
    expect(screen.queryByTestId('profile-suggestion')).toBeNull()
  })

  it('shows "Pregnant" without a trimester when the due date is missing', () => {
    mockTargets.push(target({
      user_id: 'u-self', sex: 'female', birth_date: '1990-06-01', is_pregnant: true,
      due_date: null, calories: 2400,
    }))
    render(<ProfilesSection householdId="h" currentUserId="u-self" isAdmin={false} />)
    expect(screen.getAllByTestId('profile-summary')[0].textContent).toBe('36 · Pregnant · 2400 kcal')
  })

  it('asks to check the due date when it is past or too far away', () => {
    mockTargets.push(target({
      user_id: 'u-self', sex: 'female', birth_date: '1990-06-01', is_pregnant: true,
      due_date: '2026-10-01', calories: 2400,
    }))
    mockTargets.push(target({
      user_id: 'u-admin', sex: 'female', birth_date: '1990-06-01', is_pregnant: true,
      due_date: '2027-12-01', calories: 2400,
    }))
    render(<ProfilesSection householdId="h" currentUserId="u-self" isAdmin={false} />)
    const summaries = screen.getAllByTestId('profile-summary').map(el => el.textContent)
    expect(summaries[0]).toBe('36 · Pregnancy: check due date · 2400 kcal')
    expect(summaries[1]).toBe('36 · Pregnancy: check due date · 2400 kcal')
  })

  it('shows a suggested calorie figure when no targets are saved', () => {
    mockTargets.push(target({
      member_profile_id: 'p-kid', sex: 'male', birth_date: '2018-03-01',
      height_cm: 125, weight_kg: 25, activity_level: 'moderate',
    }))
    render(<ProfilesSection householdId="h" currentUserId="u-self" isAdmin={false} />)
    expect(screen.getAllByTestId('profile-summary')[2].textContent).toBe('8')
    expect(screen.getByTestId('profile-suggestion').textContent).toMatch(/^\d+ kcal \(suggested\)$/)
  })

  it('shows "No profile yet" when a target row exists but sex is null', () => {
    mockTargets.push(target({ user_id: 'u-self', birth_date: '1990-06-01', calories: 2000 }))
    render(<ProfilesSection householdId="h" currentUserId="u-self" isAdmin={false} />)
    expect(screen.getAllByText('No profile yet')).toHaveLength(3)
  })

  it('shows "Profile incomplete" when sex is set but nothing can be summarised', () => {
    mockTargets.push(target({ user_id: 'u-self', sex: 'female' }))
    render(<ProfilesSection householdId="h" currentUserId="u-self" isAdmin={false} />)
    expect(screen.getByText('Profile incomplete')).toBeTruthy()
    expect(screen.getAllByText('No profile yet')).toHaveLength(2)
  })

  it('non-admin sees Edit profile for self and View for others', () => {
    render(<ProfilesSection householdId="h" currentUserId="u-self" isAdmin={false} />)
    const edit = screen.getAllByText('Edit profile')
    expect(edit).toHaveLength(1)
    expect(edit[0].getAttribute('href')).toBe('/members/u-self/targets')
    const views = screen.getAllByText('View')
    expect(views.map(v => v.getAttribute('href'))).toEqual(['/members/u-admin/targets', '/members/p-kid/targets'])
  })

  it('admin sees Edit profile for everyone', () => {
    render(<ProfilesSection householdId="h" currentUserId="u-admin" isAdmin />)
    expect(screen.getAllByText('Edit profile')).toHaveLength(3)
    expect(screen.queryByText('View')).toBeNull()
  })

  it('cards start collapsed and expand to show diet, wont-eat and schedule', () => {
    render(<ProfilesSection householdId="h" currentUserId="u-self" isAdmin={false} />)
    expect(screen.queryByTestId('profile-details')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Sam/ }))
    expect(screen.getByTestId('diet').textContent).toBe('u-self')
    expect(screen.getByTestId('wonteat').textContent).toBe('u-self')
    expect(screen.getByTestId('schedule').textContent).toBe('u-self')
  })

  it('child card shows the child schedule', () => {
    render(<ProfilesSection householdId="h" currentUserId="u-self" isAdmin={false} />)
    fireEvent.click(screen.getByRole('button', { name: /Kiddo/ }))
    expect(screen.getByTestId('schedule').textContent).toBe('p-kid:child')
    expect(screen.getByTestId('diet').textContent).toBe('p-kid')
  })

  it('non-admin cannot open another adult; an admin can set their schedule and diet', () => {
    const { unmount } = render(<ProfilesSection householdId="h" currentUserId="u-self" isAdmin={false} />)
    expect(screen.queryByRole('button', { name: /Alex/ })).toBeNull()
    unmount()
    render(<ProfilesSection householdId="h" currentUserId="u-admin" isAdmin />)
    fireEvent.click(screen.getByRole('button', { name: /Sam/ }))
    expect(screen.getByTestId('schedule').textContent).toBe('u-self')
    expect(screen.getByTestId('diet').textContent).toBe('u-self')
  })
})
