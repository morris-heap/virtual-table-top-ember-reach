// What a GameSet says about its character sheet's screen (VTTER-255): guided creation and the buttons that fill fields
// in (`guide` and `actions` in data/gamesets/<id>/sheet.json), and how the sheet is drawn and explained (screen.json).
// This file checks them when they load and knows only a fixed set of blocks, so it names no game's fields. Pure.
import shipped from '../../../data/gamesets/shipped.json'
import { carriable, columnOf, isObject, readSheetDefinition, sheetDefinition, type FieldType, type SheetDefinition, type SheetField } from '../../../api/src/sheet-definition.ts'
import { checkFormula } from '../../../api/src/sheet-formula.ts'
import { DEFAULT_GAME_SET } from './gameSets.ts'
import { readText, type Text } from './sheetText.ts'

/** Something a pick offers, such as a spell. Its other columns are the GameSet's. */
export interface Item { name: string; [column: string]: unknown }

/** A numbers field bought with points at the lowest level, and the pick whose bonus goes on one of its names. */
export interface PointsGuide {
  field: string
  /** The points to spend, the most and how many may reach it, the lowest and how many. */
  buy: { points: number; max: number; atMax: number; low: number; atLow: number }
  /** The most one may be at the lowest level, bonus included. */
  cap: number
  bonus?: { pick: string; field: string; any: string; names: string; by: number }
}
/** A ranks field with a budget at the lowest level. */
export interface RanksGuide { field: string; needs?: string; free: string; given: { pick: string; column: string; total?: number }[] }
export interface Follow { pick: string; to: string; text: Text }
/** What a pick lets the player choose for a list or rows field: its own column, one of `lists`, or `items`. */
export interface Offer {
  field: string; pick: string; column: string; allowed: string
  lists?: Record<string, Item[]>; items?: Item[]; always?: string
  extra?: { has: string; item: string; add: string }
}
export interface StepDef { id: string; title: string; summary: Text; done: string }
/** Something a kit gives (VTTER-357): a row of an equipment table, something written in, or a choice between lists of them. */
export type KitThing = { table: string; row: string; name: string; count: number }
export type KitSlot = KitThing | { choose: string; from: { label: string; things: KitThing[] }[] }
export interface Action {
  needs: string; set: { to: string; formula?: string; text?: Text }[]; roll?: PickRoll
  /** What is added to the equipment, by the name of each row of the pick. */
  kit?: { pick: string; slots: Record<string, KitSlot[]> }
}
/** A die that picks for the player (VTTER-186): it falls in a band, and one row whose `column` is the band's value is chosen. */
export interface PickRoll { pick: string; die: number; column: string; bands: { to: number; value: string }[] }

export interface Total { label: string; help?: string; value: string; max?: string; signed: boolean; note?: Text }
export interface Input { field: string; label: string; help: string; id?: string; own: boolean; wide: boolean; pick: boolean; placeholder?: string }
export interface Section { title: Text; sub?: Text; id?: string; help?: string; helpLabel?: string; blocks: Block[] }
export interface Panel extends Section { label: string; when?: string }

/** The blocks shared code can draw. A GameSet picks from these; a new one is a code change, never a GameSet's. */
export type Block =
  /** With `fold`, it is put away until asked for: the table's docked sheet only (VTTER-312). `sub` says what is in it. */
  | { type: 'group'; fold?: boolean } & Section
  | { type: 'totals'; items: Total[] }
  // To read.
  | { type: 'facts'; fields: string[] }
  | { type: 'quote'; field: string }
  | { type: 'pips'; field: string; label: string; on: string; off: string }
  | { type: 'text'; fields: string[]; quiet: boolean; empty: string }
  /** `rolls` offers a practice roll on each row (VTTER-89), but not on one whose text holds `skip`. */
  | { type: 'table'; field: string; centre: string[]; empty: string; rolls?: { skip?: string } }
  | { type: 'items'; field: string; empty: string; lead?: { title: Text; text: Text } }
  // To read and to fill in.
  | { type: 'line'; items: { label: string; text: Text }[] }
  /** What the row a pick names holds in one column: a list of things with names, or just one (VTTER-186). */
  | { type: 'entries'; pick: string; column: string; title?: Text; when?: string; tag?: string; text: string }
  | { type: 'numbers'; field: string; nameHelp?: string; chip?: Text; left: string; tooHigh?: Text; bonusLabel?: Text; bonusHelp?: string }
  | { type: 'slots'; field: string; count: string; empty: string; next: string; one: string }
  | { type: 'ranks'; field: string; perRow: number; heads: string[] }
  // To fill in.
  | { type: 'inputs'; items: Input[]; action?: { id: string; label: Text } }
  | { type: 'hint'; text: Text; when?: string; left?: string; live: boolean }
  | { type: 'prose'; field: string; label: string; help: string; lines: number }
  | { type: 'action'; id: string; label: Text }
  | { type: 'rows'; field: string; one: string; columns: Record<string, { help?: string; placeholder?: string }>; add?: AddFrom }
  | { type: 'offers'; field: string }
  /** What the character carries and wears (sheet.json `equipment`). `empty` is for reading, `help` for filling in. */
  | { type: 'equipment'; empty: string; help?: string }
  // To play with.
  /** Live values of the character (character.json `live`), each drawn by its type: a tracker, tags, a switch or a pick. */
  | { type: 'live'; properties: string[] }

/** How the columns of an attack are worked out: formulas in order, then what each column says. */
export interface AttackMath { numbers: [string, string][]; set: Record<string, Text> }
/** What the GameSet says about its equipment besides what the API reads (sheet-definition.ts). */
export interface EquipmentRules {
  /** How a row reads in the list to pick from, by table. */
  options: Record<string, Text>
  attacks?: AttackMath & {
    /** Columns a row has instead while a formula holds. The first that holds. */
    swap: { row: string; when: string; with: Record<string, unknown> }[]
    /** The column its properties are shown in. */
    tags?: string
    entries?: AttackMath
  }
}

/** A table a rows field can be filled in from. Its texts read the sheet, the chosen row as `row.column`, and `numbers`. */
export interface AddFrom {
  label: string; button: string; help?: string; rows: Record<string, unknown>[]
  /** How a row reads in the list. */
  option: Text
  /** Formulas worked out in order, each of which may read the ones before it. */
  numbers: [string, string][]
  /** What each column is filled with. A column left out, or with no answer, stays blank. */
  set: Record<string, Text>
}

export interface Layout { identity: Block[]; columns: Panel[][] }
/** A section of the GameSet's rulebook: `anchor` is its address there, `<chapter>` or `<chapter>/<section>`. */
export interface RuleLink { label: Text; anchor: Text }
export interface Topic { title: string; for: boolean; paragraphs: Text[]; math?: Text; rule?: RuleLink }

export interface SheetRules {
  def: SheetDefinition
  points?: PointsGuide
  ranks?: RanksGuide
  follows: Follow[]
  offers: Offer[]
  steps: StepDef[]
  actions: Record<string, Action>
  values: Record<string, unknown>
  /** More columns for a pick's rows, by pick, column and row. */
  columns: Record<string, Record<string, Record<string, unknown>>>
  /** What a list of names does to a numbers field: a step for the first, the next for each repeat. */
  marks?: { field: string; steps: unknown[]; text: string; title: string }
  equipment?: EquipmentRules
  items: Record<string, { tag?: string; text?: string }>
  view: Layout
  edit: Layout
  /** What the docked sheet at the table shows, in order (VTTER-261). Without it, every live value in its own order. */
  play?: Block[]
  help: { for: Text; topics: Record<string, Topic> }
}

const POINT_NAMES = ['left', 'complete', 'bonusChosen', 'tooHigh']
const RANK_NAMES = ['used', 'total', 'left', 'locked']
/** What a text may name besides the sheet's own fields. No pick or choice may take one, or a name would mean two things. */
const PREFIXES = ['max', 'derived', 'levels', 'top', 'count', 'allowed', 'points', 'ranks', 'values']

type Raw = Record<string, any>

/** Reads a GameSet's sheet screen. Throws on anything shared code couldn't draw or work out, so a bad file fails its tests. */
export function readSheetRules(def: SheetDefinition, sheetFile: unknown, screenFile: unknown): SheetRules {
  const where = `${def.gameSet} screen`
  const bad = (message: string): never => { throw new Error(`${where}: ${message}`) }
  if (!isObject(sheetFile) || !isObject(screenFile)) return bad('not an object')
  const guide = (sheetFile.guide ?? {}) as Raw
  const raw = screenFile as Raw
  const values: Raw = raw.values ?? {}
  const columns: SheetRules['columns'] = raw.columns ?? {}
  const topics: Raw = raw.help?.topics ?? {}

  const field = (id: unknown, what: string, ...types: FieldType[]): string => {
    const f = def.fields.find(x => x.id === id)
    if (!f || (types.length && !types.includes(f.type))) bad(`${what} names ${String(id)}, which isn't a ${types.join(' or ') || 'field'}`)
    return id as string
  }
  /** Nothing on the sheet may change what a Game keeps (VTTER-358). */
  const notKept = (id: string, what: string): string => (def.fields.find(f => f.id === id)!.kept === undefined ? id : bad(`${what} changes ${id}, which a Game keeps`))
  const pick = (id: unknown, what: string): string => {
    if (!def.picks.some(p => p.field === id)) bad(`${what} names ${String(id)}, which isn't a pick`)
    return id as string
  }
  const string = (v: unknown, what: string): string => (typeof v === 'string' ? v : bad(`${what} must be text`))
  const list = (v: unknown, what: string): Raw[] => (Array.isArray(v) ? v : bad(`${what} must be a list`))
  const clash = def.fields.find(f => (f.type === 'choice' || def.picks.some(p => p.field === f.id)) && PREFIXES.includes(f.id))
  if (clash || def.fields.some(f => f.id === 'guided')) bad(`a field can't be called ${clash?.id ?? 'guided'}`)

  const offered: string[] = (guide.offers ?? []).map((o: Raw) => o.field)
  const ofType = (id: string, ...types: FieldType[]) => def.fields.some(f => f.id === id && types.includes(f.type))
  /** Can a text or formula on the screen read this name? */
  const known = (name: string): boolean => {
    if (name === 'level' || name === 'guided' || Object.hasOwn(def.constants, name) || ofType(name, 'int', 'flag', 'text', 'choice')) return true
    if (def.fields.some(f => f.type === 'numbers' && f.names.some(n => n.toLowerCase() === name))) return true
    const dot = name.indexOf('.')
    if (dot < 0) return false
    const [head, rest] = [name.slice(0, dot), name.slice(dot + 1)]
    switch (head) {
      case 'max': return Object.hasOwn(def.maxima, rest)
      case 'derived': return Object.hasOwn(def.derived, rest)
      case 'levels': return rest === 'min' || rest === 'max'
      case 'top': return ofType(rest, 'ranks')
      case 'count': return ofType(rest, 'list', 'rows')
      case 'allowed': return offered.includes(rest)
      case 'points': return Boolean(guide.points) && POINT_NAMES.includes(rest)
      case 'ranks': return Boolean(guide.ranks) && RANK_NAMES.includes(rest)
      case 'values': return columnOf(values, rest) !== undefined
    }
    const choice = def.fields.find(f => f.id === head && f.type === 'choice')
    if (choice) return Object.values(choice.optionRows).some(r => columnOf(r, rest) !== undefined)
    const p = def.picks.find(x => x.field === head)
    return Boolean(p) && (rest in p!.defaults || Boolean(columns[head]?.[rest]) || Object.values(p!.rows).some(r => columnOf(r, rest) !== undefined))
  }
  const formula = (v: unknown, what: string): string => {
    const f = string(v, what)
    checkFormula(f, known)
    return f
  }
  const text = (v: unknown, what: string): Text => readText(v, `${where} ${what}`, known)
  const maybe = <T>(v: unknown, read: (v: unknown, what: string) => T, what: string): T | undefined => (v === undefined ? undefined : read(v, what))
  const topic = (v: unknown, what: string): string => (Object.hasOwn(topics, String(v)) ? (v as string) : bad(`${what} has no help topic ${String(v)}`))
  const labelOf = (id: string) => def.fields.find(f => f.id === id)!.label

  // Guided creation.
  let points: PointsGuide | undefined
  if (guide.points) {
    const { buy, cap, bonus } = guide.points as Raw
    if (![buy?.points, buy?.max, buy?.atMax, buy?.low, buy?.atLow, cap].every(Number.isInteger)) bad('points need whole numbers')
    points = { field: field(guide.points.field, 'points', 'numbers'), buy, cap }
    if (bonus) {
      if (!Number.isInteger(bonus.by)) bad('a bonus needs a whole number')
      points.bonus = {
        pick: pick(bonus.pick, 'a bonus'), field: field(bonus.field, 'a bonus', 'choice', 'text'),
        any: string(bonus.any, 'a bonus'), names: string(bonus.names, 'a bonus'), by: bonus.by,
      }
    }
  }
  let ranks: RanksGuide | undefined
  if (guide.ranks) {
    const g = guide.ranks as Raw
    ranks = {
      field: field(g.field, 'ranks', 'ranks'), needs: maybe(g.needs, v => field(v, 'ranks', 'text'), 'ranks'), free: formula(g.free, 'free ranks'),
      given: list(g.given, 'given ranks').map(x => ({ pick: pick(x.pick, 'given ranks'), column: string(x.column, 'given ranks'), total: x.total })),
    }
  }
  const offers = list(guide.offers ?? [], 'offers').map((o): Offer => {
    const id = field(o.field, 'an offer', 'list', 'rows')
    if (ofType(id, 'rows') && !def.fields.find(f => f.id === id)!.columns.some(c => c.id === 'name')) bad(`${id} needs a name column to be offered`)
    const items = o.items ?? (o.lists ? Object.values(o.lists).flat() : [])
    if (!items.every((i: unknown) => isObject(i) && typeof i.name === 'string')) bad(`what ${id} offers needs names`)
    return {
      field: id, pick: pick(o.pick, 'an offer'), column: string(o.column, 'an offer'), allowed: formula(o.allowed, 'an offer'),
      lists: o.lists, items: o.items, always: o.always,
      extra: o.extra && { has: field(o.extra.has, 'an offer', 'list'), item: string(o.extra.item, 'an offer'), add: formula(o.extra.add, 'an offer') },
    }
  })
  const pickRoll = (r: Raw, what: string): PickRoll => {
    const id = pick(r.pick, what)
    const column = string(r.column, what)
    const bands = list(r.bands, what)
    if (!Number.isInteger(r.die) || r.die < 1) bad(`${what} needs a die`)
    // Every number the die can show must lead somewhere.
    if (!bands.every((b, i) => Number.isInteger(b.to) && b.to > (bands[i - 1]?.to ?? 0)) || bands.at(-1)?.to !== r.die) bad(`${what} needs bands that rise to ${r.die}`)
    const rows = Object.values(def.picks.find(p => p.field === id)!.rows)
    for (const b of bands) if (!rows.some(row => columnOf(row, column) === b.value)) bad(`${what} has no ${id} whose ${column} is ${String(b.value)}`)
    return { pick: id, die: r.die, column, bands: bands.map(b => ({ to: b.to, value: b.value })) }
  }
  // What each kit holds, checked against the tables.
  const kit = (a: Raw, what: string): Action['kit'] => {
    const id = pick(a.pick, what)
    const thing = (raw: unknown): KitThing => {
      const t = (isObject(raw) ? raw : bad(`${what} has a bad item`)) as Raw
      const [table, row] = t.item === undefined ? ['', ''] : string(t.item, what).split('/')
      if (table && !carriable(def).some(x => x.id === table && x.rows.some(r => r.id === row))) bad(`${what} gives ${String(t.item)}, which isn't in the equipment`)
      if (!table && !t.name) bad(`${what} gives something with no name`)
      if (t.count !== undefined && !(Number.isInteger(t.count) && t.count > 0)) bad(`${what} gives a bad count`)
      return { table, row, name: t.name === undefined ? '' : string(t.name, what), count: t.count ?? 1 }
    }
    const slot = (raw: Raw): KitSlot => (raw.choose === undefined ? thing(raw) : {
      choose: string(raw.choose, what),
      from: list(raw.from, what).map(o => ({ label: string(o.label, what), things: list(o.items, what).map(thing) })),
    })
    const { rows } = def.picks.find(p => p.field === id)!
    return { pick: id, slots: Object.fromEntries(Object.entries(rows).map(([name, row]) => [name, list(columnOf(row, a.column) ?? [], what).map(slot)])) }
  }
  const actions = Object.fromEntries(Object.entries((sheetFile.actions ?? {}) as Record<string, Raw>).map(([id, a]): [string, Action] => [id, {
    needs: formula(a.needs, `action ${id}`), roll: maybe(a.roll, (v, what) => (isObject(v) ? pickRoll(v, what) : bad(`${what} has a bad roll`)), `action ${id}`),
    set: list(a.set ?? (a.roll ? [] : undefined), `action ${id}`).map(s => ({
      to: notKept(field(s.to, `action ${id}`), `action ${id}`), formula: maybe(s.formula, formula, `action ${id}`), text: maybe(s.text, text, `action ${id}`),
    })),
    ...(a.items && { kit: kit(a.items, `action ${id}`) }),
  }]))
  const action = (id: unknown): string => (Object.hasOwn(actions, String(id)) ? (id as string) : bad(`no action ${String(id)}`))

  // The screen.
  const section = (s: Raw, mode: Mode, what: string): Section => ({
    title: text(s.title, what), sub: maybe(s.sub, text, what), id: s.id, help: maybe(s.help, topic, what), helpLabel: s.helpLabel,
    blocks: list(s.blocks, what).map(b => block(b, mode)),
  })
  const input = (i: Raw): Input => {
    const id = notKept(field(i.field, 'an input', 'text', 'int', 'choice', 'flag'), 'an input')
    return {
      field: id, label: i.label ?? labelOf(id), help: topic(i.help, id), id: i.id, own: i.own === true, wide: i.wide === true,
      pick: i.pick === true, placeholder: i.placeholder,
    }
  }
  /** Texts and formulas that may also read one of these rows as `row.column`, and `numbers` worked out from it. */
  const rowTexts = (a: Raw, rows: Raw[], what: string, extra: string[] = []) => {
    const worked: string[] = []
    const knows = (name: string) => worked.includes(name)
      || (name.startsWith('row.') ? extra.includes(name.slice(4)) || rows.some(r => columnOf(r, name.slice(4)) !== undefined) : known(name))
    const read = (v: unknown) => readText(v, `${where} ${what}`, knows)
    const numbers = Object.entries((a.numbers ?? {}) as Raw).map(([name, f]): [string, string] => {
      if (known(name)) bad(`${what} can't call a number ${name}, which the sheet has`)
      checkFormula(string(f, what), knows)
      worked.push(name)
      return [name, f]
    })
    const filled = (to: string) => {
      const { columns } = def.fields.find(f => f.id === to)!
      return Object.fromEntries(Object.entries((a.set ?? {}) as Raw).map(([id, v]) => {
        if (!columns.some(c => c.id === id)) bad(`${what} fills ${id}, which isn't a column`)
        return [id, read(v)]
      }))
    }
    return { numbers, read, filled }
  }
  const addFrom = (a: Raw, to: string): AddFrom => {
    const what = `the table for ${to}`
    const rows = list(a.rows, what)
    if (!rows.length || !rows.every(isObject)) bad(`${what} needs rows`)
    const { numbers, read, filled } = rowTexts(a, rows, what)
    return { label: string(a.label, what), button: string(a.button, what), help: maybe(a.help, topic, what), rows, numbers, option: read(a.option), set: filled(to) }
  }
  const equipmentRules = (): EquipmentRules | undefined => {
    const e = def.equipment
    if (!e) return undefined
    const raw = sheetFile.equipment as Raw
    const options = Object.fromEntries(e.tables.map(t => {
      const what = `equipment table ${t.id}`
      return [t.id, rowTexts({}, t.rows, what).read(raw.tables.find((x: Raw) => x.id === t.id).option ?? '{row.name}')]
    }))
    if (!e.attacks) return { options }
    const { field: to, table, entries } = e.attacks
    const a = raw.attacks as Raw
    const { rows } = e.tables.find(t => t.id === table)!
    // `held` is the die of the way it is held.
    const math = (x: Raw, from: Raw[], what: string, extra?: string[]): AttackMath => {
      const { numbers, filled } = rowTexts(x, from, what, extra)
      const texts = def.fields.find(f => f.id === to)!.columns.filter(c => c.type === 'text').map(c => c.id)
      for (const id of Object.keys(x.set ?? {})) if (!texts.includes(id)) bad(`${what} fills ${id}, which isn't a text column`)
      return { numbers, set: filled(to) }
    }
    const tags = maybe(a.tags, string, 'attacks')
    if (tags && !def.fields.find(f => f.id === to)!.columns.some(c => c.id === tags && c.type === 'text')) bad(`attacks show properties in ${tags}, which isn't a text column`)
    return {
      options,
      attacks: {
        ...math(a, rows, 'attacks', ['held']), tags,
        swap: list(a.swap ?? [], 'attacks').map(s => {
          if (!rows.some(r => r.id === s.row) || !isObject(s.with)) bad(`attacks swap ${String(s.row)}, which isn't a row`)
          return { row: s.row, when: formula(s.when, 'attacks'), with: s.with }
        }),
        ...(entries && { entries: math(a.entries, Object.values(entries.rows), 'attacks from entries') }),
      },
    }
  }
  type Mode = 'view' | 'edit' | 'play'
  function block(b: Raw, mode: Mode): Block {
    const view = mode === 'view'
    const play = mode === 'play'
    const what = `a ${String(b.type)} block`
    const empty = () => string(b.empty, what)
    switch (b.type) {
      case 'group':
        if (b.fold !== undefined && (!play || typeof b.fold !== 'boolean')) bad(`${what} can only fold in the play layout, with true or false`)
        return { type: 'group', ...(b.fold ? { fold: true } : {}), ...section(b, mode, what) }
      case 'totals': {
        const items = list(b.items, what)
        // At the table a value with a maximum is a live one, and there is no room for a note.
        if (play && items.some(t => t.max !== undefined || t.note !== undefined)) bad(`the play layout can't draw a max or a note in ${what}`)
        return {
          type: 'totals',
          items: items.map(t => ({
            label: string(t.label, what), help: maybe(t.help, topic, what), value: formula(t.value, what), max: maybe(t.max, formula, what),
            signed: t.signed === true, note: maybe(t.note, text, what),
          })),
        }
      }
      case 'numbers': {
        const guided = mode === 'edit' && points?.field === b.field
        if (guided && points!.bonus && (!b.bonusLabel || !b.bonusHelp)) bad(`${what} needs a bonusLabel and bonusHelp`)
        const f = field(b.field, what, 'numbers')
        if (b.nameHelp) for (const n of def.fields.find(x => x.id === f)!.names) topic(`${b.nameHelp}:${n}`, what)
        return {
          type: 'numbers', field: f, nameHelp: b.nameHelp, chip: maybe(b.chip, text, what), left: b.left ?? '',
          tooHigh: maybe(b.tooHigh, text, what), bonusLabel: maybe(b.bonusLabel, text, what), bonusHelp: maybe(b.bonusHelp, topic, what),
        }
      }
    }
    // The table's own blocks, and the attacks. What else is on the sheet is in the full one.
    if (play) {
      if (b.type === 'live') {
        const ids = list(b.properties, what)
        if (!ids.length || !ids.every(p => typeof p === 'string')) bad(`${what} needs the ids of live properties`)
        return { type: 'live', properties: ids as unknown as string[] }
      }
      if (b.type !== 'table') return bad(`the play layout can't draw ${what}`)
    }
    switch (b.type) {
      case 'slots': return {
        type: 'slots', field: field(b.field, what, 'list'), count: formula(b.count, what), empty: b.empty ?? '', next: b.next ?? '', one: b.one ?? labelOf(b.field),
      }
      case 'line': return { type: 'line', items: list(b.items, what).map(i => ({ label: string(i.label, what), text: text(i.text, what) })) }
      case 'entries': {
        const id = pick(b.pick, what)
        const column = string(b.column, what)
        const found = Object.values(def.picks.find(p => p.field === id)!.rows).flatMap(row => columnOf(row, column) ?? [])
        if (!found.length || !found.every(e => isObject(e) && typeof e.name === 'string')) bad(`${what} needs things with names in ${id}'s ${column}`)
        return {
          type: 'entries', pick: id, column, title: maybe(b.title, text, what), when: maybe(b.when, formula, what),
          tag: maybe(b.tag, string, what), text: string(b.text, what),
        }
      }
      case 'ranks': return { type: 'ranks', field: field(b.field, what, 'ranks'), perRow: b.perRow ?? 3, heads: b.heads ?? [labelOf(b.field), ''] }
    }
    if (b.type === 'equipment' && !play) {
      if (!def.equipment) bad('there is no equipment to show')
      return { type: 'equipment', empty: view ? empty() : '', help: maybe(b.help, topic, what) }
    }
    if (view || play) switch (b.type) {
      case 'facts': return { type: 'facts', fields: list(b.fields, what).map(f => field(f, what, 'text', 'int', 'choice')) }
      case 'quote': return { type: 'quote', field: field(b.field, what, 'text') }
      case 'pips': return { type: 'pips', field: field(b.field, what, 'int'), label: string(b.label, what), on: string(b.on, what), off: string(b.off, what) }
      case 'text': return { type: 'text', fields: list(b.fields, what).map(f => field(f, what, 'text')), quiet: b.quiet === true, empty: empty() }
      case 'table': return { type: 'table', field: field(b.field, what, 'rows'), centre: b.centre ?? [], empty: empty(), rolls: b.rolls && { skip: maybe(b.rolls.skip, string, what) } }
      case 'items': return {
        type: 'items', field: field(b.field, what, 'list'), empty: empty(),
        lead: b.lead && { title: text(b.lead.title, what), text: text(b.lead.text, what) },
      }
    }
    else switch (b.type) {
      case 'inputs': return {
        type: 'inputs', items: list(b.items, what).map(input),
        action: b.action && { id: action(b.action.id), label: text(b.action.label, what) },
      }
      case 'hint': return { type: 'hint', text: text(b.text, what), when: maybe(b.when, formula, what), left: maybe(b.left, formula, what), live: b.live === true }
      case 'prose': return { type: 'prose', field: field(b.field, what, 'text'), label: b.label ?? labelOf(b.field), help: topic(b.help, what), lines: b.lines ?? 3 }
      case 'action': return { type: 'action', id: action(b.id), label: text(b.label, what) }
      case 'rows': {
        for (const c of Object.values((b.columns ?? {}) as Record<string, Raw>)) maybe(c.help, topic, what)
        const id = field(b.field, what, 'rows')
        if (b.add && def.equipment?.attacks?.field === id) bad(`${id} are added from the equipment, so they take no table of their own`)
        return { type: 'rows', field: id, one: string(b.one, what), columns: b.columns ?? {}, add: b.add && addFrom(b.add, id) }
      }
      case 'offers': return offered.includes(b.field) ? { type: 'offers', field: b.field } : bad(`nothing is offered for ${String(b.field)}`)
    }
    return bad(`the ${mode} can't draw ${what}`)
  }
  const layout = (mode: Mode): Layout => ({
    identity: list(raw[mode]?.identity, `${mode} identity`).map(b => block(b, mode)),
    columns: list(raw[mode]?.columns, `${mode} columns`).map(c => list(c, `${mode} columns`).map(p => ({
      ...section(p, mode, `panel ${String(p.label)}`), label: string(p.label, 'a panel'), when: maybe(p.when, formula, 'a panel'),
    }))),
  })
  const view = layout('view')
  const edit = layout('edit')
  const play = raw.play === undefined ? undefined : list(raw.play, 'play').map(b => block(b, 'play'))
  // The table is sent each number by its field or its label, so none may stand for two.
  const shown = playBlocks(play ?? [])
  const once = (what: string, names: string[]) => {
    const twice = names.find((n, i) => names.indexOf(n) !== i)
    if (twice !== undefined) bad(`the play layout shows the ${what} ${twice} twice`)
  }
  once('numbers', shown.flatMap(b => (b.type === 'numbers' ? [b.field] : [])))
  once('total', shown.flatMap(b => (b.type === 'totals' ? b.items.map(t => t.label) : [])))
  once('live property', shown.flatMap(b => (b.type === 'live' ? b.properties : [])))
  // Everyone at the table sees it, so it may name nothing that is its player's alone, nor a number worked out from one.
  const kept = new Set(def.fields.filter(f => f.private).flatMap(f => [f.id, ...f.names.map(n => n.toLowerCase())]))
  const open = (name: string): boolean => {
    const [head, id] = name.split('.')
    if (kept.has(head)) return bad(`the play layout shows ${head}, which is private`)
    const worked = head === 'derived' ? def.derived[id] : head === 'max' ? def.maxima[id] : undefined
    if (worked !== undefined) checkFormula(worked, open)
    return true
  }
  for (const b of shown) {
    if (b.type === 'numbers' || b.type === 'table') open(b.field)
    if (b.type === 'totals') for (const t of b.items) checkFormula(t.value, open)
  }

  // A step takes the player to the part of the editor that carries its id.
  const places: unknown[] = []
  const place = (s: { id?: string; blocks?: Block[] }) => {
    places.push(s.id)
    for (const b of s.blocks ?? []) {
      if (b.type === 'group') place(b)
      if (b.type === 'inputs') for (const i of b.items) places.push(i.id)
    }
  }
  place({ blocks: edit.identity })
  edit.columns.flat().forEach(place)
  const steps = list(guide.steps ?? [], 'steps').map((s): StepDef => {
    if (!places.includes(s.id)) bad(`step ${String(s.id)} is nowhere in the editor`)
    return { id: s.id, title: string(s.title, 'a step'), summary: text(s.summary, `step ${s.id}`), done: formula(s.done, `step ${s.id}`) }
  })

  const marks = raw.marks as SheetRules['marks']
  if (marks) {
    field(marks.field, 'marks', 'list')
    if (!list(marks.steps, 'marks').length) bad('marks need steps')
  }
  for (const id of ['name', 'level']) topic(id, 'the header')
  return {
    def, points, ranks, offers, actions, steps, values, columns, marks, view, edit, play, equipment: equipmentRules(),
    follows: list(guide.follows ?? [], 'follows').map(f => ({ pick: pick(f.pick, 'follows'), to: field(f.to, 'follows', 'text'), text: text(f.text, 'follows') })),
    items: raw.items ?? {},
    help: {
      for: text(raw.help?.for ?? [], 'help'),
      topics: Object.fromEntries(Object.entries(topics).map(([id, t]: [string, Raw]): [string, Topic] => [id, {
        title: string(t.title, `help ${id}`), for: t.for === true, paragraphs: list(t.paragraphs, `help ${id}`).map(p => text(p, `help ${id}`)),
        math: maybe(t.math, text, `help ${id}`), rule: maybe(t.rule, (r, what) => ({ label: text((r as Raw).label, what), anchor: text((r as Raw).anchor, what) }), `help ${id}`),
      }])),
    },
  }
}

/** A play layout's blocks with its groups opened up. */
export const playBlocks = (blocks: Block[]): Block[] => blocks.flatMap(b => (b.type === 'group' ? playBlocks(b.blocks) : [b]))

export const fieldOf = (rules: SheetRules, id: string): SheetField => rules.def.fields.find(f => f.id === id)!

/** Every shipped GameSet with a sheet and a screen for it (through data/gamesets/shipped.json). */
const RULES = new Map<string, SheetRules>(
  Object.entries(shipped.gameSets as Record<string, { sheet?: unknown; screen?: unknown }>)
    .filter(([, g]) => g.sheet && g.screen)
    .map(([id, g]) => [id, readSheetRules(sheetDefinition(id), g.sheet, g.screen)]),
)

export const findSheetRules = (gameSet: string) => RULES.get(gameSet)

export function sheetRules(gameSet: string = DEFAULT_GAME_SET): SheetRules {
  const rules = RULES.get(gameSet)
  if (!rules) throw new Error(`No character sheet screen for GameSet "${gameSet}"`)
  return rules
}

/** Adds a GameSet's screen for a test, and returns the way to take it out again. */
export function registerSheetRules(gameSet: string, sheetFile: unknown, screenFile: unknown): () => void {
  RULES.set(gameSet, readSheetRules(readSheetDefinition(gameSet, sheetFile), sheetFile, screenFile))
  return () => { RULES.delete(gameSet) }
}
