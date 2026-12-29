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
    ['a pot that isn’t there', (g) => { g.tokens.pot = 'doom' }, /no table count or tokens/],
    ['a property with other colours', (g) => { g.character.live.properties[0].colours.pop() }, /colours aren't these/],
    ['a cap the sheet lacks', (g) => { g.sheet.maxima = {} as never }, /no maximum "favourCap"/],
    ['a roller that gives what isn’t there', (g) => { g.roller.check.degrees[0].gives = 'iron' }, /gives: no gain/],
    ['a roller bet on what can’t be bet', (g) => { Object.assign(g.roller.bets.colours, { jade: {} }) }, /can't be bet/],
  ])('refuses %s', (_, change, message) => {
    expect(problems(change)).toEqual(expect.arrayContaining([expect.stringMatching(message)]))
  })

  /** What each token's menu does (VTTER-374). */
  const withMenu = (g: Made) => {
    const t = g.tokens as unknown as { spend: { heading?: string; items: Record<string, unknown>[] }; bet: Record<string, unknown> & { colours: Record<string, Record<string, unknown>> }; allIn: Record<string, unknown> }
    Object.assign(g, { actions: { lend: {}, dare: {}, everything: {} } })
    Object.assign(t.spend, { heading: 'Call it in to' })
    Object.assign(t.spend.items[0]!, { action: 'lend', away: 'Not out here' })
    t.spend.items.push({ id: 'later', cost: 1, effect: 'Someone owes you', hint: 'You are asked' })
    Object.assign(t.bet, { heading: 'Wager it on', none: 'Never', away: 'Not out here' })
    Object.assign(t.bet.colours.brass!, { action: 'dare', also: [{ action: 'dare', label: 'For a friend' }] })
    Object.assign(t.allIn, { action: 'everything' })
    t.spend.items.push({ id: 'shed', cost: 1, effect: 'Use the shed', action: 'lend', byTable: true })
    return t
  }

  it('takes the words and actions of what each token does', () => {
    expect(problems((g) => { withMenu(g) })).toEqual([])
  })

  it.each<[string, (t: ReturnType<typeof withMenu>) => void, RegExp]>([
    ['a use whose action isn’t there', (t) => { t.spend.items[0]!.action = 'flee' }, /spend\.items\.0\.action: no action "flee"/],
    ['a bet whose action isn’t there', (t) => { t.bet.colours.brass!.action = 'flee' }, /bet\.colours\.brass\.action: no action "flee"/],
    ['a way to bet with no label', (t) => { t.bet.colours.brass!.also = [{ action: 'dare' }] }, /also\.0\.label/],
    ['a reason for a use with no action', (t) => { t.spend.items[1]!.away = 'No' }, /needs an action/],
    ['a use both barred and left to the table', (t) => { t.spend.items[2]!.away = 'No' }, /not both/],
  ])('refuses %s', (_, change, message) => {
    expect(problems((g) => change(withMenu(g)))).toEqual(expect.arrayContaining([expect.stringMatching(message)]))
  })

  /** The pot as tokens, with rules for what it draws, gains and pays. */
  const potOfTokens = (g: Made) => {
    g.character.table.properties[0] = { id: 'trouble', label: 'Trouble', type: 'tokens', colours: [{ id: 'brass' }, { id: 'jade' }] } as never
    Object.assign(g.tokens, {
      potRules: { draw: { of: 'players', per: 3, label: 'Brew' }, gain: [{ colour: 'jade', label: 'Worse' }], spend: { label: 'Stir', items: [{ id: 'storm', colour: 'brass', label: 'A storm' }] } },
      award: { label: 'Gift', potLabel: 'Their gift' },
      crewAllIn: { label: 'Together', min: 2, text: 'All of it', results: { won: 'yes', lost: 'no' } },
    })
  }
  const rulesOf = (g: Made) => (g.tokens as unknown as { potRules: { draw: { of: string; per: number }; gain: { colour: string }[]; spend: { items: { colour: string }[] } } }).potRules

  it('passes a pot of tokens, and no pot at all', () => {
    expect(problems(potOfTokens)).toEqual([])
    expect(problems((g) => {
      const { tokens } = g as unknown as { tokens: Record<string, unknown> }
      for (const key of ['pot', 'gamble', 'loot']) delete tokens[key]
    })).toEqual([])
  })

  it.each<[string, (g: Made) => void, RegExp]>([
    ['a pot with other colours', (g) => { (g.character.table.properties[0] as unknown as { colours: unknown[] }).colours.pop() }, /pot's colours aren't these/],
    ['a pot that holds some apart', (g) => { Object.assign(g.character.table.properties[0]!, { apart: { id: 'seal' } }) }, /leave out its "apart"/],
    ['a draw for every zero', (g) => { rulesOf(g).draw.per = 0 }, /draw\.per/],
    ['a draw that counts something else', (g) => { rulesOf(g).draw.of = 'dragons' }, /draw\.of/],
    ['a gain of a colour it hasn’t got', (g) => { rulesOf(g).gain[0]!.colour = 'iron' }, /no colour "iron"/],
    ['a price of a colour it hasn’t got', (g) => { rulesOf(g).spend.items[0]!.colour = 'iron' }, /no colour "iron"/],
    ['those rules for a pot that is a number', (g) => { g.character.table.properties[0] = { id: 'trouble', label: 'Trouble', type: 'count' } }, /needs a pot that holds tokens/],
    ['gambles with no pot', (g) => { delete (g.tokens as { pot?: string }).pot }, /gamble: needs a pot/],
    ['a crew’s stake of nothing', (g) => { Object.assign((g.tokens as unknown as { crewAllIn: object }).crewAllIn, { min: 0 }) }, /crewAllIn\.min/],
  ])('refuses %s', (_, change, message) => {
    expect(problems((g) => { potOfTokens(g); change(g) })).toEqual(expect.arrayContaining([expect.stringMatching(message)]))
  })

  it.each(Object.entries(shipped.gameSets as Record<string, { tokens?: unknown }>).filter(([, g]) => g.tokens))(
    'passes the shipped GameSet %s', (_, set) => {
      const found: string[] = []
      checkTokens(set.tokens, set as object, (at, message) => found.push(`${at}: ${message}`))
      expect(found).toEqual([])
    })
})
