import { describe, it, expect } from 'vitest'
import { evaluate, formatResult } from './calculator'

const val = (s: string) => {
  const r = evaluate(s)
  if (!r.ok) throw new Error(`"${s}" failed: ${r.error}`)
  return r.value
}
const err = (s: string) => {
  const r = evaluate(s)
  if (r.ok) throw new Error(`"${s}" should fail, got ${r.value}`)
  return r.error
}

describe('evaluate', () => {
  it('follows operator precedence and left associativity', () => {
    expect(val('2+3*4')).toBe(14)
    expect(val('(2+3)*4')).toBe(20)
    expect(val('10-4-3')).toBe(3)
    expect(val('100/10/5')).toBe(2)
  })

  it('makes ^ right associative and binds unary minus looser than ^', () => {
    expect(val('2^3^2')).toBe(512)
    expect(val('-2^2')).toBe(-4)
    expect(val('(-2)^2')).toBe(4)
    expect(val('2^-1')).toBe(0.5)
    expect(val('--3')).toBe(3)
    expect(val('3*-2')).toBe(-6)
  })

  it('reads integers, decimals and scientific notation', () => {
    expect(val('.5+2.')).toBe(2.5)
    expect(val('1e-3')).toBe(0.001)
    expect(val('2.5E6')).toBe(2_500_000)
    expect(val('1e+2')).toBe(100)
  })

  it('accepts typographic operators and whitespace', () => {
    expect(val('  6 × 7 ')).toBe(42)
    expect(val('8 ÷ 2')).toBe(4)
    expect(val('5 − 8')).toBe(-3)
  })

  it('knows the constants and the functions, in any case', () => {
    expect(val('pi')).toBeCloseTo(Math.PI)
    expect(val('E')).toBeCloseTo(Math.E)
    expect(val('sqrt(16)')).toBe(4)
    expect(val('SQRT(16)')).toBe(4)
    expect(val('abs(-3)')).toBe(3)
    expect(val('exp(0)')).toBe(1)
    expect(val('ln(e)')).toBeCloseTo(1)
    expect(val('log10(1000)')).toBeCloseTo(3)
    expect(val('log(100)')).toBeCloseTo(2)
    expect(val('log2(8)')).toBeCloseTo(3)
    expect(val('sin(0)')).toBe(0)
    expect(val('cos(0)')).toBe(1)
    expect(val('tan(0)')).toBe(0)
    expect(val('arcsin(1)')).toBeCloseTo(Math.PI / 2)
    expect(val('arccos(1)')).toBe(0)
    expect(val('arctan(1)')).toBeCloseTo(Math.PI / 4)
    expect(val('fact(5)')).toBe(120)
    expect(val('min(3, 1, 2)')).toBe(1)
    expect(val('max(3, 1, 2)')).toBe(3)
    expect(val('sqrt(min(9, 16)) + 1')).toBe(4)
  })

  it('computes factorial and percent as postfix operators', () => {
    expect(val('5!')).toBe(120)
    expect(val('0!')).toBe(1)
    expect(val('3!!')).toBe(720)
    expect(val('2^3!')).toBe(64)
    expect(val('50%')).toBe(0.5)
    expect(val('200*10%')).toBe(20)
  })

  it('reports each kind of error with a short message', () => {
    expect(err('1/0')).toBe('Division by zero')
    expect(err('foo(2)')).toBe('Unknown function: foo')
    expect(err('foo')).toBe('Unknown name: foo')
    expect(err('(1+2')).toBe('Missing closing parenthesis')
    expect(err('sqrt(4')).toBe('Missing closing parenthesis')
    expect(err('1+2)')).toBe('Unexpected closing parenthesis')
    expect(err('1+')).toBe('Incomplete expression')
    expect(err('')).toBe('Incomplete expression')
    expect(err('2 3')).toBe('Unexpected "3"')
    expect(err('2 # 3')).toBe('Unexpected character: #')
    expect(err('.')).toMatch(/Invalid number/)
    expect(err('(-1)!')).toBe('Factorial needs a non-negative integer')
    expect(err('2.5!')).toBe('Factorial needs a non-negative integer')
    expect(err('sqrt(1,2)')).toBe('sqrt takes 1 argument')
    expect(err('min(1)')).toBe('min takes 2 or more arguments')
    expect(err('sin')).toBe('sin needs parentheses')
  })

  it('treats non-finite results as errors', () => {
    expect(err('sqrt(-1)')).toBe('Result is not a real number')
    expect(err('ln(0)')).toBe('Result is too large')
    expect(err('171!')).toBe('Result is too large')
    expect(err('10^400')).toBe('Result is too large')
  })

  it('does not execute JavaScript', () => {
    expect(evaluate('constructor').ok).toBe(false)
    expect(err('constructor(1)')).toBe('Unknown function: constructor')
    expect(evaluate('alert(1)').ok).toBe(false)
  })
})

describe('formatResult', () => {
  it('hides float noise', () => {
    expect(formatResult(0.1 + 0.2)).toBe('0.3')
    expect(formatResult(1 / 3)).toBe('0.333333333333')
    expect(formatResult(-0)).toBe('0')
    expect(formatResult(42)).toBe('42')
  })
  it('uses exponent form only for very large or small magnitudes', () => {
    expect(formatResult(123456)).toBe('123456')
    expect(formatResult(0.00001)).toBe('0.00001')
    expect(formatResult(1e-7)).toBe('1e-7')
    expect(formatResult(1.5e20)).toBe('1.5e+20')
    expect(formatResult(-2.5e-9)).toBe('-2.5e-9')
  })
})
