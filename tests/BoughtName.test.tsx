import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { BoughtName } from '../src/components/grocery/BoughtName'

const base = { listName: 'grape tomatoes', options: [], onChange: vi.fn() }

describe('BoughtName', () => {
  it('asks which product a general name was, and takes one had before with a tap', () => {
    const onChange = vi.fn()
    render(<BoughtName {...base} value="grape tomatoes" general before={["Farmer's Market Grape Tomatoes"]} onChange={onChange} />)
    expect(screen.getByTestId('general-name').textContent).toContain('Is it one of these?')
    fireEvent.click(screen.getByRole('button', { name: "Farmer's Market Grape Tomatoes" }))
    expect(onChange).toHaveBeenCalledWith("Farmer's Market Grape Tomatoes")
  })

  it("shows the list's name once a product is given, and goes back to it", () => {
    const onChange = vi.fn()
    render(<BoughtName {...base} value="Mini Tomatoes" general before={[]} onChange={onChange} />)
    expect(screen.queryByTestId('general-name')).toBeNull()
    expect(screen.getByText(/On the list as grape tomatoes/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Use that' }))
    expect(onChange).toHaveBeenCalledWith('grape tomatoes')
  })

  it('asks nothing of a name that is a product already', () => {
    render(<BoughtName {...base} listName="Tostitos Medium Salsa" value="Tostitos Medium Salsa" general={false} before={[]} />)
    expect(screen.queryByTestId('general-name')).toBeNull()
  })
})
