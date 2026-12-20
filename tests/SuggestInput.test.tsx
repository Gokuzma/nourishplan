import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import React from 'react'
import { SuggestInput } from '../src/components/SuggestInput'

const box = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 300, width: 300, height: bottom - top, x: 0, y: top, toJSON: () => ({}) })

function renderBox() {
  render(React.createElement(SuggestInput, { value: 'on', onValueChange: () => {}, options: ['Yellow Onions', 'Red Onion'], 'aria-label': 'Food' }))
}

describe('suggestion list', () => {
  afterEach(() => vi.restoreAllMocks())

  it('opens under the box when there is room', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(box(100, 130) as DOMRect)
    renderBox()
    fireEvent.focus(screen.getByLabelText('Food'))
    expect(screen.getByTestId('suggest-list')).not.toHaveAttribute('data-above')
    expect(screen.getByTestId('suggest-list').style.top).toBe('100%')
  })

  it('opens upward near the bottom of the screen, clear of the footer bar', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(box(window.innerHeight - 150, window.innerHeight - 120) as DOMRect)
    renderBox()
    fireEvent.focus(screen.getByLabelText('Food'))
    expect(screen.getByTestId('suggest-list')).toHaveAttribute('data-above', 'true')
    expect(screen.getByTestId('suggest-list').style.bottom).toBe('100%')
  })
})
