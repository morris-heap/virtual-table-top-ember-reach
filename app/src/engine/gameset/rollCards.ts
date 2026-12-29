// The rolls of a fight as cards (VTTER-333): the dice of one roll and what its rules say came of it, read from the fight's
// log. A `note` step with a `degree` is a roll's result; the word and colour for it are the GameSet's (combat.json
// `labels.degrees`). Pure, and nothing here names any one game.
import type { CombatDef } from '../../../../tools/importer/src/gameset/combat.ts'
import type { CardDice, RollCard } from '../rollCard.ts'
import type { LogEntry } from './types.ts'

type RollEntry = Extract<LogEntry, { kind: 'roll' }>
type ActionEntry = Extract<LogEntry, { kind: 'action' }>

/** A card, and the places in the log it was made from. */
export interface FightCard { card: RollCard; rolls: number[]; from: number[] }

export interface CardWords {
  labels: Pick<CombatDef['labels'], 'degrees' | 'target' | 'dice'>
  name: (id: string) => string
  /** An id in the GameSet as people read it. */
  label: (id: string) => string
  /** What an action is called. */
  actionName: (id: string) => string
  /** What a character calls their own line of the sheet. */
  lineName: (row: string) => string | undefined
}

/** An Entity a note names, as the engine logs it: whoever reads the log knows its name. */
const NAMED = /\{@([^{}]+)\}/g
export const noteText = (text: string, name: (id: string) => string) => text.replace(NAMED, (_, id: string) => name(id))

/** What ends a roll: nothing after one of these belongs to it. */
const ENDS: LogEntry['kind'][] = ['round', 'draw', 'card', 'combo', 'passed', 'turn', 'action', 'over', 'undone']

/**
 * The cards in these log entries, oldest first. `sees` says which rolls the reader may see: a card is left out with its first
 * roll. Dice rolled after a check by the same roller are its own, and so are the notes on them.
 */
export function rollCards(log: readonly LogEntry[], words: CardWords, sees: (roll: RollEntry) => boolean): FightCard[] {
  const { labels, name, label, actionName, lineName } = words
  const out: (FightCard & { seen: boolean })[] = []
  let action: { entry: ActionEntry; at: number } | undefined
  let open: { made: (typeof out)[number]; first: RollEntry; settled: boolean } | undefined

  const what = (r: RollEntry) => {
    if (!action) return r.check === undefined ? 'Dice' : label(r.check)
    const { entity, action: id, row, target } = action.entry
    const line = row === undefined ? undefined : lineName(row)
    // Rolled in answer to someone else's action.
    if (entity !== r.entity) return `${r.check === undefined ? 'Dice' : label(r.check)} against ${name(entity)}`
    return `${actionName(id)}${line ? ` (${line})` : ''}${target === undefined || target === entity ? '' : ` → ${name(target)}`}`
  }
  const dieOf = (r: RollEntry): CardDice => {
    const look = r.look === undefined ? undefined : labels.dice?.[r.look]?.name
    return { sides: r.sides!, faces: [...r.dice], ...(look === undefined ? {} : { name: look }) }
  }

  log.forEach((entry, at) => {
    if (ENDS.includes(entry.kind)) {
      open = undefined
      action = entry.kind === 'action' ? { entry, at } : undefined
      return
    }
    if (entry.kind === 'roll' && entry.sides !== undefined) {
      const again = open && !open.settled && entry.check !== undefined && open.first.check === entry.check && open.first.entity === entry.entity
      const joins = open && open.first.entity === entry.entity && entry.check === undefined
      if (open && (joins || again)) {
        const { made } = open
        made.rolls.push(at)
        made.from.push(at)
        const { card } = made
        if (again) {
          // Rolled again: this one counts.
          open.first = entry
          Object.assign(card, { dice: [dieOf(entry), ...card.dice.slice(1)], added: entry.add ? [{ label: 'bonus', value: entry.add }] : [], total: entry.total, more: [...card.more ?? [], card.dice[0]!] })
        } else if (entry.look !== undefined && !open.settled) card.dice.push(dieOf(entry))
        else card.more = [...card.more ?? [], dieOf(entry)]
        return
      }
      const made = {
        seen: sees(entry), rolls: [at], from: [at, ...(action && action.entry.entity === entry.entity ? [action.at] : [])],
        card: {
          who: entry.by === 'gm' ? 'The GM' : name(entry.entity), what: what(entry), dice: [dieOf(entry)],
          added: entry.add ? [{ label: 'bonus', value: entry.add }] : [], total: entry.total,
        } as RollCard,
      }
      out.push(made)
      open = { made, first: entry, settled: false }
      return
    }
    if (entry.kind !== 'note' || !open || open.first.entity !== entry.entity) return
    const { made, first } = open
    const { card } = made
    const text = noteText(entry.text, name)
    made.from.push(at)
    const sums = entry.sum ? [entry.sum] : []
    // The sum shows these dice, so they aren't shown again.
    for (const { dice } of entry.sum?.parts ?? []) {
      const i = dice ? card.more?.findIndex(d => d.sides === dice.sides && String(d.faces) === String(dice.faces)) ?? -1 : -1
      if (i >= 0) card.more = card.more!.filter((_, j) => j !== i)
    }
    if (entry.degree === undefined) {
      // More about the last result.
      const last = card.results?.at(-1)
      if (last) {
        last.text = [last.text, text].filter(Boolean).join(' ')
        if (sums.length) last.sums = [...last.sums ?? [], ...sums]
      } else card.results = [{ text, ...(sums.length ? { sums } : {}), open: true }]
      return
    }
    const degree = labels.degrees?.find(d => d.id === entry.degree)
    const against = entry.against ?? first.against
    if (!open.settled && entry.margin !== undefined && against !== undefined) {
      // What was added or taken away after the check's own die.
      const swing = entry.margin + against - first.total
      card.total = first.total + swing
      if (swing < 0) card.dice = card.dice.map((d, i) => (i ? { ...d, minus: true as const } : d))
    }
    open.settled = true
    card.results = [...card.results ?? [], {
      ...(degree ? { degree: degree.label, tone: degree.tone } : {}),
      ...(text ? { text } : {}),
      ...(sums.length ? { sums } : {}),
      ...(against === undefined ? {} : { target: { name: labels.target ?? 'Target', value: against } }),
      open: true, ...(entry.open ? { targetOpen: true as const } : {}),
    }]
  })
  for (const { card } of out) if (!card.more?.length) delete card.more
  return out.filter(c => c.seen).map(({ card, rolls, from }) => ({ card, rolls, from }))
}
