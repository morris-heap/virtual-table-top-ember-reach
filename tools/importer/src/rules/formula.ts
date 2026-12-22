/**
 * The formula language of docs/object-model/formulas.md. It only parses: nothing here works out a value or runs a rule.
 */

export type Formula =
  | { kind: 'number'; value: number }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'string'; value: string }
  | { kind: 'name'; name: string }
  | { kind: 'unary'; op: '-' | 'not'; of: Formula }
  | { kind: 'binary'; op: string; left: Formula; right: Formula }
  | { kind: 'call'; fn: string; args: Formula[] }

export class FormulaError extends Error {
  override name = 'FormulaError'
}

/** The functions a formula may call, with the numbers of arguments each accepts. `many` means two or more. */
export const FUNCTIONS: Record<string, number[] | 'many'> = {
  min: 'many',
  max: 'many',
  floor: [1],
  ceil: [1],
  abs: [1],
  if: [3],
  lookup: [2, 3],
  count: [1, 2, 3],
  has: [1, 2],
  // The least of a value among the Entities in play on this one's Side, such as whoever holds the fewest tokens.
  lowest: [1],
  // Places on the map, worked out by the app's code (ADR 0014, point 11; VTTER-133). Each takes two Entities, except
  // terrain, which takes an Entity and a map Property: is it in the Entity's hex?
  distance: [2],
  arc: [2],
  sees: [2],
  terrain: [2],
}

/** The functions that read the map: the app supplies them, and a GameSet with no map can't use them. */
export const SPATIAL = ['distance', 'arc', 'sees', 'terrain']

/** Names that stand for an Entity, so `lookup` reads one of its Properties rather than a table. */
export const ENTITIES = ['self', 'target', 'actor']

export const MAX_LENGTH = 200
const MAX_DEPTH = 20

// A hyphen is part of a name only between name characters, so subtraction needs a space: `a - b`.
const TOKEN =
  /\s*(?:(?<number>\d+(?:\.\d+)?)|(?<name>[A-Za-z_]\w*(?:[-.][A-Za-z_0-9]+)*)|(?<string>'[^']*')|(?<op>==|!=|<=|>=|[-+*/<>(),]))/y

interface Token {
  type: 'number' | 'name' | 'string' | 'op'
  text: string
}

function tokens(source: string): Token[] {
  const found: Token[] = []
  const end = source.trimEnd().length
  TOKEN.lastIndex = 0
  while (TOKEN.lastIndex < end) {
    const at = TOKEN.lastIndex
    const match = TOKEN.exec(source)
    if (!match) throw new FormulaError(`Unexpected "${source.slice(at).trim()[0]}" in "${source}"`)
    const [type, text] = Object.entries(match.groups!).find(([, value]) => value !== undefined)!
    found.push({ type: type as Token['type'], text: text! })
  }
  return found
}

// Loosest first. Comparisons don't chain.
const LEVELS: string[][] = [['or'], ['and'], ['==', '!=', '<', '<=', '>', '>='], ['+', '-'], ['*', '/']]
const COMPARISON = 2

export function parseFormula(source: string): Formula {
  if (source.length > MAX_LENGTH) throw new FormulaError(`A formula may have at most ${MAX_LENGTH} characters`)
  const list = tokens(source)
  let at = 0
  let depth = 0
  const peek = () => list[at]?.text
  const fail = (message: string): never => {
    throw new FormulaError(`${message} in "${source}"`)
  }
  const expect = (text: string) => {
    if (list[at]?.text !== text) fail(`Expected "${text}"`)
    at++
  }

  function level(index: number): Formula {
    const ops = LEVELS[index]
    if (!ops) return unary()
    let left = level(index + 1)
    while (ops.includes(peek() ?? '')) {
      const op = list[at++]!.text
      left = { kind: 'binary', op, left, right: level(index + 1) }
      if (index === COMPARISON && ops.includes(peek() ?? '')) fail('Comparisons cannot be chained')
    }
    return left
  }

  function unary(): Formula {
    if (++depth > MAX_DEPTH) fail('Nested too deeply')
    const op = peek()
    let result: Formula
    if (op === '-' || op === 'not') {
      at++
      result = { kind: 'unary', op, of: unary() }
    } else result = primary()
    depth--
    return result
  }

  function primary(): Formula {
    const token = list[at++] ?? fail('Unexpected end')
    if (token.type === 'number') return { kind: 'number', value: Number(token.text) }
    if (token.type === 'string') return { kind: 'string', value: token.text.slice(1, -1) }
    if (token.text === '(') {
      const inner = level(0)
      expect(')')
      return inner
    }
    if (token.type !== 'name' || token.text === 'and' || token.text === 'or') fail(`Unexpected "${token.text}"`)
    if (token.text === 'true' || token.text === 'false') return { kind: 'boolean', value: token.text === 'true' }
    if (peek() !== '(') return { kind: 'name', name: token.text }
    at++
    const arity = Object.hasOwn(FUNCTIONS, token.text) ? FUNCTIONS[token.text]! : fail(`Unknown function "${token.text}"`)
    const args: Formula[] = []
    if (peek() !== ')') {
      do args.push(level(0))
      while (peek() === ',' && ++at)
    }
    expect(')')
    if (arity === 'many' ? args.length < 2 : !arity.includes(args.length)) fail(`Wrong number of arguments for ${token.text}`)
    return { kind: 'call', fn: token.text, args }
  }

  const result = level(0)
  if (at < list.length) fail(`Unexpected "${peek()}"`)
  return result
}

/** The names a formula reads, and the conditions it tests with `has`. */
export function namesIn(formula: Formula): { names: string[]; conditions: string[] } {
  const found = { names: [] as string[], conditions: [] as string[] }
  const walk = (node: Formula) => {
    if (node.kind === 'name') found.names.push(node.name)
    else if (node.kind === 'unary') walk(node.of)
    else if (node.kind === 'binary') {
      walk(node.left)
      walk(node.right)
    } else if (node.kind === 'call') {
      const [first] = node.args
      // has(condition) asks about the Entity itself; has(entity, condition) about another, such as the target.
      const [, second] = node.args
      if (node.fn === 'has' && second) {
        walk(first!)
        if (second.kind === 'name') found.conditions.push(second.name)
      } else if (node.fn === 'has' && first?.kind === 'name') found.conditions.push(first.name)
      else node.args.forEach(walk)
    }
  }
  walk(formula)
  return found
}

/** Every number written in a formula, such as the 8 in `8 + proficiency`. */
export function numbersIn(formula: Formula): number[] {
  switch (formula.kind) {
    case 'number':
      return [formula.value]
    case 'unary':
      return numbersIn(formula.of)
    case 'binary':
      return [...numbersIn(formula.left), ...numbersIn(formula.right)]
    case 'call':
      return formula.args.flatMap(numbersIn)
    default:
      return []
  }
}

/** The tables a formula reads with `lookup`. `count` may also read a Property of the Entity, so it isn't listed. */
export function lookedUp(formula: Formula): string[] {
  switch (formula.kind) {
    case 'unary':
      return lookedUp(formula.of)
    case 'binary':
      return [...lookedUp(formula.left), ...lookedUp(formula.right)]
    case 'call': {
      // An Entity is a table of its Properties: lookup(self, castingAttribute) reads the Property a value names.
      const first = formula.args[0]
      const own = formula.fn === 'lookup' && first?.kind === 'name' && !ENTITIES.includes(first.name) ? [first.name] : []
      return [...own, ...formula.args.flatMap(lookedUp)]
    }
    default:
      return []
  }
}
