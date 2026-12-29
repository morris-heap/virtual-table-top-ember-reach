// A fight's rolls as cards (VTTER-333), for a made-up game: its own degrees, or none.
import { describe, expect, it } from 'vitest'
import { type CardWords, noteText, rollCards } from './rollCards.ts'
import type { LogEntry } from './types.ts'

const NAMES: Record<string, string> = { gull: 'The Gull', reef: 'The Reef', wreck: 'A Wreck' }
const words = (degrees: CardWords['labels']['degrees'] = [{ id: 'holds', label: 'It holds', tone: 'success' }, { id: 'breaks', label: 'It breaks', tone: 'failure' }]): CardWords => ({
  labels: { degrees, target: 'Threat', dice: { up: { name: 'Lift', body: '#000000', number: '#ffffff' } } },
  name: id => NAMES[id] ?? id, label: id => id.toUpperCase(), actionName: id => id.toUpperCase(), lineName: row => (row === 'oar' ? 'Oar' : undefined),
})
const all = () => true
const act = (over: object = {}) => ({ kind: 'action', entity: 'gull', action: 'ram', target: 'reef', ...over }) as LogEntry
const roll = (over: object = {}) => ({ kind: 'roll', entity: 'gull', check: 'steer', sides: 12, dice: [7], add: 2, total: 9, against: 8, margin: 1, ...over }) as LogEntry
const extra = (over: object = {}) => roll({ check: undefined, against: undefined, margin: undefined, sides: 6, dice: [4], add: 0, total: 4, ...over })
const note = (over: object = {}) => ({ kind: 'note', entity: 'gull', text: '', ...over }) as LogEntry
const cards = (log: LogEntry[], w = words(), sees: Parameters<typeof rollCards>[2] = all) => rollCards(log, w, sees)

describe('noteText', () => {
  it('puts names where the engine left whoever was named', () => expect(noteText('{@gull} rams {@reef}.', id => NAMES[id])).toBe('The Gull rams The Reef.'))
})

describe('rollCards', () => {
  it('says how a roll came out, what of it, and what was rolled', () => {
    const [{ card, rolls, from }] = cards([act({ row: 'oar' }), roll(), extra(), note({ degree: 'holds', margin: 1, text: '4 to {@reef}.' })])
    expect(card).toEqual({
      who: 'The Gull', what: 'RAM (Oar) → The Reef', dice: [{ sides: 12, faces: [7] }], added: [{ label: 'bonus', value: 2 }], total: 9, more: [{ sides: 6, faces: [4] }],
      results: [{ degree: 'It holds', tone: 'success', text: '4 to The Reef.', target: { name: 'Threat', value: 8 }, open: true }],
    })
    expect([rolls, from]).toEqual([[1, 2], [1, 0, 2, 3]])
  })

  it.each([['added', 5, 13, undefined], ['taken away', -3, 5, true]])('counts a die that was %s in the total', (_name, margin, total, minus) => {
    // 9 against 8: the die moves the margin from 1.
    const [{ card }] = cards([act(), roll(), extra({ look: 'up', dice: [4] }), note({ degree: 'holds', margin })])
    expect(card.total).toBe(total)
    expect(card.dice).toEqual([{ sides: 12, faces: [7] }, { sides: 6, faces: [4], name: 'Lift', ...(minus ? { minus } : {}) }])
  })

  it('has one result for each it was rolled against', () => {
    const [{ card }] = cards([act(), roll(), note({ degree: 'holds', margin: 1 }), note({ degree: 'breaks', margin: -3, against: 12, text: 'Past {@wreck}.' })])
    expect(card.results!.map(r => [r.degree, r.target!.value])).toEqual([['It holds', 8], ['It breaks', 12]])
    expect(card.total).toBe(9)
  })

  it('counts the last of a roll made again, and adds a note with no word to the result before it', () => {
    const [{ card }, ...more] = cards([act(), roll({ dice: [2], total: 4 }), roll(), note({ degree: 'holds', margin: 1, text: 'Through.' }), note({ text: 'Barely.' })])
    expect(more).toEqual([])
    expect([card.total, card.dice[0].faces, card.more]).toEqual([9, [7], [{ sides: 12, faces: [2] }]])
    expect(card.results).toHaveLength(1)
    expect(card.results![0].text).toBe('Through. Barely.')
  })

  it('puts a sum with the result it is about, and shows its dice there alone', () => {
    const sum = { name: 'Splinters', total: 6, parts: [{ op: 'add' as const, value: 4, dice: { sides: 6, faces: [4] } }, { op: 'add' as const, value: 2, label: 'Hull' }] }
    const [{ card }] = cards([act(), roll(), extra(), extra({ dice: [1], total: 1 }), note({ degree: 'holds', margin: 1, text: 'Through.' }), note({ sum })])
    expect(card.results).toHaveLength(1)
    expect(card.results![0]).toMatchObject({ text: 'Through.', sums: [sum] })
    expect(card.more).toEqual([{ sides: 6, faces: [1] }])
  })

  it('starts another card for the next action, and for whoever rolls in answer', () => {
    const made = cards([act(), roll(), roll({ entity: 'reef' }), act({ action: 'drift', target: undefined }), roll()])
    expect(made.map(c => [c.card.who, c.card.what])).toEqual([['The Gull', 'RAM → The Reef'], ['The Reef', 'STEER against The Gull'], ['The Gull', 'DRIFT']])
  })

  it('leaves out a roll the reader may not see, with what came of it', () => {
    const log = [act(), roll({ by: 'gm' }), note({ degree: 'holds', margin: 1 }), act(), roll()]
    expect(cards(log, words(), r => r.by !== 'gm').map(c => c.card.results)).toEqual([undefined])
    expect(cards(log)[0].card.who).toBe('The GM')
  })

  it('opens the target only where the roll\'s own result says so', () => {
    const results = cards([act(), roll(), note({ degree: 'holds', margin: 1 }), act(), roll(), note({ degree: 'holds', margin: 1, open: true })]).map(c => c.card.results![0].targetOpen)
    expect(results).toEqual([undefined, true])
  })

  it('shows the total and the text alone in a game with no words for it', () => {
    const [{ card }] = cards([act(), roll(), note({ degree: 'holds', margin: 1, text: 'Through.' })], words([]))
    expect(card).toMatchObject({ total: 9, results: [{ text: 'Through.' }] })
    expect(card.results![0]).not.toHaveProperty('degree')
    expect(cards([act(), roll()], words(undefined))[0].card).not.toHaveProperty('results')
  })
})
