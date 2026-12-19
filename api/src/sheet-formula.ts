// Working out a sheet's formulas (VTTER-250), such as a GameSet's maximums. The language is the GameSet's own
// (docs/object-model/formulas.md), read by the importer's parser; this only gives it a sheet to read. Pure.
import { parseFormula, type Formula } from '../../tools/importer/src/rules/formula.ts'

export type SheetValue = number | string | boolean | null

/** Finds what a name stands for on a sheet. Null means nothing yet, such as a column of a row not picked. */
export type Resolve = (name: string) => SheetValue

/** The functions a sheet formula may call. The rest of the language needs a battle or a map. */
const SHEET_FUNCTIONS = ['min', 'max', 'floor', 'ceil', 'abs', 'if', 'lookup']

const PARSED = new Map<string, Formula>()
function parsed(source: string): Formula {
  let f = PARSED.get(source)
  if (!f) PARSED.set(source, f = parseFormula(source))
  return f
}

/** Checks a formula reads only what a sheet has. Throws with what's wrong. */
export function checkFormula(source: string, known: (name: string) => boolean): void {
  const walk = (f: Formula): void => {
    if (f.kind === 'name' && !known(f.name)) throw new Error(`"${source}" reads ${f.name}, which the sheet doesn't have`)
    if (f.kind === 'unary') walk(f.of)
    if (f.kind === 'binary') { walk(f.left); walk(f.right) }
    if (f.kind === 'call') {
      if (!SHEET_FUNCTIONS.includes(f.fn)) throw new Error(`"${source}" calls ${f.fn}, which a sheet formula can't`)
      if (f.fn === 'lookup') {
        const [from, named] = f.args
        if (f.args.length !== 2 || from.kind !== 'name' || from.name !== 'self') throw new Error(`"${source}": a sheet formula can only lookup(self, name)`)
        walk(named)
      } else f.args.forEach(walk)
    }
  }
  walk(parsed(source))
}

/** Works a formula out. Anything that reads a null is null: there is no answer until the sheet says more. */
export function evaluate(source: string, resolve: Resolve): SheetValue {
  const walk = (f: Formula): SheetValue => {
    switch (f.kind) {
      case 'number': case 'string': case 'boolean': return f.value
      case 'name': return resolve(f.name)
      case 'unary': {
        const of = walk(f.of)
        return of === null ? null : f.op === 'not' ? !of : -Number(of)
      }
      case 'binary': {
        const a = walk(f.left)
        const b = walk(f.right)
        if (a === null || b === null) return null
        switch (f.op) {
          case 'and': return Boolean(a) && Boolean(b)
          case 'or': return Boolean(a) || Boolean(b)
          case '==': return a === b
          case '!=': return a !== b
          case '<': return Number(a) < Number(b)
          case '<=': return Number(a) <= Number(b)
          case '>': return Number(a) > Number(b)
          case '>=': return Number(a) >= Number(b)
          case '+': return Number(a) + Number(b)
          case '-': return Number(a) - Number(b)
          case '*': return Number(a) * Number(b)
          case '/': return Number(b) === 0 ? 0 : Number(a) / Number(b) // as the table engine does (formulas.md)
        }
        throw new Error(`Unknown operator ${f.op} in "${source}"`)
      }
      case 'call': {
        if (f.fn === 'if') {
          const test = walk(f.args[0])
          return test === null ? null : walk(f.args[test ? 1 : 2])
        }
        if (f.fn === 'lookup') {
          const name = walk(f.args[1])
          return name === null ? null : resolve(String(name).toLowerCase())
        }
        const args = f.args.map(walk)
        if (args.includes(null)) return null
        const n = args.map(Number)
        switch (f.fn) {
          case 'min': return Math.min(...n)
          case 'max': return Math.max(...n)
          case 'floor': return Math.floor(n[0])
          case 'ceil': return Math.ceil(n[0])
          case 'abs': return Math.abs(n[0])
        }
        throw new Error(`Unknown function ${f.fn} in "${source}"`)
      }
    }
  }
  return walk(parsed(source))
}
