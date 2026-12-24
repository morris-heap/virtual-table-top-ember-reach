// What a member is sent of a roll (VTTER-333).
import { describe, expect, it } from 'vitest'
import { cardView, type RollCard } from './rollCard.ts'

const card = (over: object = {}): RollCard => ({
  who: 'Ash', what: 'Row', dice: [{ sides: 12, faces: [7] }], added: [{ label: 'Hull', value: 2 }], total: 9,
  results: [{ degree: 'It holds', tone: 'success', text: 'You stay afloat.', label: 'Reef', target: { name: 'Threat', value: 6 }, ...over }],
})

describe('cardView', () => {
  it.each([
    ['nothing of a result that isn\'t open', {}, undefined, 'all'],
    ['the word without the target', { open: true }, { degree: 'It holds', tone: 'success', text: 'You stay afloat.' }, 'target'],
    ['the target where it is open too', { open: true, targetOpen: true }, { degree: 'It holds', tone: 'success', text: 'You stay afloat.', target: { name: 'Threat', value: 6 } }, undefined],
    ['nothing for a target alone', { targetOpen: true }, undefined, 'all'],
  ])('gives a player %s, and the GM all of it with what only they see', (_name, over, player, only) => {
    expect(cardView(card(over), false).results).toEqual(player && [player])
    expect(cardView(card(over), true).results).toEqual([{ degree: 'It holds', tone: 'success', text: 'You stay afloat.', label: 'Reef', target: { name: 'Threat', value: 6 }, ...(only ? { only } : {}) }])
  })

  it('sends a sum only with a result that is open, and no more of it than it knows', () => {
    const sums = [{ name: 'Splinters', total: 2, by: 'sub-1', parts: [{ op: 'add', value: 2, by: 'sub-1', dice: { sides: 6, faces: [2], by: 'sub-1' } }] }]
    expect(cardView(card({ sums }), false)).not.toHaveProperty('results')
    expect(cardView(card({ sums, open: true }), false).results![0].sums).toEqual([{ name: 'Splinters', total: 2, parts: [{ op: 'add', value: 2, dice: { sides: 6, faces: [2] } }] }])
  })

  it('copies only what it knows, so nothing else stored on a card gets out', () => {
    const stored = { ...card({ open: true, by: 'sub-1' }), by: 'sub-1', dice: [{ sides: 12, faces: [7], by: 'sub-1' }] } as unknown as RollCard
    for (const gm of [true, false]) expect(JSON.stringify(cardView(stored, gm))).not.toMatch(/sub-1|"open"/)
  })
})
