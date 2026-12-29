/**
 * A GameSet's tokens.json (VTTER-217): the tokens a character holds, the bag they come from, and what can be done with
 * them. `npm run gameset -- check` holds every GameSet's file to this, and api/src/tokens.ts imports it, so the app
 * refuses exactly what CI refuses. It reads the file with its pointers already read. Nothing here names any one game.
 */
type Obj = Record<string, unknown>
type Say = (at: string, message: string) => void
const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

export interface TokensContext {
  /** The GameSet's character.json, pointers read. */
  character?: unknown
  /** Its sheet.json and roller.json, where it has them. */
  sheet?: unknown
  roller?: unknown
  /** The version's actions by id, where the GameSet has a version: what a token does is one of them. */
  actions?: Obj
}

export function checkTokens(file: unknown, context: TokensContext, say: Say): void {
  if (!isObject(file)) return say('', 'is an object')
  const keys = (at: string, o: Obj, allowed: string[]) => {
    for (const k of Object.keys(o)) if (!k.startsWith('$') && !allowed.includes(k)) say(at, `unknown key "${k}"`)
  }
  const object = (v: unknown, at: string, allowed: string[]): Obj => {
    if (!isObject(v)) { say(at, 'is an object'); return {} }
    keys(at, v, allowed)
    return v
  }
  const list = (v: unknown, at: string): unknown[] => (Array.isArray(v) ? v : (say(at, 'is a list'), []))
  const text = (v: unknown, at: string) => { if (typeof v !== 'string' || !v) say(at, 'is text') }
  const whole = (v: unknown, at: string, least = 0) => {
    if (!Number.isInteger(v) || (v as number) < least) say(at, `is a whole number, ${least} or more`)
  }
  const words = (v: unknown, at: string, names: string[]) => {
    const o = object(v, at, names)
    for (const n of names) text(o[n], `${at}.${n}`)
  }
  const tint = (v: unknown, at: string) => {
    if (v === undefined) return
    const o = object(v, at, ['background', 'text'])
    for (const k of ['background', 'text']) if (!/^#[0-9a-f]{3,8}$/i.test(String(o[k]))) say(`${at}.${k}`, 'is a #hex colour')
  }
  /** What applies a use of a token (VTTER-374): an action of the version, or words where it can't be used. */
  const USE = ['action', 'hint', 'away', 'byTable']
  const action = (v: unknown, at: string) => {
    text(v, at)
    if (context.actions && !Object.hasOwn(context.actions, String(v))) say(at, `no action "${String(v)}" in the version`)
  }
  const use = (o: Obj, at: string) => {
    if (o.action !== undefined) action(o.action, `${at}.action`)
    for (const k of ['hint', 'away']) if (o[k] !== undefined) text(o[k], `${at}.${k}`)
    if (o.byTable !== undefined && o.byTable !== true) say(`${at}.byTable`, 'is true, or left out')
    if (o.action === undefined && (o.away !== undefined || o.byTable !== undefined)) say(at, 'needs an action to have an "away" or a "byTable"')
    if (o.away !== undefined && o.byTable !== undefined) say(at, 'has an "away" or a "byTable", not both')
  }
  const unique = (ids: unknown[], at: string) => { if (new Set(ids).size !== ids.length) say(at, 'an id is listed twice') }

  keys('', file, ['property', 'pot', 'colours', 'apart', 'bag', 'sessionDraw', 'cap', 'gain', 'onGain', 'spend', 'bet', 'allIn', 'gamble', 'menu', 'villainMenu', 'loot', 'session',
    'potRules', 'award', 'crewAllIn', 'total'])

  const colours = list(file.colours, 'colours').map((v, n) => {
    const c = object(v, `colours.${n}`, ['id', 'label', 'worth', 'tint'])
    text(c.id, `colours.${n}.id`)
    text(c.label, `colours.${n}.label`)
    whole(c.worth, `colours.${n}.worth`, 1)
    tint(c.tint, `colours.${n}.tint`)
    return String(c.id)
  })
  if (!colours.length) say('colours', 'needs at least one')
  let apart: string | undefined
  if (file.apart !== undefined) {
    const a = object(file.apart, 'apart', ['id', 'label', 'tableTotal', 'tint'])
    text(a.id, 'apart.id')
    text(a.label, 'apart.label')
    whole(a.tableTotal, 'apart.tableTotal', 1)
    tint(a.tint, 'apart.tint')
    apart = String(a.id)
  }
  const all = apart === undefined ? colours : [...colours, apart]
  unique(all, 'colours')
  const colour = (v: unknown, at: string, from = colours) => { if (!from.includes(v as string)) say(at, `no colour "${String(v)}"`) }

  const bag = object(file.bag, 'bag', colours)
  for (const c of colours) whole(bag[c], `bag.${c}`)
  whole(file.sessionDraw, 'sessionDraw')
  const cap = object(file.cap, 'cap', ['base', 'perLevel', 'levels'])
  whole(cap.base, 'cap.base')
  whole(cap.perLevel, 'cap.perLevel')
  const levels = object(cap.levels, 'cap.levels', ['min', 'max'])
  whole(levels.min, 'cap.levels.min')
  whole(levels.max, 'cap.levels.max', Number(levels.min) || 0)

  // A gain is one token of a colour, or, with no colour, `count` tokens drawn at random. Its id is its colour's where it has none.
  const gains = (v: unknown, at: string): string[] => {
    const ids = list(v, at).map((x, n) => {
      const g = object(x, `${at}.${n}`, ['id', 'colour', 'count', 'label'])
      if (g.id !== undefined || g.colour === undefined) text(g.id, `${at}.${n}.id`)
      if (g.colour !== undefined) colour(g.colour, `${at}.${n}.colour`)
      if (g.count !== undefined) {
        whole(g.count, `${at}.${n}.count`, 1)
        if (g.colour !== undefined) say(`${at}.${n}.count`, 'is for tokens drawn at random: leave out the colour')
      }
      text(g.label, `${at}.${n}.label`)
      return String(g.id ?? g.colour)
    })
    unique(ids, at)
    return ids
  }
  const gained = gains(file.gain, 'gain')
  if (file.total !== undefined) words(file.total, 'total', ['label'])
  const onGain = file.onGain === undefined ? [] : list(file.onGain, 'onGain').map((v, n) => {
    const g = object(v, `onGain.${n}`, ['property', 'colour', 'label'])
    text(g.property, `onGain.${n}.property`)
    colour(g.colour, `onGain.${n}.colour`)
    text(g.label, `onGain.${n}.label`)
    return g.property
  })
  unique(onGain, 'onGain')
  const spend = object(file.spend, 'spend', ['label', 'heading', 'items'])
  text(spend.label, 'spend.label')
  if (spend.heading !== undefined) text(spend.heading, 'spend.heading')
  unique(list(spend.items, 'spend.items').map((v, n) => {
    const s = object(v, `spend.items.${n}`, ['id', 'cost', 'colour', 'effect', ...USE])
    use(s, `spend.items.${n}`)
    text(s.id, `spend.items.${n}.id`)
    // A price is a worth to add up, or one token of a colour or a dearer one.
    if ((s.cost === undefined) === (s.colour === undefined)) say(`spend.items.${n}`, 'has a cost or a colour, not both')
    if (s.cost !== undefined) whole(s.cost, `spend.items.${n}.cost`, 1)
    if (s.colour !== undefined) colour(s.colour, `spend.items.${n}.colour`)
    text(s.effect, `spend.items.${n}.effect`)
    return s.id
  }), 'spend.items')

  const bet = object(file.bet, 'bet', ['label', 'heading', 'away', 'none', 'results', 'spendLabel', 'colours'])
  text(bet.label, 'bet.label')
  text(bet.spendLabel, 'bet.spendLabel')
  for (const k of ['heading', 'away', 'none']) if (bet[k] !== undefined) text(bet[k], `bet.${k}`)
  words(bet.results, 'bet.results', ['won', 'rode', 'lost'])
  const bettable = isObject(bet.colours) ? bet.colours : (say('bet.colours', 'is an object'), {})
  for (const [c, v] of Object.entries(bettable)) {
    colour(c, `bet.colours.${c}`, all)
    const b = object(v, `bet.colours.${c}`, ['text', 'spendOnly', 'action', 'also'])
    if (b.action !== undefined) action(b.action, `bet.colours.${c}.action`)
    for (const [n, raw] of (b.also === undefined ? [] : list(b.also, `bet.colours.${c}.also`)).entries()) {
      const more = object(raw, `bet.colours.${c}.also.${n}`, ['action', 'label'])
      action(more.action, `bet.colours.${c}.also.${n}.action`)
      text(more.label, `bet.colours.${c}.also.${n}.label`)
    }
    text(b.text, `bet.colours.${c}.text`)
  }

  const allIn = object(file.allIn, 'allIn', ['label', 'min', 'text', 'results', 'action', 'away'])
  use(allIn, 'allIn')
  text(allIn.label, 'allIn.label')
  whole(allIn.min, 'allIn.min', 1)
  text(allIn.text, 'allIn.text')
  words(allIn.results, 'allIn.results', ['won', 'lost'])

  // A gamble costs the pot its colour's worth, so the one held apart, which has none, can't be gambled.
  // Only a pot has anything to gamble.
  if (file.gamble !== undefined && file.pot === undefined) say('gamble', 'needs a pot')
  if (file.gamble !== undefined || file.pot !== undefined) {
    const gamble = object(file.gamble, 'gamble', ['label', 'spendLabel', 'results', 'colours'])
    text(gamble.label, 'gamble.label')
    text(gamble.spendLabel, 'gamble.spendLabel')
    const gambled = object(gamble.colours, 'gamble.colours', colours)
    for (const [c, v] of Object.entries(gambled)) {
      const g = object(v, `gamble.colours.${c}`, ['text', 'spendOnly'])
      text(g.text, `gamble.colours.${c}.text`)
      if (g.spendOnly !== undefined && typeof g.spendOnly !== 'boolean') say(`gamble.colours.${c}.spendOnly`, 'is true or false')
    }
    words(gamble.results, 'gamble.results', ['kept', 'hit', 'missed'])
  }

  // Everyone at the table stakes everything on one attack, once an adventure (VTTER-281).
  if (file.crewAllIn !== undefined) {
    const crew = object(file.crewAllIn, 'crewAllIn', ['label', 'min', 'text', 'results', 'action', 'away'])
    use(crew, 'crewAllIn')
    text(crew.label, 'crewAllIn.label')
    whole(crew.min, 'crewAllIn.min', 1)
    text(crew.text, 'crewAllIn.text')
    words(crew.results, 'crewAllIn.results', ['won', 'lost'])
  }
  // A random token for a moment worth one: to a character, or to the pot where the pot holds tokens.
  if (file.award !== undefined) words(file.award, 'award', ['label', 'potLabel'])
  // What a pot of tokens draws, gains and pays with. One token pays for one thing: its colour's, or a dearer one.
  const potRules = file.potRules === undefined ? undefined : object(file.potRules, 'potRules', ['draw', 'gain', 'spend'])
  if (potRules?.draw !== undefined) {
    const d = object(potRules.draw, 'potRules.draw', ['of', 'per', 'each', 'label'])
    if (d.of !== 'characters' && d.of !== 'players') say('potRules.draw.of', 'is characters or players')
    if ((d.per === undefined) === (d.each === undefined)) say('potRules.draw', 'has a "per" (one for so many of them) or an "each" (so many for one of them)')
    if (d.per !== undefined) whole(d.per, 'potRules.draw.per', 1)
    if (d.each !== undefined) whole(d.each, 'potRules.draw.each', 1)
    text(d.label, 'potRules.draw.label')
  }
  if (potRules?.gain !== undefined) gains(potRules.gain, 'potRules.gain')
  if (potRules?.spend !== undefined) {
    const s = object(potRules.spend, 'potRules.spend', ['label', 'items'])
    text(s.label, 'potRules.spend.label')
    unique(list(s.items, 'potRules.spend.items').map((v, n) => {
      const i = object(v, `potRules.spend.items.${n}`, ['id', 'colour', 'label'])
      text(i.id, `potRules.spend.items.${n}.id`)
      colour(i.colour, `potRules.spend.items.${n}.colour`)
      text(i.label, `potRules.spend.items.${n}.label`)
      return i.id
    }), 'potRules.spend.items')
  }

  for (const name of ['menu', 'villainMenu']) {
    const m = object(file[name], name, ['label', 'items'])
    text(m.label, `${name}.label`)
    const items = list(m.items, `${name}.items`).map((v, n) => {
      const i = object(v, `${name}.items.${n}`, ['id', 'label', 'text', ...(name === 'menu' ? USE : [])])
      use(i, `${name}.items.${n}`)
      for (const k of ['id', 'label', 'text']) text(i[k], `${name}.items.${n}.${k}`)
      return i.id
    })
    unique(items, `${name}.items`)
    if (items.length && apart === undefined) say(name, 'a menu needs a token held apart')
  }
  words(file.session, 'session', ['label'])
  if (file.loot !== undefined || file.pot !== undefined) words(file.loot, 'loot', ['label'])

  // What it names in the GameSet's other files.
  const character = isObject(context.character) ? context.character : {}
  const properties = (part: string) => {
    const p = isObject(character[part]) ? (character[part] as Obj).properties : undefined
    return (Array.isArray(p) ? p : []).filter(isObject)
  }
  const prop = properties('live').find((p) => p.id === file.property && p.type === 'tokens')
  if (!prop) say('property', `no live tokens property "${String(file.property)}" in character.json`)
  // The pot is a number, tokens of these same colours, or nothing at all: what is lost then goes back to the bag.
  const pot = properties('table').find((p) => p.id === file.pot && (p.type === 'count' || p.type === 'tokens'))
  if (file.pot !== undefined && !pot) say('pot', `no table count or tokens "${String(file.pot)}" in character.json`)
  if (pot?.type === 'tokens') {
    const ids = (Array.isArray(pot.colours) ? pot.colours : []).map((c) => (isObject(c) ? c.id : c))
    if (ids.join() !== colours.join()) say('pot', 'the pot\'s colours aren\'t these: point them at "./tokens.json#colours"')
    if (pot.apart !== undefined) say('pot', 'a pot keeps the ones held apart by itself: leave out its "apart"')
  }
  if (potRules && pot?.type !== 'tokens') say('potRules', 'needs a pot that holds tokens')
  if (prop) {
    const ids = (Array.isArray(prop.colours) ? prop.colours : []).map((c) => (isObject(c) ? c.id : c))
    if (ids.join() !== colours.join()) say('property', 'the property\'s colours aren\'t these: point them at "./tokens.json#colours"')
    if ((isObject(prop.apart) ? prop.apart.id : undefined) !== apart) say('property', 'the property\'s "apart" isn\'t this one: point it at "./tokens.json#apart"')
    const sheet = isObject(context.sheet) && isObject(context.sheet.maxima) ? context.sheet.maxima : undefined
    if (sheet && prop.max !== undefined && sheet[prop.max as string] === undefined) say('property', `sheet.json has no maximum "${String(prop.max)}"`)
  }

  for (const id of onGain) {
    if (!properties('live').some((p) => p.id === id && ['count', 'list', 'set'].includes(String(p.type)))) {
      say('onGain', `no live count, list or set "${String(id)}" in character.json`)
    }
  }

  const roller = isObject(context.roller) ? context.roller : {}
  const degrees = isObject(roller.check) && Array.isArray(roller.check.degrees) ? roller.check.degrees.filter(isObject) : []
  for (const d of degrees) {
    if (d.gives !== undefined && !gained.includes(d.gives as string)) say(`roller.json degree "${String(d.id)}" gives`, `no gain "${String(d.gives)}"`)
  }
  if (isObject(roller.bets) && isObject(roller.bets.colours)) {
    for (const c of Object.keys(roller.bets.colours)) {
      if (!Object.hasOwn(bettable, c)) say('roller.json bets', `"${c}" can't be bet`)
    }
  }
}
