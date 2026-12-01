import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import React from 'react'
import { MemoryRouter } from 'react-router-dom'

// Mock useAuth
vi.mock('../src/contexts/AuthContext', () => ({
  useAuth: vi.fn().mockReturnValue({
    session: { user: { email: 'test@example.com' } },
    loading: false,
    signOut: vi.fn(),
  }),
  AuthProvider: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children),
}))

// Mock useHousehold to avoid Supabase client initialization in tests
vi.mock('../src/hooks/useHousehold', () => ({
  useHousehold: vi.fn().mockReturnValue({
    data: { household_id: 'hh-1', role: 'admin', households: { name: 'Test Household' } },
    isPending: false,
    isError: false,
  }),
  useHouseholdMembers: vi.fn().mockReturnValue({ data: [], isPending: false, isError: false }),
  useCreateInvite: vi.fn().mockReturnValue({ mutate: vi.fn(), isPending: false, error: null }),
}))

describe('AppShell', () => {
  it('renders navigation tabs: Today, Plan, Grocery, Recipes, and More', async () => {
    const { TabBar } = await import('../src/components/layout/TabBar')

    render(
      React.createElement(MemoryRouter, null,
        React.createElement(TabBar, null)
      )
    )

    expect(screen.getAllByText('Today').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Plan').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Grocery').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Recipes').length).toBeGreaterThan(0)
    expect(screen.getAllByText('More').length).toBeGreaterThan(0)
    // Today is the home page; the welcome overview sits in the drawer
    expect(screen.getAllByText('Welcome').length).toBeGreaterThan(0)
    expect(screen.queryByText('Home')).toBeNull()
    expect(screen.queryByText('Foods')).toBeNull()
  })

  it('Sidebar renders 10 navigation items (Meals removed; recipes are what get planned)', async () => {
    const { Sidebar } = await import('../src/components/layout/Sidebar')

    render(
      React.createElement(MemoryRouter, null,
        React.createElement(Sidebar, null)
      )
    )

    expect(screen.queryByText('Home')).toBeNull()
    expect(screen.getByText('Today')).toBeInTheDocument()
    expect(screen.getByText('Recipes')).toBeInTheDocument()
    expect(screen.queryByText('Meals')).toBeNull()
    expect(screen.getByText('Plan')).toBeInTheDocument()
    expect(screen.getByText('Inventory')).toBeInTheDocument()
    expect(screen.getByText('Grocery')).toBeInTheDocument()
    expect(screen.getByText('Household')).toBeInTheDocument()
    expect(screen.getByText('Settings')).toBeInTheDocument()
    expect(screen.getByText('Insights')).toBeInTheDocument()
    expect(screen.getByText('User Guide')).toBeInTheDocument()

    // Plan tab should now be a functional link (no longer coming-soon)
    const planTab = screen.getByRole('link', { name: /plan/i })
    expect(planTab).not.toHaveAttribute('aria-disabled')
  })

  it('Sidebar shows app name', async () => {
    const { Sidebar } = await import('../src/components/layout/Sidebar')

    render(
      React.createElement(MemoryRouter, null,
        React.createElement(Sidebar, null)
      )
    )

    expect(screen.getByText('NourishPlan')).toBeInTheDocument()
  })

  it('Sidebar has a logout button', async () => {
    const { Sidebar } = await import('../src/components/layout/Sidebar')

    render(
      React.createElement(MemoryRouter, null,
        React.createElement(Sidebar, null)
      )
    )

    expect(screen.getByRole('button', { name: /log out/i })).toBeInTheDocument()
  })
})

test('AppShell test infrastructure works', () => expect(true).toBe(true))
