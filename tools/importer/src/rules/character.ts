/**
 * Builds a character from a game's tables and lists the actions it can take. Nothing here knows a game: the choices,
 * their tables and the actions come from the game set file. It works out no numbers.
 */
import type { GameSetFile } from './records.ts'

type Rows = Record<string, Record<string, unknown>>
export type Tables = Record<string, { rows: Rows }>

/** A cell's value: a label's text cells are quoted formulas, such as "'heavy'". */
const plain = (cell: unknown) => (typeof cell === 'string' ? cell.replace(/^'(.*)'$/, '$1') : cell)

export interface Built {
  chosen: Record<string, string[]>
  problems: string[]
}

/** Takes each choice in order: the rows given, or else the first that match, as many as the choice's count. */
export function buildCharacter(file: GameSetFile, tables: Tables, given: Record<string, string[]> = {}): Built {
  const chosen: Record<string, string[]> = {}
  const problems: string[] = []
  // "calling" is the chosen row's name; "calling.spell-list" is a column of it.
  const resolve = (ref: string): unknown => {
    const [kind, column] = ref.split('.')
    const name = chosen[kind!]?.[0]
    if (name === undefined) return undefined
    if (!column) return name
    return plain(tables[file.choices![kind!]!.table]?.rows[name]?.[column])
  }
  for (const [kind, choice] of Object.entries(file.choices ?? {})) {
    const rows = tables[choice.table]?.rows
    if (!rows) {
      problems.push(`${kind}: no table "${choice.table}"`)
      continue
    }
    const fits = Object.keys(rows).filter((name) =>
      Object.entries(choice.match ?? {}).every(([column, ref]) => plain(rows[name]![column]) === resolve(ref)))
    const count = typeof choice.count === 'string' ? Number(resolve(choice.count) ?? 0) : (choice.count ?? 1)
    const picked = given[kind] ?? fits.slice(0, count)
    for (const name of picked) if (!fits.includes(name)) problems.push(`${kind}: "${name}" isn't one you can choose`)
    chosen[kind] = picked
  }
  return { chosen, problems }
}

export interface Listed {
  name: string
  cost: string
  grantedBy: string
  trigger?: string
}

export interface ActionList {
  onTurn: Listed[]
  offTurn: Listed[]
  outside: Listed[]
}

type Action = Record<string, unknown> & {
  cost?: { slots?: Record<string, unknown>; pay?: Record<string, unknown>; overdraw?: string }
  grantedBy?: 'basic' | Record<string, string>
  limit?: { count: unknown; per: string }
}

/** The cost, use limit and how it is paid, in words. */
export function describeCost(action: Action): string {
  const parts = [
    ...Object.entries(action.cost?.slots ?? {}).map(([slot, n]) => `${n} ${slot}`),
    ...Object.entries(action.cost?.pay ?? {}).map(([what, n]) => (typeof n === 'object' ? `a row of ${what}` : `${n} ${what}`)),
  ]
  const limit = action.limit ? `, ${action.limit.count} per ${action.limit.per}` : ''
  const overdraw = action.cost?.overdraw ? ` (short: ${action.cost.overdraw})` : ''
  return `${parts.join(' + ') || 'free'}${overdraw}${limit}`
}

/** The actions a character has: everyone's basic ones, and those its choices grant, sorted by when they are taken. */
export function availableActions(file: GameSetFile, chosen: Record<string, string[]>, offTurnSlots: string[] = []): ActionList {
  const list: ActionList = { onTurn: [], offTurn: [], outside: [] }
  for (const [name, entry] of Object.entries(file.actions ?? {})) {
    const action = entry as Action
    const granted = action.grantedBy
    const by = granted === 'basic' ? 'basic'
      : Object.entries(granted ?? {}).find(([kind, value]) => chosen[kind]?.includes(value))?.join(': ')
    if (!by) continue
    const listed: Listed = { name, cost: describeCost(action), grantedBy: by,
      ...(typeof action.trigger === 'string' ? { trigger: action.trigger } : {}) }
    const slots = Object.keys(action.cost?.slots ?? {})
    if (action.timing === 'downtime' || action.timing === 'exploration') list.outside.push(listed)
    else if (action.timing === 'off-turn' || slots.some((s) => offTurnSlots.includes(s))) list.offTurn.push(listed)
    else list.onTurn.push(listed)
  }
  return list
}

export function describeActions(chosen: Record<string, string[]>, list: ActionList): string {
  const line = (a: Listed) => `- ${a.name}: ${a.cost}${a.trigger ? `, when ${a.trigger}` : ''} (${a.grantedBy})`
  const section = (title: string, rows: Listed[]) => [`## ${title}`, ...(rows.length ? rows.map(line) : ['- none'])].join('\n')
  return [
    ...Object.entries(chosen).map(([kind, names]) => `${kind}: ${names.join(', ') || '(none)'}`),
    '',
    section('On your turn', list.onTurn),
    section('Off your turn', list.offTurn),
    section('Outside a battle', list.outside),
  ].join('\n') + '\n'
}
