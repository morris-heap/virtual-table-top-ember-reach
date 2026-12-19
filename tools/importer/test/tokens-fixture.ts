// A made-up GameSet with tokens, unlike any shipped one. Every call gives a fresh copy a test may break.
export const madeUp = () => ({
  tokens: {
    property: 'favours', pot: 'trouble',
    colours: [{ id: 'brass', label: 'Brass', worth: 1 }, { id: 'jade', label: 'Jade', worth: 4, tint: { background: '#dfe', text: '#132' } }],
    bag: { brass: 10, jade: 2 }, sessionDraw: 2, cap: { base: 3, perLevel: 0, levels: { min: 1, max: 3 } },
    gain: [{ colour: 'brass', label: 'Earn' }],
    spend: { label: 'Call in', items: [{ id: 'aid', cost: 2, effect: 'Someone helps' }] },
    bet: { label: 'Wager', spendLabel: 'use', results: { won: 'Paid', rode: 'Paid twice', lost: 'Gone' }, colours: { brass: { text: 'Double it' } } },
    allIn: { label: 'Everything', min: 2, text: 'All of it', results: { won: 'yes', lost: 'no' } },
    gamble: { label: 'Press', cost: 1, colour: 'brass', text: 'Push it', results: { kept: 'kept', hit: 'back', missed: 'given' } },
    menu: { label: 'Seal', items: [] as { id: string; label: string; text: string }[] },
    villainMenu: { label: 'Their seal', items: [] },
    loot: { label: 'Collect' }, session: { label: 'Muster' },
  },
  character: {
    live: { properties: [{ id: 'favours', label: 'Favours', type: 'tokens', colours: [{ id: 'brass' }, { id: 'jade' }], max: 'favourCap' }] },
    table: { properties: [{ id: 'trouble', label: 'Trouble', type: 'count' }] },
  },
  sheet: { maxima: { favourCap: 'level + 3' } },
  roller: { check: { degrees: [{ id: 'yes', gives: 'brass' }] }, bets: { colours: { brass: { extraUp: 1 } } } },
})
