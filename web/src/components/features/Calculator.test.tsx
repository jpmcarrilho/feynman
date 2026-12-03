import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Calculator } from './Calculator'

const toggle = () => screen.getByRole('button', { name: /^calculator$/i })
const input = () => screen.getByLabelText('Calculator', { selector: 'input' })
const type = (text: string) => fireEvent.change(input(), { target: { value: text } })
const enter = () => fireEvent.keyDown(input(), { key: 'Enter' })

describe('Calculator', () => {
  it('opens and closes from the toggle and focuses the input', () => {
    render(<Calculator />)
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('group', { name: 'Calculator' })).toBeNull()
    fireEvent.click(toggle())
    expect(toggle()).toHaveAttribute('aria-expanded', 'true')
    expect(input()).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Close calculator' }))
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
    expect(toggle()).toHaveFocus()
  })

  it('evaluates on Enter and on the = button', () => {
    render(<Calculator />)
    fireEvent.click(toggle())
    type('0.1+0.2')
    enter()
    expect(screen.getByTestId('calculator-result')).toHaveTextContent('= 0.3')
    type('2^10')
    fireEvent.click(screen.getByRole('button', { name: 'Calculate' }))
    expect(screen.getByTestId('calculator-result')).toHaveTextContent('= 1024')
  })

  it('shows an error instead of a result', () => {
    render(<Calculator />)
    fireEvent.click(toggle())
    type('1/0')
    enter()
    expect(screen.getByTestId('calculator-error')).toHaveTextContent('Division by zero')
    expect(screen.queryByTestId('calculator-result')).toBeNull()
  })

  it('does nothing for an empty input', () => {
    render(<Calculator />)
    fireEvent.click(toggle())
    enter()
    expect(screen.queryByTestId('calculator-error')).toBeNull()
    expect(screen.queryByTestId('calculator-result')).toBeNull()
  })

  it('closes on Escape and returns focus to the toggle', () => {
    render(<Calculator />)
    fireEvent.click(toggle())
    fireEvent.keyDown(input(), { key: 'Escape' })
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
    expect(toggle()).toHaveFocus()
  })

  it('keeps the expression and the result across close and reopen', () => {
    render(<Calculator />)
    fireEvent.click(toggle())
    type('6*7')
    enter()
    fireEvent.click(toggle())
    fireEvent.click(toggle())
    expect(input()).toHaveValue('6*7')
    expect(screen.getByTestId('calculator-result')).toHaveTextContent('= 42')
  })

  it('lists the supported functions behind the ? toggle', () => {
    render(<Calculator />)
    fireEvent.click(toggle())
    const help = screen.getByRole('button', { name: /supported operators/i })
    expect(help).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(help)
    expect(help).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(/arcsin/)).toBeVisible()
  })

  it('does not let typed keys reach window shortcut handlers', () => {
    const seen: string[] = []
    const onKey = (e: KeyboardEvent) => seen.push(e.key)
    window.addEventListener('keydown', onKey)
    render(<Calculator />)
    fireEvent.click(toggle())
    fireEvent.keyDown(input(), { key: 'v', altKey: true, code: 'KeyV' })
    window.removeEventListener('keydown', onKey)
    expect(seen).toEqual([])
  })

  it('keeps its state while hidden, as when another tab is showing', () => {
    const { rerender } = render(<Calculator />)
    fireEvent.click(toggle())
    type('3*3')
    enter()
    rerender(<Calculator hidden />)
    expect(screen.getByTestId('calculator')).not.toBeVisible()
    rerender(<Calculator />)
    expect(screen.getByTestId('calculator-result')).toHaveTextContent('= 9')
  })
})
