'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Calculator as CalculatorIcon, HelpCircle, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { evaluate, formatResult, type CalcResult } from '@/lib/calculator'
import { cn } from '@/lib/utils'

const HELP: { label: string; items: string }[] = [
  { label: 'Operators', items: '+  -  *  /  ^  !  %  ( )  (also × ÷ −)' },
  { label: 'Constants', items: 'pi, e' },
  { label: 'Functions', items: 'sqrt, abs, exp, ln, log (log10), log2, sin, cos, tan, arcsin, arccos, arctan (radians), fact, min(a, b, ...), max(a, b, ...)' },
  { label: 'Examples', items: '2^10, 5!, 50%, 1e-3, sqrt(2)*pi' },
]

/**
 * Small expression calculator, like the one in the MIT Learn courseware: a toggle plus a slim panel with a text input.
 *
 * It positions itself `absolute` and expects a `relative` ancestor; the caller passes the bottom offset through
 * `className`. The parent decides where "bottom right" is, so the calculator follows the study column when the tutor
 * sidebar or the file panel changes its width instead of using a hard-coded viewport offset.
 *
 * `hidden` hides it without unmounting, so the expression and result survive a switch to another tab.
 */
export function Calculator({ className, hidden = false }: { className?: string; hidden?: boolean }) {
  const [open, setOpen] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const [expression, setExpression] = useState('')
  const [result, setResult] = useState<CalcResult | null>(null)
  const panelId = useId()
  const helpId = useId()
  const inputId = useId()
  const toggleRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Focus the input once the panel is visible, so the student can type right away.
  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  const close = () => {
    setOpen(false)
    toggleRef.current?.focus()
  }

  const run = () => {
    if (!expression.trim()) return
    setResult(evaluate(expression))
    inputRef.current?.focus()
  }

  return (
    <div
      data-testid="calculator"
      hidden={hidden}
      onKeyDown={(e) => {
        // The study view listens for keys on window (Alt+V / Alt+M for the tutor). Nothing typed here should reach it.
        e.stopPropagation()
        if (e.key === 'Escape' && open) {
          e.preventDefault()
          close()
        }
      }}
      className={cn('absolute right-4 z-30 flex flex-col items-end gap-2', hidden && 'hidden', className)}
    >
      {/* Mounted while closed (just hidden) so aria-controls always points at an element. */}
      <div
        id={panelId}
        role="group"
        aria-label="Calculator"
        hidden={!open}
        className={cn(
          'w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-charcoal-graphite/10 bg-card p-3 text-card-foreground shadow-lg',
          !open && 'hidden'
        )}
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <label htmlFor={inputId} className="text-sm font-semibold">Calculator</label>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-11 w-11 sm:h-8 sm:w-8"
              aria-label="Show supported operators and functions"
              aria-expanded={showHelp}
              aria-controls={helpId}
              onClick={() => setShowHelp((v) => !v)}
            >
              <HelpCircle aria-hidden="true" />
            </Button>
            <Button type="button" variant="ghost" size="icon" className="h-11 w-11 sm:h-8 sm:w-8" aria-label="Close calculator" onClick={close}>
              <X aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="flex gap-2">
          <Input
            id={inputId}
            ref={inputRef}
            type="text"
            inputMode="text"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="e.g. 2^10 / 3"
            value={expression}
            onChange={(e) => setExpression(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                run()
              }
            }}
            className="h-11 font-mono sm:h-9"
          />
          <Button type="button" variant="outline" className="h-11 w-11 shrink-0 text-base sm:h-9 sm:w-9" aria-label="Calculate" onClick={run}>
            =
          </Button>
        </div>

        <div aria-live="polite" className="mt-2 min-h-6 break-all font-mono text-sm">
          {result && (result.ok
            ? <span data-testid="calculator-result">= {formatResult(result.value)}</span>
            : <span role="status" data-testid="calculator-error" className="text-destructive">{result.error}</span>)}
        </div>

        <div id={helpId} hidden={!showHelp} className={cn('mt-2 space-y-1 border-t border-charcoal-graphite/10 pt-2 text-xs text-muted-foreground', !showHelp && 'hidden')}>
          {HELP.map((h) => (
            <p key={h.label}><span className="font-semibold text-foreground">{h.label}:</span> {h.items}</p>
          ))}
        </div>
      </div>

      <button
        ref={toggleRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-11 items-center gap-2 rounded-full border border-charcoal-graphite/10 bg-card px-4 text-sm font-semibold text-card-foreground shadow-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px"
      >
        <CalculatorIcon className="size-4" aria-hidden="true" />
        Calculator
      </button>
    </div>
  )
}
