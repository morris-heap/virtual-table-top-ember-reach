/**
 * The coverage test: one GameSet's rules for a whole area, such as every spell, instead of a sample. Unlike the labeled
 * records, the files are checked together, so what one rule `uses` another must define. A character file also declares
 * its Properties, so every name its formulas and sheet read must exist. Nothing here works out a value.
 */
import { checkRule } from './check.ts'
import { type Formula, parseFormula } from './formula.ts'
import { checkRating, COVERAGE, type Coverage, type Gap } from './records.ts'

/**
 * `needs-rule`: the game has no rule to write yet. `no-mechanic`: nothing to write, such as a shown-only value.
 * `drafted`: a table built from data that no one has rated.
 */
export const STATUSES = ['rated', 'needs-rule', 'no-mechanic', 'drafted'] as const
export const SHEET_HOW = ['entered', 'computed', 'looked-up', 'blocked'] as const

type Obj = Record<string, unknown>

export interface Item {
  id: string
  source: string
  title: string
  status: (typeof STATUSES)[number]
  coverage?: Coverage
  gaps?: Gap[]
  note?: string
  /** For a map rule: whether the app applies it today. */
  app?: 'now' | 'later'
  rule: Obj | null
}

export interface SheetLine {
  labels: string[]
  how: (typeof SHEET_HOW)[number]
  reads: string[]
  note?: string
}

export interface CoverageFile {
  area: string
  properties?: Record<string, { type: string; from: string }>
  sheet?: SheetLine[]
  items: Item[]
}

const DEFINING = ['tables', 'effects', 'diceChecks'] as const
const section = (rule: Obj | null, key: string) => (rule?.[key] ?? {}) as Obj

export function checkCoverage(files: CoverageFile[]): string[] {
  const problems: string[] = []
  const items = files.flatMap((file) => file.items)
  const defined = new Set(items.flatMap((item) => DEFINING.flatMap((key) => Object.keys(section(item.rule, key)))))
  const checks = items.flatMap((item) => Object.keys(section(item.rule, 'diceChecks')))
  const seen = new Set<string>()
  for (const key of DEFINING) {
    const names = items.flatMap((item) => Object.keys(section(item.rule, key)))
    for (const name of new Set(names.filter((n, i) => names.indexOf(n) !== i))) problems.push(`${key}: "${name}" is defined twice`)
  }

  for (const file of files) {
    for (const item of file.items) {
      const at = `${file.area}:${item.id}`
      if (seen.has(at)) problems.push(`${at}: id used twice`)
      seen.add(at)
      if (!item.source || !item.title) problems.push(`${at}: needs a source and a title`)
      if (!STATUSES.includes(item.status)) problems.push(`${at}: unknown status "${item.status}"`)
      if (item.status === 'rated') {
        problems.push(...checkRating({ coverage: item.coverage!, gaps: item.gaps! }, at))
        if (item.coverage !== 'full' && !item.note) problems.push(`${at}: say what is missing in a note`)
      } else if (item.coverage !== undefined) problems.push(`${at}: only a rated item has coverage`)
      const needsRule = item.status === 'drafted' || (item.status === 'rated' && item.coverage !== 'manual')
      if (needsRule !== (item.rule !== null)) {
        problems.push(`${at}: ${needsRule ? 'needs its rule' : 'has no rule, so it must be null'}`)
      }
      if (!item.rule) continue
      problems.push(...checkRule(item.rule, { checks }).problems.map((p) => `${at}: ${p}`))
      for (const name of (item.rule.uses ?? []) as string[]) {
        if (!defined.has(name)) problems.push(`${at}: uses "${name}", which no rule defines`)
      }
    }
    if (file.properties) problems.push(...checkSheet(file, items))
  }
  return problems
}

/** The names a formula reads as values, and the tables or table Properties it reads rows from. */
export function namesRead(formula: Formula): { values: string[]; tables: string[] } {
  const found = { values: [] as string[], tables: [] as string[] }
  const walk = (node: Formula) => {
    if (node.kind === 'name') found.values.push(node.name)
    else if (node.kind === 'unary') walk(node.of)
    else if (node.kind === 'binary') {
      walk(node.left)
      walk(node.right)
    } else if (node.kind === 'call') {
      const [first, ...rest] = node.args
      if ((node.fn === 'lookup' || node.fn === 'count') && first?.kind === 'name') {
        found.tables.push(first.name)
        rest.forEach(walk)
      } else node.args.forEach(walk)
    }
  }
  walk(formula)
  return found
}

/** A character file is closed: its formulas read only what it declares, and no formula leads back to itself. */
function checkSheet(file: CoverageFile, all: Item[]): string[] {
  const problems: string[] = []
  const properties = file.properties!
  const formulas: Record<string, string> = Object.assign({}, ...file.items.map((i) => section(i.rule, 'formulas')))
  const tables: Record<string, { rows: Record<string, unknown> }> =
    Object.assign({}, ...all.map((i) => section(i.rule, 'tables')))
  const known = (name: string) => Object.hasOwn(properties, name) || Object.hasOwn(formulas, name)

  const reads = new Map<string, string[]>()
  for (const [name, source] of Object.entries(formulas)) {
    const at = `${file.area}: formula ${name}`
    if (Object.hasOwn(properties, name)) problems.push(`${at}: is also a Property`)
    let parsed: Formula
    try {
      parsed = parseFormula(String(source))
    } catch {
      continue // checkRule has already reported it.
    }
    const used = namesRead(parsed)
    for (const value of used.values) if (!known(value)) problems.push(`${at}: nothing declares "${value}"`)
    for (const table of used.tables) {
      if (!Object.hasOwn(tables, table) && properties[table]?.type !== 'table') problems.push(`${at}: no table "${table}"`)
    }
    problems.push(...columns(parsed, tables).map((p) => `${at}: ${p}`))
    reads.set(name, used.values)
  }

  const leadsTo = (from: string, goal: string, seen = new Set<string>()): boolean =>
    (reads.get(from) ?? []).some((next) => next === goal || (!seen.has(next) && leadsTo(next, goal, seen.add(next))))
  for (const name of reads.keys()) if (leadsTo(name, name)) problems.push(`${file.area}: formula ${name} reads itself`)

  for (const line of file.sheet ?? []) {
    const at = `${file.area}: sheet line ${line.labels[0]}`
    if (!SHEET_HOW.includes(line.how)) problems.push(`${at}: unknown "${line.how}"`)
    if (line.how === 'blocked' && !line.note) problems.push(`${at}: say what blocks it`)
    if (!line.reads.length) problems.push(`${at}: reads nothing`)
    for (const name of line.reads) if (!known(name)) problems.push(`${at}: nothing declares "${name}"`)
  }
  return problems
}

/** A `lookup` with a quoted column must find that column in every row of its table. */
function columns(formula: Formula, tables: Record<string, { rows: Record<string, unknown> }>): string[] {
  if (formula.kind === 'unary') return columns(formula.of, tables)
  if (formula.kind === 'binary') return [...columns(formula.left, tables), ...columns(formula.right, tables)]
  if (formula.kind !== 'call') return []
  const problems = formula.args.flatMap((arg) => columns(arg, tables))
  const [table, , column] = formula.args
  if (formula.fn !== 'lookup' || table?.kind !== 'name' || column?.kind !== 'string') return problems
  for (const [row, cells] of Object.entries(tables[table.name]?.rows ?? {})) {
    if (!Object.hasOwn(cells as Obj, column.value)) problems.push(`${table.name} row ${row} has no "${column.value}"`)
  }
  return problems
}

export interface AreaCount {
  full: number
  partial: number
  manual: number
  needsRule: number
  noMechanic: number
  drafted: number
}

export function coverageCounts(file: CoverageFile): AreaCount {
  const count: AreaCount = { full: 0, partial: 0, manual: 0, needsRule: 0, noMechanic: 0, drafted: 0 }
  for (const item of file.items) {
    if (item.status === 'needs-rule') count.needsRule++
    else if (item.status === 'no-mechanic') count.noMechanic++
    else if (item.status === 'drafted') count.drafted++
    else if (COVERAGE.includes(item.coverage!)) count[item.coverage!]++
  }
  return count
}

/** The counts and the gaps of each area, as Markdown. */
export function coverageReport(files: CoverageFile[]): string {
  const lines = ['| Area | Rules | full | partial | manual | needs a rule | no mechanic |', '|---|---|---|---|---|---|---|']
  for (const file of files) {
    const c = coverageCounts(file)
    lines.push(`| ${file.area} | ${file.items.length} | ${c.full} | ${c.partial} | ${c.manual} | ${c.needsRule} | ${c.noMechanic} |`)
  }
  for (const file of files) {
    const gaps = new Map<string, number>()
    for (const gap of file.items.flatMap((item) => item.gaps ?? [])) gaps.set(gap, (gaps.get(gap) ?? 0) + 1)
    const sorted = [...gaps].sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    lines.push('', `${file.area} gaps: ${sorted.map(([gap, n]) => `${gap} ${n}`).join(', ') || 'none'}`)
    if (file.sheet) {
      const how = SHEET_HOW.map((h) => `${h} ${file.sheet!.filter((l) => l.how === h).flatMap((l) => l.labels).length}`)
      lines.push(`${file.area} sheet fields: ${how.join(', ')}`)
    }
  }
  return lines.join('\n') + '\n'
}
