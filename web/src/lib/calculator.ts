/**
 * Expression calculator behind the study view's Calculator panel.
 *
 * A hand-written tokenizer and recursive-descent parser instead of eval / new Function: the input is typed by the
 * student, and a parser lets us give short error messages ("Missing closing parenthesis") instead of a JS SyntaxError.
 *
 * Grammar, loosest to tightest:
 *   sum     := product (('+' | '-') product)*
 *   product := unary (('*' | '/') unary)*
 *   unary   := ('-' | '+') unary | power          -- so -2^2 = -(2^2) = -4
 *   power   := postfix ('^' exponent)?            -- right associative: 2^3^2 = 2^(3^2)
 *   exponent:= ('-' | '+') exponent | power       -- so 2^-3 works without parentheses
 *   postfix := primary ('!' | '%')*
 *   primary := number | constant | name '(' args ')' | '(' sum ')'
 */

export type CalcResult = { ok: true; value: number } | { ok: false; error: string }

type Token =
  | { kind: 'num'; value: number; text: string }
  | { kind: 'name'; text: string }
  | { kind: 'op'; text: string } // + - * / ^ ! % ( ) ,
  | { kind: 'end'; text: string }

/** Thrown inside the parser and turned into a CalcResult at the boundary, so the parser code stays free of result plumbing. */
class CalcError extends Error {}

const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E }

/** Largest n with a finite n! in a double; above it the result is Infinity anyway. */
const MAX_FACTORIAL = 170

function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0) throw new CalcError('Factorial needs a non-negative integer')
  if (n > MAX_FACTORIAL) throw new CalcError('Result is too large')
  let r = 1
  for (let i = 2; i <= n; i++) r *= i
  return r
}

type FunctionSpec = { min: number; max: number; run: (args: number[]) => number }
const unary = (f: (x: number) => number): FunctionSpec => ({ min: 1, max: 1, run: (a) => f(a[0]) })

const FUNCTIONS: Record<string, FunctionSpec> = {
  sqrt: unary(Math.sqrt),
  abs: unary(Math.abs),
  exp: unary(Math.exp),
  ln: unary(Math.log),
  log10: unary(Math.log10),
  log2: unary(Math.log2),
  log: unary(Math.log10),
  sin: unary(Math.sin),
  cos: unary(Math.cos),
  tan: unary(Math.tan),
  arcsin: unary(Math.asin),
  arccos: unary(Math.acos),
  arctan: unary(Math.atan),
  fact: unary(factorial),
  min: { min: 2, max: Infinity, run: (a) => Math.min(...a) },
  max: { min: 2, max: Infinity, run: (a) => Math.max(...a) },
}

function tokenize(input: string): Token[] {
  // Typographic operators come from pasted text and phone keyboards.
  const src = input.replace(/×/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-')
  const tokens: Token[] = []
  let i = 0
  while (i < src.length) {
    const ch = src[i]
    if (/\s/.test(ch)) { i++; continue }
    if (/[0-9.]/.test(ch)) {
      // The exponent is only part of the number when digits follow it, so "2e" stays 2 followed by the constant e.
      const m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i))
      if (!m) throw new CalcError(`Invalid number: ${ch}`)
      tokens.push({ kind: 'num', value: Number(m[0]), text: m[0] })
      i += m[0].length
      continue
    }
    if (/[A-Za-z_]/.test(ch)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))!
      tokens.push({ kind: 'name', text: m[0] })
      i += m[0].length
      continue
    }
    if ('+-*/^!%(),'.includes(ch)) {
      tokens.push({ kind: 'op', text: ch })
      i++
      continue
    }
    throw new CalcError(`Unexpected character: ${ch}`)
  }
  tokens.push({ kind: 'end', text: '' })
  return tokens
}

class Parser {
  private pos = 0
  constructor(private readonly tokens: Token[]) {}

  private peek(): Token { return this.tokens[this.pos] }
  private next(): Token { return this.tokens[this.pos++] }
  private isOp(text: string): boolean {
    const t = this.peek()
    return t.kind === 'op' && t.text === text
  }

  parse(): number {
    if (this.peek().kind === 'end') throw new CalcError('Incomplete expression')
    const value = this.sum()
    const t = this.peek()
    if (t.kind !== 'end') {
      if (t.kind === 'op' && t.text === ')') throw new CalcError('Unexpected closing parenthesis')
      throw new CalcError(`Unexpected "${t.text}"`)
    }
    return value
  }

  private sum(): number {
    let v = this.product()
    while (this.isOp('+') || this.isOp('-')) {
      const op = this.next().text
      const r = this.product()
      v = op === '+' ? v + r : v - r
    }
    return v
  }

  private product(): number {
    let v = this.unary()
    while (this.isOp('*') || this.isOp('/')) {
      const op = this.next().text
      const r = this.unary()
      if (op === '/') {
        if (r === 0) throw new CalcError('Division by zero')
        v /= r
      } else {
        v *= r
      }
    }
    return v
  }

  private unary(): number {
    if (this.isOp('-')) { this.next(); return -this.unary() }
    if (this.isOp('+')) { this.next(); return this.unary() }
    return this.power()
  }

  private power(): number {
    const base = this.postfix()
    if (!this.isOp('^')) return base
    this.next()
    return Math.pow(base, this.exponent())
  }

  private exponent(): number {
    if (this.isOp('-')) { this.next(); return -this.exponent() }
    if (this.isOp('+')) { this.next(); return this.exponent() }
    return this.power()
  }

  private postfix(): number {
    let v = this.primary()
    for (;;) {
      if (this.isOp('!')) { this.next(); v = factorial(v) }
      else if (this.isOp('%')) { this.next(); v /= 100 }
      else return v
    }
  }

  private primary(): number {
    const t = this.next()
    if (t.kind === 'num') return t.value
    if (t.kind === 'end') throw new CalcError('Incomplete expression')
    if (t.kind === 'name') {
      const name = t.text.toLowerCase()
      if (this.isOp('(')) return this.call(t.text, name)
      if (name in CONSTANTS) return CONSTANTS[name]
      if (name in FUNCTIONS) throw new CalcError(`${t.text} needs parentheses`)
      throw new CalcError(`Unknown name: ${t.text}`)
    }
    if (t.text === '(') {
      const v = this.sum()
      if (!this.isOp(')')) throw new CalcError(this.peek().kind === 'end' ? 'Missing closing parenthesis' : `Unexpected "${this.peek().text}"`)
      this.next()
      return v
    }
    if (t.text === ')') throw new CalcError('Unexpected closing parenthesis')
    throw new CalcError(`Unexpected "${t.text}"`)
  }

  private call(shown: string, name: string): number {
    const spec = Object.prototype.hasOwnProperty.call(FUNCTIONS, name) ? FUNCTIONS[name] : undefined
    if (!spec) throw new CalcError(`Unknown function: ${shown}`)
    this.next() // '('
    const args: number[] = []
    if (!this.isOp(')')) {
      for (;;) {
        args.push(this.sum())
        if (this.isOp(',')) { this.next(); continue }
        break
      }
    }
    if (!this.isOp(')')) throw new CalcError(this.peek().kind === 'end' ? 'Missing closing parenthesis' : `Unexpected "${this.peek().text}"`)
    this.next()
    if (args.length < spec.min || args.length > spec.max) {
      const n = spec.max === Infinity ? `${spec.min} or more` : String(spec.min)
      throw new CalcError(`${shown} takes ${n} argument${spec.min === 1 && spec.max === 1 ? '' : 's'}`)
    }
    return spec.run(args)
  }
}

/** Evaluates an expression typed by the student. Never throws. */
export function evaluate(input: string): CalcResult {
  try {
    const value = new Parser(tokenize(input)).parse()
    if (Number.isNaN(value)) return { ok: false, error: 'Result is not a real number' }
    if (!Number.isFinite(value)) return { ok: false, error: 'Result is too large' }
    return { ok: true, value }
  } catch (e) {
    if (e instanceof CalcError) return { ok: false, error: e.message }
    throw e
  }
}

/**
 * Text for a result. Twelve significant digits hides binary float noise (0.1+0.2 is 0.30000000000000004); exponent form is
 * kept for magnitudes where plain digits would be unreadable.
 */
export function formatResult(value: number): string {
  if (!Number.isFinite(value)) return String(value)
  if (value === 0) return '0'
  const abs = Math.abs(value)
  if (abs >= 1e15 || abs < 1e-6) {
    const [mantissa, exp] = value.toExponential(11).split('e')
    const trimmed = mantissa.includes('.') ? mantissa.replace(/\.?0+$/, '') : mantissa
    return `${trimmed}e${exp}`
  }
  return String(Number(value.toPrecision(12)))
}
