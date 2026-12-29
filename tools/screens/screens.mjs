import { posix } from 'node:path'

const UNSEEN = /\.(test|spec)\.[jt]sx?$|\.md$|^(app\/(e2e|scripts)|api\/(test|scripts))\//

/** False for the files in app/, api/ and data/ that never reach a screen: tests, scripts and notes. */
export const canReachScreen = file => !UNSEEN.test(file)

/** The files a source file imports as text (`?raw`), as paths from the top of the repo. */
export const rawImports = (path, code) =>
  [...code.matchAll(/['"](\.[^'"]+)\?raw['"]/g)].map(m => posix.join(posix.dirname(path), m[1]))

// Every screen the check pictures. A new screen in app/src/router.ts needs a line here: screens.test.mjs fails until it
// has one. `who` is the people whose view of it is pictured, or 'visitor' for someone who isn't signed in. `route` is the
// screen's name in the router. `click` presses tabs or buttons, by their visible name, before the picture, or by
// `{ css, name }` where the name comes from a GameSet, such as a card's. `view` is the
// window's size, for a screen laid out another way on a phone. `halfway` pictures only the window, scrolled halfway down,
// for something that stays in view.
const BOTH = ['gm', 'player']
const PEEK = { css: '.ts-peek', name: 'peeking hand' }
const CARD = { css: '.fan button', name: 'card in the hand' }
const SLEEVE = { css: '.sleeve button', name: 'card up the sleeve' }
const STACK = { css: '.stack', name: 'stack of tokens' }
const LAYER = { css: '.map-tree ul ul .layer', name: 'layer on a map' }
const PRACTICE = { css: '.cs-scroll button.chip', name: 'Roll beside an attack' }
const PROPERTY = { css: 'button.cs-prop', name: 'property on the sheet' }
const HELP = { css: '.cs-q', name: 'question mark on the sheet' }
const HELP_RULE = { css: '.cs-pop a', name: 'Read the rule' }
/** The page's title in the rulebook, pressed only to wait until the book is there. */
const RULES_TOP = { css: '.rules-over h1', name: 'title in the rulebook' }
/** A chapter on the rulebook's cover, open over the page. */
const RULES_CHAPTER = { css: '.rules-over .rb-lookups li:last-child a', name: 'something looked up in the rulebook' }
const ACCOUNT = { css: '.account-trigger', name: 'your account menu' }
const REPORT = { css: '.menu button:text-is("Report a problem")', name: 'Report a problem' }
const DIE = { css: '.stage-kind-add', name: 'die in the tray' }
const LANDED = { css: '.stage-roll ul', name: 'dice that landed' }
const DICE = { css: '.stage-tray-open', name: 'your dice, folded away' }
const BY_HAND = { css: '.fight-by-hand summary', name: 'By hand' }
const CALL = 'Call a check'
const START = 'Start combat'
const TO_ADD = { css: '.stage-combat .on-map input', name: 'enemy to add' }
const ADD_FIGHTERS = 'Add to the fight'
const MORE_FOES = { css: '.stage-combat details:last-of-type summary', name: "Add foes who aren't here yet" }
const LAST_TURN = { css: '.turn-strip li:last-child button', name: 'last in the turn bar' }
const LIST = { css: '.stage-combat summary', name: 'Pick from a list' }
const PARTY = { css: '.party-name', name: 'character in the party' }
const TURN = { css: '.turn-strip button', name: 'turn in the turn bar' }
const FOES_TURN = { css: '.turn-strip li:nth-child(2) button', name: 'second turn in the turn bar' }
const OTHERS = { css: '.others-toggle', name: 'Others' }
const STAT = { css: 'button.play-stat', name: 'stat on the sheet' }
const MORE = { css: '.play-fold > summary', name: 'More on the sheet' }
const NPC = { css: '.gallery:last-child .gallery-pick', name: 'an NPC in the People list' }
const REST = { css: '.table-panel > .table-fold:last-child > summary', name: 'what is folded in the Table panel' }
const ADD = { css: '.play-tags button[aria-expanded]', name: 'Add beside what applies' }
const STEPS = { css: '.cs-progress-bar', name: 'progress of the creation guide' }
const PREMADE = { css: '.premade summary', name: 'Start from a pre-made character' }
const DOORS = { css: '.stage-doors summary', name: 'doors' }
const ZOOM = { css: '[aria-label="Zoom in"]', name: 'Zoom in' }
const TOKENS = { css: '.stage-pieces summary', name: 'Tokens' }
const ACTION = { css: '.turn-pip:first-child', name: 'first thing left to spend' }
const FAST = { css: '.turn-pip:nth-child(2)', name: 'second thing left to spend' }
const LISTED = { css: '.turn-sheet [role="group"] > .turn-option', name: 'first thing in the list' }
const OWN_TOKEN = { css: '.piece-key li:nth-child(1) .piece-pick', name: 'first token in the list' }
const PIP = { css: '.turn-pip:last-child', name: 'last thing left to spend' }
const TOKEN = { css: '.stacks .stack:first-child', name: 'first stack of tokens' }
const LAST_TOKEN = { css: '.stacks .stack:nth-child(3)', name: 'third stack of tokens' }
const APART = { css: '.stacks .stack:nth-child(4)', name: 'fourth stack of tokens' }
const EVERYTHING = { css: '.stacks .all-in', name: 'staking everything' }
const POT = { css: '.pot-now .stack', name: 'the first of the table\'s own tokens' }
const FAR_TOKEN = { css: '.piece-key li:nth-child(4) .piece-pick', name: 'fourth token in the list' }
const NEAR_TOKEN = { css: '.piece-key li:nth-child(2) .piece-pick', name: 'second token in the list' }
const IN_FIRST = { css: '.saga-group:first-child .saga-open', name: 'adventures of the first Saga' }
const IN_LOST = { css: '.saga-group:last-child .saga-open', name: 'adventures of a Saga whose Mythos was deleted' }
const FRIEND_MORE = { css: '.friend-more', name: 'More for a friend' }
/** Opens a book past its spoiler warning. */
const OPEN_BOOK = 'Open it anyway'
/** The address of a Game that doesn't exist. */
const NO_GAME = '00000000-0000-4000-8000-000000000000'
const PHONE = { width: 390, height: 844 }
const SIDEWAYS = { width: 844, height: 390 }
/** The narrowest window that is laid out as a computer (PHONE in app/src/engine/tableScreen.ts). */
const NARROW = { width: 601, height: 800 }

export function screens(ids) {
  const { playerIds, characters, sets, slices, books = [] } = ids
  const other = { gm: playerIds.player, player: playerIds.gm }
  const list = [
    { name: 'landing', route: 'home', path: '/', who: ['visitor'], alone: true },
    { name: 'landing-phone', route: 'home', path: '/', who: ['visitor'], view: PHONE, alone: true },
    // A link that needs an account, opened by someone signed out (VTTER-334). The front page never looks the Game up.
    { name: 'landing-game', route: 'game', path: `/games/${NO_GAME}`, who: ['visitor'], alone: true },
    { name: 'landing-game-phone', route: 'game', path: `/games/${NO_GAME}`, who: ['visitor'], view: PHONE, alone: true },
    { name: 'home', route: 'home', path: '/', who: BOTH },
    { name: 'home-phone', route: 'home', path: '/', who: BOTH, view: PHONE },
    // Someone who has made nothing and joined nothing yet (VTTER-320).
    { name: 'home-first', route: 'home', path: '/', who: ['guest'] },
    { name: 'home-first-phone', route: 'home', path: '/', who: ['guest'], view: PHONE },
    { name: 'profile', route: 'profile', path: '/profile', who: BOTH },
    { name: 'roller', route: 'roller', path: '/roller', who: ['player'] },
    { name: 'roller-quick-picks', route: 'roller', path: '/roller', who: ['player'], click: ['Quick picks'] },
    { name: 'characters', route: 'characters', path: '/characters', who: ['player', 'visitor'] },
    { name: 'characters-premade', route: 'characters', path: '/characters', who: ['player'], click: [PREMADE] },
    { name: 'character-new', route: 'character', path: '/characters/new', who: ['player'] },
    { name: 'character', route: 'character', path: `/characters/${characters.player[0]}`, who: ['player'] },
    { name: 'character-edit', route: 'character', path: `/characters/${characters.player[0]}`, who: ['player'], click: ['Edit'] },
    { name: 'character-phone', route: 'character', path: `/characters/${characters.player[0]}`, who: ['player'], view: PHONE },
    { name: 'character-edit-phone', route: 'character', path: `/characters/${characters.player[0]}`, who: ['player'], view: PHONE, click: ['Edit'] },
    // The creation guide's progress, in view halfway down the sheet (VTTER-356), and its steps opened on a phone.
    { name: 'character-edit-halfway', route: 'character', path: `/characters/${characters.player[0]}`, who: ['player'], click: ['Edit'], halfway: true },
    { name: 'character-edit-halfway-phone', route: 'character', path: `/characters/${characters.player[0]}`, who: ['player'], view: PHONE, click: ['Edit'], halfway: true },
    { name: 'character-edit-steps-phone', route: 'character', path: `/characters/${characters.player[0]}`, who: ['player'], view: PHONE, click: ['Edit', STEPS] },
    // What is carried and the attacks made from it (VTTER-357), and a property's rule opened.
    ...[undefined, PHONE].flatMap((view, i) => {
      const at = { route: 'character', path: `/characters/${characters.carrier}`, who: ['gm'], ...(view && { view }) }
      const on = i ? '-phone' : ''
      return [{ name: `character-equipment${on}`, ...at }, { name: `character-equipment-rule${on}`, ...at, click: [PROPERTY] }, { name: `character-equipment-edit${on}`, ...at, click: ['Edit'] }]
    }),
    // The rulebook over the page (VTTER-316), from its button and from the sheet's help.
    { name: 'character-new-rules', route: 'character', path: '/characters/new', who: ['player'], click: ['Rules', RULES_TOP] },
    { name: 'character-edit-rule', route: 'character', path: `/characters/${characters.player[0]}`, who: ['player'], click: ['Edit', HELP, HELP_RULE, RULES_TOP] },
    { name: 'character-rules-phone', route: 'character', path: `/characters/${characters.player[0]}`, who: ['player'], view: PHONE, click: ['Rules', RULES_TOP] },
    { name: 'character-practice', route: 'character', path: `/characters/${characters.player[0]}`, who: ['player'], click: [PRACTICE] },
    { name: 'character-practice-phone', route: 'character', path: `/characters/${characters.player[0]}`, who: ['player'], view: PHONE, click: [PRACTICE] },
    { name: 'adventures', route: 'adventures', path: '/adventures', who: BOTH },
    { name: 'adventures-create-game', route: 'adventures', path: '/adventures', who: ['gm'], click: ['Create game'] },
    { name: 'adventure-new', route: 'adventure', path: '/adventures/new', who: ['gm'] },
    { name: 'sagas', route: 'sagas', path: '/sagas', who: BOTH },
    { name: 'sagas-phone', route: 'sagas', path: '/sagas', who: ['gm'], view: PHONE },
    { name: 'sagas-open', route: 'sagas', path: '/sagas', who: ['gm'], click: [IN_FIRST, IN_LOST] },
    { name: 'sagas-open-phone', route: 'sagas', path: '/sagas', who: ['gm'], view: PHONE, click: [IN_FIRST, IN_LOST] },
    { name: 'mythos-list', route: 'mythosList', path: '/mythos', who: BOTH },
    { name: 'mythos-list-phone', route: 'mythosList', path: '/mythos', who: BOTH, view: PHONE },
    { name: 'maps', route: 'maps', path: '/maps', who: ['gm'] },
    { name: 'maps-phone', route: 'maps', path: '/maps', who: ['gm'], view: PHONE },
    { name: 'map-new', route: 'newMap', path: '/maps/new', who: ['gm'] },
    { name: 'library', route: 'library', path: '/library', who: ['player', 'visitor'] },
    { name: 'library-phone', route: 'library', path: '/library', who: ['player', 'visitor'], view: PHONE },
    ...[...new Set(books.map(b => b.key.split('/')[0]))].map(g => ({ name: `library-${g}`, route: 'library', path: `/library/${g}`, who: ['visitor'] })),
    ...books.flatMap(({ key, name, to, warning }) => {
      const open = warning ? { click: [OPEN_BOOK] } : {}
      return [
        ...(warning ? [{ name: `book-warning-${name}`, route: 'library', path: `/library/${key}`, who: ['visitor'], view: PHONE }] : []),
        { name: `book-${name}`, route: 'library', path: `/library/${key}`, who: ['visitor'], ...open },
        ...(to ? [
          { name: `book-chapter-${name}`, route: 'library', path: `/library/${key}/${to}`, who: ['visitor'], ...open },
          { name: `book-chapter-phone-${name}`, route: 'library', path: `/library/${key}/${to}`, who: ['visitor'], view: PHONE, ...open },
        ] : []),
      ]
    }),
    { name: 'games', route: 'games', path: '/games', who: BOTH },
    { name: 'games-account-menu', route: 'games', path: '/games', who: ['player'], click: [ACCOUNT] },
    { name: 'friends', route: 'friends', path: '/friends', who: BOTH },
    { name: 'friends-phone', route: 'friends', path: '/friends', who: ['gm'], view: PHONE },
    { name: 'chat', route: 'chat', path: p => `/friends/${other[p]}/chat`, who: BOTH },
    { name: 'chat-more', route: 'chat', path: p => `/friends/${other[p]}/chat`, who: ['gm'], click: [FRIEND_MORE] },
    { name: 'chat-phone', route: 'chat', path: p => `/friends/${other[p]}/chat`, who: ['player'], view: PHONE },
    ...slices.map(id => ({ name: `slice-${id}`, route: 'slice', path: `/slice/${id}`, who: ['player'] })),
  ]
  for (const s of sets) {
    const add = (name, route, id, path, who, more) => { if (id) list.push({ name: `${name}-${s.id}`, route, path, who, ...more }) }
    const shared = `/friends/${playerIds.gm}`
    add('map', 'map', s.map, `/maps/${s.map}`, ['gm'])
    // The current layer, picked in the Layers panel (VTTER-269), on a map that has any.
    if (s.layers) add('map-layer', 'map', s.map, `/maps/${s.map}`, ['gm'], { click: [LAYER] })
    add('adventure', 'adventure', s.adventure, `/adventures/${s.adventure}`, ['gm'])
    add('adventure-built-in', 'builtIn', s.builtIn, `/adventures/built-in/${s.builtIn}`, ['player'])
    add('adventure-shared', 'friendAdventure', s.adventure, `${shared}/adventures/${s.adventure}`, ['player'])
    add('saga', 'saga', s.saga, `/sagas/${s.saga}`, ['gm'])
    // An adventure written for a Saga (VTTER-318): a new one, and one that is in it.
    add('adventure-new-in-saga', 'adventure', s.saga, `/sagas/${s.saga}/adventures/new`, ['gm'])
    add('adventure-in-saga', 'adventure', s.saga && s.adventure, `/sagas/${s.saga}/adventures/${s.adventure}`, ['gm'])
    add('saga-new-in-mythos', 'saga', s.mythos, `/mythos/${s.mythos}/sagas/new`, ['gm'])
    add('saga-shared', 'friendSaga', s.saga, `${shared}/sagas/${s.saga}`, ['player'])
    add('mythos', 'mythos', s.mythos, `/mythos/${s.mythos}`, ['gm'])
    add('mythos-phone', 'mythos', s.mythos, `/mythos/${s.mythos}`, ['gm'], { view: PHONE })
    add('mythos-edit', 'mythosEdit', s.mythos, `/mythos/${s.mythos}/edit`, ['gm'])
    // The box that lists what an export holds (VTTER-324): of a Mythos, and of a Saga whose Mythos and adventure were deleted.
    add('mythos-export', 'mythosEdit', s.mythos, `/mythos/${s.mythos}/edit`, ['gm'], { click: ['Export'] })
    add('mythos-export-phone', 'mythosEdit', s.mythos, `/mythos/${s.mythos}/edit`, ['gm'], { view: PHONE, click: ['Export'] })
    add('saga-export-deleted', 'saga', s.lostSaga, `/sagas/${s.lostSaga}`, ['gm'], { click: ['Export'] })
    add('mythos-shared', 'friendMythos', s.mythos, `${shared}/mythos/${s.mythos}`, ['player'])
    add('game', 'game', s.game, `/games/${s.game}`, BOTH)
    // Nothing on the stage yet: the GameSet's logo (VTTER-260).
    add('game-phone', 'game', s.game, `/games/${s.game}`, BOTH, { view: PHONE })
    // Starting the adventure, between two sessions, and once it is over (VTTER-230).
    add('game-start', 'game', s.game, `/games/${s.game}`, ['gm'], { click: ['Start adventure…'] })
    add('game-paused', 'game', s.paused, `/games/${s.paused}`, BOTH, { click: ['Table'] })
    add('game-paused-phone', 'game', s.paused, `/games/${s.paused}`, BOTH, { view: PHONE })
    add('game-finished', 'game', s.finished, `/games/${s.finished}`, BOTH)
    add('game-next', 'game', s.finished, `/games/${s.finished}`, ['gm'], { click: ['Choose the next adventure…'] })
    add('game-in-play', 'game', s.play, `/games/${s.play}`, BOTH)
    // One panel at a time (VTTER-344): the chat at full height, and every tab the GM has in the narrowest window.
    add('game-in-play-chat', 'game', s.play, `/games/${s.play}`, BOTH, { click: ['Chat'] })
    add('game-in-play-narrow', 'game', s.play, `/games/${s.play}`, BOTH, { view: NARROW, click: ['Table'] })
    add('game-in-play-table', 'game', s.play, `/games/${s.play}`, BOTH, { click: ['Table'] })
    // The People button's list, and a portrait up close (VTTER-350, VTTER-373). In the scene the GM made up, the NPC was met earlier.
    for (const [size, view] of [['', {}], ['-phone', { view: PHONE }], ['-sideways', { view: SIDEWAYS }]]) {
      add(`game-people${size}`, 'game', s.play, `/games/${s.play}`, BOTH, { ...view, click: ['People'] })
      add(`game-people-close-up${size}`, 'game', s.play, `/games/${s.play}`, size ? ['player'] : BOTH, { ...view, click: ['People', NPC] })
    }
    add('game-people-met', 'game', s.scenes, `/games/${s.scenes}`, BOTH, { click: ['People'] })
    // The portraits along the bottom (VTTER-348) are in every picture of a Game, so this is the table with them hidden.
    add('game-in-play-no-portraits', 'game', s.play, `/games/${s.play}`, ['player'], { click: ['Table', 'Portraits'] })
    add('game-in-play-by-hand', 'game', s.play, `/games/${s.play}`, ['gm'], { click: ['GM', BY_HAND] })
    add('game-in-play-dice', 'game', s.play, `/games/${s.play}`, ['player'], { click: ['Dice'] })
    add('game-in-play-phone-dice', 'game', s.play, `/games/${s.play}`, ['player'], { view: PHONE, click: ['Dice'] })
    // Your own dice on the stage (VTTER-345): picked, folded away and just thrown.
    if (s.dice) {
      add('game-dice', 'game', s.play, `/games/${s.play}`, ['player'], { click: [DIE, DIE] })
      add('game-dice-folded', 'game', s.play, `/games/${s.play}`, ['player'], { click: ['Fold your dice away'] })
      add('game-dice-rolled', 'game', s.play, `/games/${s.play}`, ['player'], { click: [DIE, DIE, 'Roll', LANDED] })
      add('game-dice-phone', 'game', s.play, `/games/${s.play}`, ['player'], { view: PHONE, click: [DICE, DIE, DIE] })
      add('game-dice-phone-rolled', 'game', s.play, `/games/${s.play}`, ['player'], { view: PHONE, click: [DICE, DIE, DIE, 'Roll', LANDED] })
      add('game-dice-sideways', 'game', s.play, `/games/${s.play}`, ['player'], { view: SIDEWAYS, click: [DICE, DIE, DIE] })
    }
    // The grid kept over the map (VTTER-346).
    add('game-grid', 'game', s.play, `/games/${s.play}`, BOTH, { click: ['Grid'] })
    add('game-grid-near', 'game', s.play, `/games/${s.play}`, ['player'], { click: ['Grid', 'Zoom in', 'Zoom in'] })
    add('game-grid-phone', 'game', s.play, `/games/${s.play}`, ['player'], { view: PHONE, click: ['Grid'] })
    add('game-grid-sideways', 'game', s.play, `/games/${s.play}`, ['gm'], { view: SIDEWAYS, click: ['Grid'] })
    // Saying what went wrong, over the table (VTTER-336).
    add('game-in-play-report', 'game', s.play, `/games/${s.play}`, BOTH, { click: [ACCOUNT, REPORT] })
    add('game-in-play-phone-report', 'game', s.play, `/games/${s.play}`, ['player'], { view: PHONE, click: [ACCOUNT, REPORT] })
    // The rulebook over the table (VTTER-316).
    add('game-in-play-rules', 'game', s.play, `/games/${s.play}`, ['player'], { click: ['Rules', RULES_CHAPTER] })
    add('game-in-play-phone-rules', 'game', s.play, `/games/${s.play}`, ['player'], { view: PHONE, click: ['Rules', RULES_CHAPTER] })
    add('game-in-play-phone', 'game', s.play, `/games/${s.play}`, BOTH, { view: PHONE })
    add('game-in-play-phone-sheet', 'game', s.play, `/games/${s.play}`, ['player'], { view: PHONE, click: ['Sheet'] })
    // The docked sheet (VTTER-261): a stat to roll, a value to add to those that apply, and the whole sheet.
    add('game-in-play-phone-sheet-gm', 'game', s.play, `/games/${s.play}`, ['gm'], { view: PHONE, click: ['Sheet'] })
    add('game-in-play-sheet-roll', 'game', s.play, `/games/${s.play}`, ['player'], { click: [STAT] })
    add('game-in-play-phone-sheet-add', 'game', s.play, `/games/${s.play}`, ['player'], { view: PHONE, click: ['Sheet', MORE, ADD] })
    add('game-in-play-sheet-full', 'game', s.play, `/games/${s.play}`, ['player'], { click: ['Full sheet'] })
    add('game-in-play-phone-sheet-full', 'game', s.play, `/games/${s.play}`, ['player'], { view: PHONE, click: ['Sheet', 'Full sheet'] })
    add('game-in-play-phone-chat', 'game', s.play, `/games/${s.play}`, ['player'], { view: PHONE, click: ['Chat'] })
    add('game-in-play-sideways', 'game', s.play, `/games/${s.play}`, BOTH, { view: SIDEWAYS })
    add('game-in-play-card', 'game', s.play, `/games/${s.play}`, BOTH, { click: [CARD] })
    add('game-in-play-sleeve', 'game', s.play, `/games/${s.play}`, ['player'], { click: [SLEEVE] })
    add('game-in-play-tokens', 'game', s.play, `/games/${s.play}`, BOTH, { click: [STACK] })
    add('game-in-play-phone-hand', 'game', s.play, `/games/${s.play}`, BOTH, { view: PHONE, click: [PEEK] })
    add('game-in-play-phone-card', 'game', s.play, `/games/${s.play}`, ['player'], { view: PHONE, click: [PEEK, CARD] })
    add('game-in-play-phone-tokens', 'game', s.play, `/games/${s.play}`, BOTH, { view: PHONE, click: [PEEK, STACK] })
    add('game-in-play-sideways-hand', 'game', s.play, `/games/${s.play}`, ['player'], { view: SIDEWAYS, click: [PEEK] })
    // The turn bar (VTTER-262): a turn opened from it and its tokens lit on the map, and a turn under way.
    add('game-in-play-turn', 'game', s.play, `/games/${s.play}`, BOTH, { click: [FOES_TURN] })
    add('game-in-play-phone-turn', 'game', s.play, `/games/${s.play}`, ['player'], { view: PHONE, click: [FOES_TURN] })
    add('game-in-play-sideways-turn', 'game', s.play, `/games/${s.play}`, ['player'], { view: SIDEWAYS, click: [TURN] })
    // A fighter out of play, marked on the map (VTTER-306), and the GM picking who fights from the tokens on it.
    add('game-beaten', 'game', s.beaten, `/games/${s.beaten}`, BOTH)
    add('game-beaten-phone', 'game', s.beaten, `/games/${s.beaten}`, BOTH, { view: PHONE })
    add('game-beaten-tokens', 'game', s.beaten, `/games/${s.beaten}`, BOTH, { click: ['Zoom in', 'Zoom in', TOKENS, NEAR_TOKEN] })
    add('game-beaten-phone-tokens', 'game', s.beaten, `/games/${s.beaten}`, ['gm'], { view: PHONE, click: [TOKENS] })
    add('game-start-fight', 'game', s.ready, `/games/${s.ready}`, ['gm'], { click: ['GM', 'Fight'] })
    add('game-start-fight-phone', 'game', s.ready, `/games/${s.ready}`, ['gm'], { view: PHONE, click: ['GM', 'Fight'] })
    // Starting one from the stage (VTTER-352): the button in a scene with enemies, who is in it, tapped or from the list. 'game-beaten' is a fight started that way.
    add('game-combat', 'game', s.autoRolled, `/games/${s.autoRolled}`, ['gm'])
    add('game-combat-phone', 'game', s.autoRolled, `/games/${s.autoRolled}`, ['gm'], { view: PHONE })
    add('game-combat-sideways', 'game', s.autoRolled, `/games/${s.autoRolled}`, ['gm'], { view: SIDEWAYS })
    add('game-combat-choose', 'game', s.autoRolled, `/games/${s.autoRolled}`, ['gm'], { click: ['Choose who', LIST] })
    add('game-combat-pick', 'game', s.ready, `/games/${s.ready}`, ['gm'], { click: [START, TOKENS, NEAR_TOKEN, FAR_TOKEN] })
    add('game-combat-pick-phone', 'game', s.ready, `/games/${s.ready}`, ['gm'], { view: PHONE, click: [START] })
    add('game-combat-pick-phone-list', 'game', s.ready, `/games/${s.ready}`, ['gm'], { view: PHONE, click: [START, LIST] })
    add('game-combat-pick-sideways', 'game', s.ready, `/games/${s.ready}`, ['gm'], { view: SIDEWAYS, click: [START, LIST] })
    // A turn (VTTER-311): what is left of it along the bottom, and what opens for a token next to you, one farther off, and yourself.
    add('game-turn', 'game', s.aiming, `/games/${s.aiming}`, BOTH)
    add('game-turn-phone', 'game', s.aiming, `/games/${s.aiming}`, BOTH, { view: PHONE })
    add('game-turn-sideways', 'game', s.aiming, `/games/${s.aiming}`, ['player'], { view: SIDEWAYS })
    add('game-turn-near', 'game', s.aiming, `/games/${s.aiming}`, ['player'], { click: [TOKENS, NEAR_TOKEN] })
    add('game-turn-near-phone', 'game', s.aiming, `/games/${s.aiming}`, ['player'], { view: PHONE, click: [TOKENS, NEAR_TOKEN] })
    add('game-turn-far', 'game', s.aiming, `/games/${s.aiming}`, ['gm'], { click: [TOKENS, FAR_TOKEN] })
    add('game-turn-self', 'game', s.aiming, `/games/${s.aiming}`, ['player'], { click: [TOKENS, OWN_TOKEN] })
    add('game-turn-self-phone', 'game', s.aiming, `/games/${s.aiming}`, ['player'], { view: PHONE, click: [TOKENS, OWN_TOKEN] })
    // Everything one thing left can go on (VTTER-354), aiming from that list, and the Move used by a token that moved, a player's and a foe's.
    add('game-turn-action', 'game', s.aiming, `/games/${s.aiming}`, BOTH, { click: [ACTION] })
    add('game-turn-action-phone', 'game', s.aiming, `/games/${s.aiming}`, ['player'], { view: PHONE, click: [ACTION] })
    add('game-turn-action-sideways', 'game', s.aiming, `/games/${s.aiming}`, ['player'], { view: SIDEWAYS, click: [ACTION] })
    add('game-turn-aim', 'game', s.aiming, `/games/${s.aiming}`, ['player'], { click: [ACTION, LISTED] })
    add('game-turn-aim-phone', 'game', s.aiming, `/games/${s.aiming}`, ['player'], { view: PHONE, click: [ACTION, LISTED] })
    add('game-turn-fast-phone', 'game', s.aiming, `/games/${s.aiming}`, ['player'], { view: PHONE, click: [FAST] })
    add('game-turn-move', 'game', s.aiming, `/games/${s.aiming}`, ['player'], { click: [PIP] })
    add('game-turn-move-phone', 'game', s.aiming, `/games/${s.aiming}`, ['player'], { view: PHONE, click: [PIP] })
    add('game-turn-moved', 'game', s.moved, `/games/${s.moved}`, ['player'])
    add('game-turn-moved-phone', 'game', s.moved, `/games/${s.moved}`, ['player'], { view: PHONE })
    add('game-foe-turn', 'game', s.foeTurn, `/games/${s.foeTurn}`, BOTH)
    add('game-foe-turn-phone', 'game', s.foeTurn, `/games/${s.foeTurn}`, BOTH, { view: PHONE })
    add('game-foe-turn-action', 'game', s.foeTurn, `/games/${s.foeTurn}`, ['gm'], { click: [ACTION] })
    add('game-foe-turn-action-phone', 'game', s.foeTurn, `/games/${s.foeTurn}`, ['gm'], { view: PHONE, click: [ACTION] })
    add('game-foe-moved', 'game', s.foeMoved, `/games/${s.foeMoved}`, BOTH)
    add('game-foe-moved-phone', 'game', s.foeMoved, `/games/${s.foeMoved}`, ['gm'], { view: PHONE })
    // What a player learns of the foes for as long as something tells them (VTTER-359).
    add('game-turn-told', 'game', s.told, `/games/${s.told}`, BOTH, { click: ['Table'] })
    add('game-turn-told-phone', 'game', s.told, `/games/${s.told}`, ['player'], { view: PHONE, click: ['Table'] })
    // What a later stage adds to the list, a token a rule moves being placed, and what can be done before a roll (VTTER-359).
    add('game-turn-later', 'game', s.later, `/games/${s.later}`, ['player'], { click: [FAST] })
    add('game-turn-later-phone', 'game', s.later, `/games/${s.later}`, ['player'], { view: PHONE, click: [FAST] })
    add('game-turn-later-action', 'game', s.later, `/games/${s.later}`, ['player'], { click: [ACTION] })
    add('game-turn-later-action-phone', 'game', s.later, `/games/${s.later}`, ['player'], { view: PHONE, click: [ACTION] })
    add('game-turn-placing', 'game', s.placing, `/games/${s.placing}`, BOTH)
    add('game-turn-placing-phone', 'game', s.placing, `/games/${s.placing}`, ['player'], { view: PHONE })
    add('game-turn-answering', 'game', s.answering, `/games/${s.answering}`, BOTH)
    add('game-turn-answering-phone', 'game', s.answering, `/games/${s.answering}`, ['player'], { view: PHONE })
    // The one bar for a turn, the hand and the tokens (VTTER-374): what each colour does, staking everything, and the GM's.
    for (const [view, on] of [[undefined, ''], [PHONE, '-phone'], [SIDEWAYS, '-sideways']]) {
      const at = (name, who, click) => add(`game-tokens${name}${on}`, 'game', s.holding, `/games/${s.holding}`, who, { ...(view && { view }), ...(click && { click }) })
      at('', BOTH)
      if (on === '-sideways') continue
      at('-first', ['player'], [TOKEN])
      at('-last', ['player'], [LAST_TOKEN])
      at('-apart', ['player'], [APART])
      at('-everything', ['player'], [EVERYTHING])
      at('-pot', ['gm'], [POT])
      add(`game-together${on}`, 'game', s.together, `/games/${s.together}`, BOTH, { ...(view && { view }) })
    }
    // Each shape that is set down on the map, as it first shows (VTTER-372).
    for (const [shape, name] of Object.entries(s.shapes ?? {})) {
      const click = [ACTION, { css: `.turn-option:has-text("${name}")`, name: `what makes a ${shape}` }]
      add(`game-turn-${shape}`, 'game', s.shaping, `/games/${s.shaping}`, ['player'], { click })
      if (shape === 'cone' || shape === 'strip') add(`game-turn-${shape}-phone`, 'game', s.shaping, `/games/${s.shaping}`, ['player'], { view: PHONE, click })
    }
    // What only the GM reads of a foe until they show it (VTTER-370), and what may be put right by hand.
    for (const field of ['secret', 'revealed']) {
      add(`game-foe-${field}`, 'game', s[field], `/games/${s[field]}`, BOTH, { click: ['Table'] })
      add(`game-foe-${field}-phone`, 'game', s[field], `/games/${s[field]}`, BOTH, { view: PHONE, click: ['Table'] })
    }
    // A hit on that foe before anyone knows, as its card in the chat (VTTER-371), and what the GM can do to it at any time.
    add('game-foe-kept-chat', 'game', s.kept, `/games/${s.kept}`, BOTH, { click: ['Chat'] })
    add('game-foe-kept-phone-chat', 'game', s.kept, `/games/${s.kept}`, ['player'], { view: PHONE, click: ['Chat'] })
    add('game-foe-kept', 'game', s.kept, `/games/${s.kept}`, ['gm'], { click: ['GM', 'Fight'] })
    add('game-foe-secret-by-hand', 'game', s.secret, `/games/${s.secret}`, ['gm'], { click: ['GM', 'Fight', BY_HAND] })
    // A wall that stands on the map (VTTER-372), and the list of tokens that says what it is.
    add('game-turn-standing', 'game', s.standing, `/games/${s.standing}`, ['gm', 'player'], { click: [TOKENS] })
    add('game-turn-standing-close', 'game', s.standing, `/games/${s.standing}`, ['player'], { click: [ZOOM, ZOOM, ZOOM, ZOOM] })
    // A round as it starts (VTTER-360): a hand to roll for beside the foes' open ones, who draws it, a hand drawn by itself in the next round.
    // How a fight ends shows only to someone who was watching, so no picture has it.
    for (const field of ['drawing', 'nextRound']) {
      add(`game-round-${field}`, 'game', s[field], `/games/${s[field]}`, BOTH)
      add(`game-round-${field}-phone`, 'game', s[field], `/games/${s[field]}`, BOTH, { view: PHONE })
    }
    add('game-round-drawing-others', 'game', s.drawing, `/games/${s.drawing}`, BOTH, { click: [OTHERS] })
    add('game-round-dice', 'game', s.nextRound, `/games/${s.nextRound}`, ['player'], { click: ['Dice'] })
    add('game-round-dice-phone', 'game', s.nextRound, `/games/${s.nextRound}`, ['player'], { view: PHONE, click: ['Dice'] })
    // Enemies the GM put on the map and took off it (VTTER-305): the list, the panel, placing one, and the foes in the fight.
    add('game-map-enemies', 'game', s.setUp, `/games/${s.setUp}`, BOTH, { click: [TOKENS] })
    add('game-map-enemies-phone', 'game', s.setUp, `/games/${s.setUp}`, ['gm'], { view: PHONE, click: [TOKENS] })
    add('game-map-enemies-gm', 'game', s.setUp, `/games/${s.setUp}`, ['gm'], { click: ['GM', 'Enemies'] })
    add('game-map-enemies-phone-gm', 'game', s.setUp, `/games/${s.setUp}`, ['gm'], { view: PHONE, click: ['GM', 'Enemies'] })
    add('game-map-enemies-fight', 'game', s.setUp, `/games/${s.setUp}`, ['gm'], { click: ['GM', 'Fight'] })
    // Adding to the fight that is on (VTTER-353): who may join, tapped and counted out, and one who has joined, at the end of the turn bar.
    add('game-add', 'game', s.setUp, `/games/${s.setUp}`, ['gm'], { click: [ADD_FIGHTERS, LIST, TO_ADD] })
    add('game-add-list', 'game', s.setUp, `/games/${s.setUp}`, ['gm'], { click: [ADD_FIGHTERS, LIST, MORE_FOES] })
    add('game-add-phone', 'game', s.setUp, `/games/${s.setUp}`, ['gm'], { view: PHONE, click: [ADD_FIGHTERS] })
    add('game-add-phone-list', 'game', s.setUp, `/games/${s.setUp}`, ['gm'], { view: PHONE, click: [ADD_FIGHTERS, MORE_FOES] })
    add('game-add-sideways', 'game', s.setUp, `/games/${s.setUp}`, ['gm'], { view: SIDEWAYS, click: [ADD_FIGHTERS] })
    add('game-joined', 'game', s.setUp, `/games/${s.setUp}`, BOTH, { click: [LAST_TURN] })
    add('game-joined-phone', 'game', s.setUp, `/games/${s.setUp}`, BOTH, { view: PHONE, click: [LAST_TURN] })
    // Doors to open (VTTER-209): what a player beside one can do, and every one the GM can.
    add('game-doors', 'game', s.doors, `/games/${s.doors}`, BOTH, { click: [TOKENS, DOORS] })
    add('game-doors-phone', 'game', s.doors, `/games/${s.doors}`, BOTH, { view: PHONE, click: [TOKENS, DOORS] })
    // What everyone holds (VTTER-264): beside the stage on a computer, and from a turn in the turn bar on a phone.
    add('game-in-play-others', 'game', s.play, `/games/${s.play}`, BOTH, { click: [OTHERS] })
    add('game-in-play-phone-others-off', 'game', s.play, `/games/${s.play}`, ['player'], { view: PHONE, click: ['Table', OTHERS] })
    add('game-turn-under-way', 'game', s.styled, `/games/${s.styled}`, BOTH)
    add('game-turn-under-way-phone', 'game', s.styled, `/games/${s.styled}`, ['player'], { view: PHONE })
    add('game-check', 'game', s.checks, `/games/${s.checks}`, BOTH)
    add('game-check-gm', 'game', s.checks, `/games/${s.checks}`, ['gm'], { click: ['GM'] })
    add('game-check-phone', 'game', s.checks, `/games/${s.checks}`, BOTH, { view: PHONE })
    add('game-check-phone-chat', 'game', s.checks, `/games/${s.checks}`, BOTH, { view: PHONE, click: ['Chat'] })
    add('game-check-phone-gm', 'game', s.checks, `/games/${s.checks}`, ['gm'], { view: PHONE, click: ['GM', 'Checks'] })
    // The GM calls a check from the stage, in a fight and out of one, and dice that roll by themselves (VTTER-347).
    add('game-call', 'game', s.autoRolled, `/games/${s.autoRolled}`, ['gm'], { click: [CALL] })
    add('game-call-more', 'game', s.autoRolled, `/games/${s.autoRolled}`, ['gm'], { click: [CALL, 'More'] })
    add('game-call-phone', 'game', s.autoRolled, `/games/${s.autoRolled}`, ['gm'], { view: PHONE, click: [CALL] })
    add('game-call-sideways', 'game', s.autoRolled, `/games/${s.autoRolled}`, ['gm'], { view: SIDEWAYS, click: [CALL] })
    add('game-call-fight', 'game', s.play, `/games/${s.play}`, ['gm'], { click: [CALL] })
    add('game-call-rolled', 'game', s.autoRolled, `/games/${s.autoRolled}`, BOTH)
    add('game-call-results', 'game', s.autoRolled, `/games/${s.autoRolled}`, ['gm'], { click: [CALL, 'Results'] })
    add('game-call-phone-rolled', 'game', s.autoRolled, `/games/${s.autoRolled}`, BOTH, { view: PHONE })
    add('game-call-phone-results', 'game', s.autoRolled, `/games/${s.autoRolled}`, ['gm'], { view: PHONE, click: [CALL, 'Results'] })
    add('game-call-dice', 'game', s.autoRolled, `/games/${s.autoRolled}`, ['player'], { click: ['Dice'] })
    add('game-call-phone-dice', 'game', s.autoRolled, `/games/${s.autoRolled}`, ['player'], { view: PHONE, click: ['Dice'] })
    // Every way a roll can come out, with the number to meet and without, and an attack in a fight (VTTER-333).
    for (const field of ['results', 'targets']) {
      add(`game-roll-${field}`, 'game', s[field], `/games/${s[field]}`, BOTH)
      add(`game-roll-${field}-chat`, 'game', s[field], `/games/${s[field]}`, BOTH, { click: ['Chat'] })
      add(`game-roll-${field}-phone`, 'game', s[field], `/games/${s[field]}`, BOTH, { view: PHONE })
      add(`game-roll-${field}-phone-chat`, 'game', s[field], `/games/${s[field]}`, BOTH, { view: PHONE, click: ['Chat'] })
    }
    for (const field of ['hit', 'miss']) {
      add(`game-attack-${field}`, 'game', s[field], `/games/${s[field]}`, BOTH)
      add(`game-attack-${field}-chat`, 'game', s[field], `/games/${s[field]}`, ['player'], { click: ['Chat'] })
      add(`game-attack-${field}-phone-chat`, 'game', s[field], `/games/${s[field]}`, ['player'], { view: PHONE, click: ['Chat'] })
    }
    // A rest on offer, attitudes, allies and counters between scenes (VTTER-232).
    add('game-rest', 'game', s.rests, `/games/${s.rests}`, ['player'])
    add('game-rest-table', 'game', s.rests, `/games/${s.rests}`, BOTH, { click: ['Table'] })
    add('game-rest-phone', 'game', s.rests, `/games/${s.rests}`, ['player'], { view: PHONE })
    add('game-rest-phone-sheet', 'game', s.rests, `/games/${s.rests}`, ['player'], { view: PHONE, click: ['Sheet'] })
    add('game-rest-phone-table', 'game', s.rests, `/games/${s.rests}`, BOTH, { view: PHONE, click: ['Table'] })
    // Running the scenes (VTTER-156): one the GM made up, which has ended, and making up another.
    add('game-scene', 'game', s.scenes, `/games/${s.scenes}`, BOTH, { click: ['Table'] })
    add('game-scene-improvise', 'game', s.scenes, `/games/${s.scenes}`, ['gm'], { click: ['GM', 'Improvise a scene…'] })
    add('game-scene-phone', 'game', s.scenes, `/games/${s.scenes}`, ['gm'], { view: PHONE, click: ['GM'] })
    // The adventure's own prompts in a fight (VTTER-231): the GM opens one, a player's are open.
    add('game-prompts', 'game', s.prompts, `/games/${s.prompts}`, BOTH)
    add('game-prompts-open', 'game', s.prompts, `/games/${s.prompts}`, ['gm'], { click: ['What falls each round'] })
    add('game-prompts-phone', 'game', s.prompts, `/games/${s.prompts}`, BOTH, { view: PHONE })
    // The GM's panel, a part of it on a phone, the party with a sheet opened from it, its whole sheet, and the GM's look at the players' view (VTTER-233).
    add('game-in-play-gm', 'game', s.play, `/games/${s.play}`, ['gm'], { click: ['GM'] })
    add('game-in-play-gm-fight', 'game', s.play, `/games/${s.play}`, ['gm'], { click: ['GM', 'Fight'] })
    // What the GM may take back, named on the button (VTTER-337), where there is least room for it.
    add('game-in-play-gm-fight-phone', 'game', s.play, `/games/${s.play}`, ['gm'], { view: PHONE, click: ['GM', 'Fight'] })
    add('game-in-play-gm-values', 'game', s.play, `/games/${s.play}`, ['gm'], { click: ['GM', 'Values'] })
    add('game-in-play-phone-gm', 'game', s.play, `/games/${s.play}`, ['gm'], { view: PHONE, click: ['GM'] })
    add('game-in-play-phone-table', 'game', s.play, `/games/${s.play}`, BOTH, { view: PHONE, click: ['Table'] })
    add('game-in-play-sideways-gm', 'game', s.play, `/games/${s.play}`, ['gm'], { view: SIDEWAYS, click: ['GM'] })
    add('game-in-play-party-sheet', 'game', s.play, `/games/${s.play}`, BOTH, { click: ['Table', PARTY] })
    add('game-in-play-phone-table-open', 'game', s.play, `/games/${s.play}`, BOTH, { view: PHONE, click: ['Table', REST] })
    add('game-in-play-phone-party-sheet', 'game', s.play, `/games/${s.play}`, ['player'], { view: PHONE, click: ['Table', PARTY] })
    add('game-in-play-party-sheet-full', 'game', s.play, `/games/${s.play}`, ['gm'], { click: ['Table', PARTY, 'Full sheet'] })
    add('game-in-play-players-view', 'game', s.play, `/games/${s.play}`, ['gm'], { click: ["Players' view", 'Table'] })
    add('game-in-play-phone-players-view', 'game', s.play, `/games/${s.play}`, ['gm'], { view: PHONE, click: ["Players' view"] })
    add('game-paused-gm', 'game', s.paused, `/games/${s.paused}`, ['gm'], { click: ['GM', 'Adventure'] })
    add('game-rest-gm', 'game', s.rests, `/games/${s.rests}`, ['gm'], { click: ['GM', 'Story'] })
    add('game-scene-gm', 'game', s.scenes, `/games/${s.scenes}`, ['gm'], { click: ['GM'] })
    add('game-picture-phone-gm', 'game', s.pictures, `/games/${s.pictures}`, ['gm'], { view: PHONE, click: ['GM'] })
    add('game-picture', 'game', s.pictures, `/games/${s.pictures}`, BOTH)
    add('game-picture-phone', 'game', s.pictures, `/games/${s.pictures}`, BOTH, { view: PHONE })
    add('game-settings', 'gameSettings', s.game, `/games/${s.game}/settings`, BOTH)
    // A Game that isn't on the GameSet's default settings, with a fight under way (VTTER-220).
    add('game-styled', 'game', s.styled, `/games/${s.styled}`, BOTH, { click: ['Table'] })
    add('game-styled-settings', 'gameSettings', s.styled, `/games/${s.styled}/settings`, BOTH)
  }
  return list
}
