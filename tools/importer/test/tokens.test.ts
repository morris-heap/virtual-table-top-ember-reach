// The check of a GameSet's tokens.json (VTTER-217): a made-up GameSet, and every shipped one that has tokens.
import { describe, expect, it } from 'vitest'
import shipped from '../../../data/gamesets/shipped.json' with { type: 'json' }
import { checkTokens } from '../src/gameset/tokens.ts'
import { madeUp } from './tokens-fixture.ts'

type Made = ReturnType<typeof madeUp>
const problems = (change: (g: Made) => void = () => {}) => {
  const g = madeUp()
  change(g)
  const found: string[] = []
  checkTokens(g.tokens, g, (at, message) => found.push(`${at}: ${message}`))
  return found
}

describe('checkTokens', () => {
  it('passes a made-up GameSet', () => {
    expect(problems()).toEqual([])
  })

  it.each<[string, (g: Made) => void, RegExp]>([
    ['a colour worth nothing', (g) => { g.tokens.colours[0].worth = 0 }, /colours\.0\.worth/],
    ['a tint that isn’t a colour', (g) => { g.tokens.colours[1].tint!.text = 'url(x)' }, /#hex/],
    ['a bag with a colour it hasn’t got', (g) => { Object.assign(g.tokens.bag, { iron: 1 }) }, /unknown key "iron"/],
    ['a gain of a colour it hasn’t got', (g) => { g.tokens.gain[0].colour = 'iron' }, /no colour "iron"/],
    ['a gain on a property that isn’t a live list or count', (g) => { Object.assign(g.tokens, { onGain: [{ property: 'debts', colour: g.tokens.colours[0].id, label: 'A debt' }] }) }, /no live count, list or set "debts"/],
    ['a gain by itself of a colour it hasn’t got', (g) => { Object.assign(g.tokens, { onGain: [{ property: 'debts', colour: 'iron', label: 'A debt' }] }) }, /onGain\.0\.colour/],
    ['a spend that costs nothing', (g) => { g.tokens.spend.items[0].cost = 0 }, /cost/],
    ['a bet result with no word', (g) => { g.tokens.bet.results.rode = '' }, /bet\.results\.rode/],
    ['a menu with nothing held apart', (g) => { g.tokens.menu.items.push({ id: 'a', label: 'A', text: 'a' }) }, /held apart/],
    ['a property that isn’t there', (g) => { g.tokens.property = 'debts' }, /no live tokens property/],
    ['a pot that isn’t there', (g) => { g.tokens.pot = 'doom' }, /no table count/],
    ['a property with other colours', (g) => { g.character.live.properties[0].colours.pop() }, /colours aren't these/],
    ['a cap the sheet lacks', (g) => { g.sheet.maxima = {} as never }, /no maximum "favourCap"/],
    ['a roller that gives what isn’t there', (g) => { g.roller.check.degrees[0].gives = 'iron' }, /gives: no colour/],
    ['a roller bet on what can’t be bet', (g) => { Object.assign(g.roller.bets.colours, { jade: {} }) }, /can't be bet/],
  ])('refuses %s', (_, change, message) => {
    expect(problems(change)).toEqual(expect.arrayContaining([expect.stringMatching(message)]))
  })

  it.each(Object.entries(shipped.gameSets as Record<string, { tokens?: unknown }>).filter(([, g]) => g.tokens))(
    'passes the shipped GameSet %s', (_, set) => {
      const found: string[] = []
      checkTokens(set.tokens, set as object, (at, message) => found.push(`${at}: ${message}`))
      expect(found).toEqual([])
    })
})
