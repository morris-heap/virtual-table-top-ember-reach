// Fills the throwaway database through the API, the way the app would, so what it makes is always what this version of
// the API accepts. It names no game: characters, adventures, maps and foes come from whichever GameSets are shipped, so a
// new GameSet gets its own pictures with no change here. Prints the ids the screen list needs, as JSON.
//   node --import tsx seed.mjs <repo root> <API url>
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { PEOPLE, tokenFor } from './people.mjs'

const [root, api] = process.argv.slice(2)
const face = readFileSync(new URL('./face.webp', import.meta.url))
const load = path => import(pathToFileURL(join(root, path)).href)
const data = path => JSON.parse(readFileSync(join(root, 'data', path), 'utf8'))

/** `draw`, from 0 up to 1, is the first number the API draws for it (steady.mjs). */
async function send(who, method, path, body, draw) {
  const res = await fetch(api + path, {
    method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { Authorization: `Bearer ${tokenFor(PEOPLE[who])}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(draw === undefined ? {} : { 'x-next-draw': String(draw) }) },
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${path} as ${who}: ${res.status} ${text}`)
  return text ? JSON.parse(text) : null
}

/** What this version of the app refused. Its screens are left out and named in the report, and the rest still get pictures. */
const problems = []
async function make(out, field, build) {
  const id = uuid()
  try {
    await build(id)
    out[field] = id
  } catch (err) {
    problems.push(err.message)
  }
}

/** Uploads the made-up portrait of an NPC or foe (VTTER-224). A version of the API from before portraits just has none. */
async function portrait(adventure, list, id) {
  try {
    const { url } = await send('gm', 'POST', `/adventures/${adventure}/portraits/${list}/${id}`, { contentType: 'image/webp', size: face.length })
    await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'image/webp' }, body: face })
  } catch { /* the picture of that version shows how it looked without */ }
}

/** Uploads two made-up scene images to an adventure (VTTER-223), and gives their ids. An API from before them gives none. */
async function sceneImages(adventure) {
  const ids = []
  try {
    for (const name of ['The way in', 'The way out']) {
      const { url, image } = await send('gm', 'POST', `/adventures/${adventure}/images`, { contentType: 'image/webp', size: face.length, name })
      await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'image/webp' }, body: face })
      ids.push(image.id)
    }
  } catch { /* the picture of that version shows how it looked without */ }
  return ids
}

/**
 * What only this version can do, done after everything else. The dice and cards come from one fixed run of random numbers,
 * so one more request in the middle would deal the two versions different cards.
 */
const last = []
/** After even that, so the pictures from before it keep their cards. */
let doors = async () => {}
/** And last of all, for the same reason. */
let moves = async () => {}
/** Kept for last too: rounds of a fight draw many cards. */
let rounds = async () => {}
let shapes = async () => {}
let secrets = async () => {}

/** The GM starts the Game's adventure (VTTER-230), which opens its first scene. A version from before that is brought to the same place by hand. */
async function begin(live, sceneId) {
  const { rev } = await send('gm', 'GET', live)
  try {
    return await send('gm', 'POST', `${live}/start`, { rev })
  } catch {
    const table = await send('gm', 'POST', live, { rev, stage: { sceneId } })
    return table.tokens ? await send('gm', 'POST', live, { rev: table.rev, tokens: { action: 'session' } }) : table
  }
}

let made = 0
/** The same ids on every run. */
const uuid = () => `00000000-0000-4000-8000-${String(++made).padStart(12, '0')}`

// People, and who knows whom.
const ids = {}
for (const [who, p] of Object.entries(PEOPLE)) {
  ids[who] = (await send(who, 'PUT', '/profile', { displayName: p.name, gameMaster: who === 'gm', findable: true })).playerId
}
await send('gm', 'PUT', `/friends/${ids.player}`)
await send('player', 'PUT', `/friends/${ids.gm}`)
for (const who of ['gm', 'player']) await send('guest', 'PUT', `/friends/${ids[who]}`)
await send('gm', 'POST', `/friends/${ids.player}/messages`, { text: 'Ready for tonight?' })
await send('player', 'POST', `/friends/${ids.gm}/messages`, { text: 'Yes. Bringing snacks.' })

// Characters: the ready-made ones, two for the player and one for the GM.
const { premadeOf } = await load('app/src/engine/premade.ts')
const readyMade = premadeOf(data('map.json').defaultGameSet).map(p => p.sheet)
const sheets = readyMade.length ? readyMade : [{ name: 'Test Character' }]
const characters = {}
for (const [who, some] of [['player', sheets.slice(0, 2)], ['gm', sheets.slice(2, 3)]]) {
  characters[who] = []
  for (const sheet of some) {
    const id = uuid()
    await send(who, 'PUT', `/characters/${id}`, sheet)
    characters[who].push(id)
  }
}

const { gameSets } = await load('app/src/engine/gameSets.ts')
const { generateMap } = await load('app/src/engine/mapGen.ts')
const { liveDefinition } = await load('api/src/live-props.ts')
const { newMap } = await load('app/src/engine/mapModel.ts')
const { distance, hexCount, neighbours } = await load('app/src/engine/hex.ts')
const { closedHexes, pieceRulesOf } = await load('app/src/engine/pieces.ts')
const shipped = data('gamesets/shipped.json').gameSets
const builtIns = data('gamesets/built-ins.json').adventures
const defaultSet = data('map.json').defaultGameSet
const { mapsPerUser } = data('map.json').limits

/** A fight on the map with foes on every side, at the turn of the character the player `brings`, or of whoever `turnOf` picks from the fight. */
async function ontoTheirTurn(out, id, name, turnOf, brings = characters.player[0], gmBrings) {
  await out.newGame(id, name, false)
  if (gmBrings) await send('gm', 'PUT', `/games/${id}/character`, { characterId: gmBrings })
  if (brings !== characters.player[0]) await send('player', 'PUT', `/games/${id}/character`, { characterId: brings })
  const live = `/games/${id}/live`
  let now = await begin(live, 'arrival')
  const change = async (who, body, draw) => (now = await send(who, 'POST', live, { rev: now.rev, ...body }, draw))
  await change('gm', { stage: { sceneId: 'arrival', mapId: out.aimMap } })
  await change('gm', { show: { pieces: now.pieces.filter(p => p.shown === false && !p.concealed).map(p => p.id), shown: true } })
  await change('gm', { fight: { do: 'start', foes: [], tokens: now.fightSetup.tokens.map(t => t.id), setup: {} } })
  const theirs = turnOf ? turnOf(now.fight) : brings
  // Cards are played until it is their turn.
  for (let n = 0; n < 40 && (now.fight.active !== theirs || (theirs === brings && now.fight.can.begin.length)); n++) {
    const { can } = now.fight
    await change('gm', { fight: can.draw.length ? { do: 'draw', hand: can.draw[0] } : can.begin.length ? { do: 'begin', entity: can.begin.includes(theirs) ? theirs : can.begin[0] }
      : now.fight.active ? { do: 'endTurn' } : can.finish ? { do: 'finish' } : can.play.length ? { do: 'play', hand: can.play[0].hand, card: can.play[0].card } : { do: 'endRound' } })
  }
  return { change, table: now }
}

const sets = []
for (const [index, set] of gameSets().entries()) {
  const out = { id: set.id, dice: !!shipped[set.id]?.table?.dice?.length }
  sets.push(out)
  // A map: the last of the GameSet's generators, which is its fullest, or a blank one.
  if (index < mapsPerUser) {
    const generator = set.generators?.at(-1)
    const map = generator ? generateMap(generator.id, 'The first map', 'small', 'screens', undefined, undefined, set.id) : newMap('The first map', 'small', undefined, undefined, set.id)
    // A foe on it for the stage, near the start, where the GameSet has a type that names one of the adventure's (VTTER-112).
    const rules = shipped[set.id]?.map
    const foe = builtIns.find(a => (a.gameSet ?? defaultSet) === set.id)?.enemies[0]
    const type = rules?.types?.find(t => t.ref && rules.pieces?.names[t.ref.field] === 'enemies')
    const start = map.objects.find(o => o.type === 'start')?.at[0]
    if (foe && type && start !== undefined) {
      const ground = map.objects.find(o => o.kind === 'space')
      map.objects.push({ id: 'screens-foe', kind: 'entity', type: type.id, name: '', ...(ground ? { on: ground.id } : {}), at: [start + 2, 1], ref: { [type.ref.field]: foe.id } })
    }
    out.layers = map.objects.some(o => o.on)
    await make(out, 'map', id => send('gm', 'PUT', `/maps/${id}`, map))
    // And one with foes alike near the start, one of them farther off, for picking who to attack (VTTER-240).
    if (set.id === defaultSet && foe && type && start !== undefined) last.push(async () => {
      const closed = closedHexes(pieceRulesOf(set.id), map)
      const floor = Array.from({ length: hexCount(map) }, (_, h) => h).filter(h => !closed.has(h))
      const away = n => floor.filter(h => distance(map, start, h) === n)
      const hexes = [away(1)[0], away(1).at(-1), away(4)[0]].filter(h => h !== undefined)
      const objects = [...map.objects.filter(o => o.id !== 'screens-foe'), ...hexes.map((h, i) => ({ id: `screens-foe-${i}`, kind: 'entity', type: type.id, name: '', at: [h, 1], ref: { [type.ref.field]: foe.id } }))]
      await make(out, 'aimMap', id => send('gm', 'PUT', `/maps/${id}`, { ...map, name: 'Foes on every side', objects }))
      if (!out.aimMap || !out.adventure) return
      await make(out, 'aiming', id => ontoTheirTurn(out, id, 'Picking who to attack'))
    })
  }
  if (!shipped[set.id]?.adventure) continue

  // An adventure of the GM's own, shared with friends. A built-in of this GameSet lends its foes and people.
  const source = builtIns.find(a => (a.gameSet ?? defaultSet) === set.id)
  out.builtIn = source?.id
  const foes = source?.enemies ?? []
  const npcs = source?.npcs ?? []
  const story = {
    gameSet: set.id, title: 'The first adventure', summary: 'What the players hear before they start.', visibility: 'friends',
    hooks: ['A reason to go.'], enemies: foes, npcs,
    scenes: [
      {
        id: 'arrival', title: 'Arrival', type: 'social', readAloud: 'What the GM reads out.', gmNotes: 'What only the GM knows.',
        checks: [], rewards: [{ id: 'purse', kind: 'treasure', text: 'A small purse.' }],
        enemies: foes.slice(0, 2).map(f => ({ id: f.id, count: 2 })), npcs: npcs.slice(0, 1).map(n => n.id),
        stage: out.map ? { kind: 'map', map: { source: 'own', id: out.map } } : { kind: 'none' },
      },
      { id: 'the-end', title: 'The end', type: 'social', readAloud: 'How it ends.', gmNotes: '' },
    ],
  }
  await make(out, 'adventure', id => send('gm', 'PUT', `/adventures/${id}`, story))
  // The first of each has a portrait and the rest don't, so both looks are pictured.
  if (out.adventure && foes[0]) last.push(() => portrait(out.adventure, 'enemies', foes[0].id))
  if (out.adventure && npcs[0]) last.push(() => portrait(out.adventure, 'npcs', npcs[0].id))
  await make(out, 'mythos', id => send('gm', 'PUT', `/mythos/${id}`, {
    gameSet: set.id, title: 'The first world', summary: 'Where it all takes place.', visibility: 'friends',
    entries: [
      { id: 'harbor', type: 'region', name: 'The harbor', text: 'Where ships come in.', gmNotes: 'What is under it.' },
      { id: 'keeper', type: 'figure', name: 'The keeper', text: 'Minds the harbor.', gmNotes: '' },
    ],
  }))
  // The map belongs to that Mythos (VTTER-340). Only that is new, so the map keeps its id.
  if (out.map && out.mythos) last.push(async () => { const { id: _id, createdAt: _c, updatedAt: _u, ...map } = await send('gm', 'GET', `/maps/${out.map}`); await send('gm', 'PUT', `/maps/${out.map}`, { ...map, mythosId: out.mythos }) })
  await make(out, 'saga', id => send('gm', 'PUT', `/sagas/${id}`, {
    gameSet: set.id, title: 'The first saga', summary: 'Adventures in order.', visibility: 'friends', mythosId: out.mythos ?? null,
    adventures: [...(source ? [{ source: 'builtin', id: source.id }] : []), ...(out.adventure ? [{ source: 'own', id: out.adventure }] : [])],
  }))
  // One Saga in no Mythos, and one whose Mythos and one of its adventures were deleted (VTTER-319).
  await make(out, 'looseSaga', id => send('gm', 'PUT', `/sagas/${id}`, { gameSet: set.id, title: 'Odd jobs', summary: '', visibility: 'private', adventures: [] }))
  await make(out, 'lostSaga', async id => {
    const gone = uuid()
    await send('gm', 'PUT', `/mythos/${gone}`, { gameSet: set.id, title: 'A deleted world', summary: '', visibility: 'private', entries: [] })
    await send('gm', 'PUT', `/adventures/${gone}`, { ...story, title: 'A deleted adventure', scenes: [], enemies: [], npcs: [] })
    await send('gm', 'PUT', `/sagas/${id}`, { gameSet: set.id, title: 'What was left', summary: 'Its Mythos is gone.', visibility: 'private', mythosId: gone, adventures: [{ source: 'own', id: gone }] })
    await send('gm', 'DELETE', `/mythos/${gone}`)
    await send('gm', 'DELETE', `/adventures/${gone}`)
  })
  if (!out.adventure) continue

  // Two Games of it: one as it starts, and one in play, with a scene on the stage and a fight where the GameSet has them.
  const game = async (id, name, listed, settings) => {
    await send('gm', 'PUT', `/games/${id}`, { name: `${name} (${set.label})`, adventure: { source: 'own', id: out.adventure }, visibility: 'public', solo: false, listed, settings })
    await send('gm', 'PUT', `/games/${id}/members/${ids.player}`)
    // A character doesn't name its GameSet yet, so each one is the default GameSet's (VTTER-143).
    if (set.id === defaultSet) await send('player', 'PUT', `/games/${id}/character`, { characterId: characters.player[0] })
  }
  out.newGame = game
  await make(out, 'game', id => game(id, 'New Game', true))
  await make(out, 'play', async id => {
    await game(id, 'Game in play', false)
    const live = `/games/${id}/live`
    let table = await begin(live, 'arrival')
    // The foe on the map and the NPC in the scene, shown to the player.
    const token = table.pieces?.find(p => p.shown === false && !p.concealed)
    if (token) table = await send('gm', 'POST', live, { rev: table.rev, show: { pieces: [token.id], shown: true } })
    last.push(async () => {
      const { rev, people } = await send('gm', 'GET', live)
      if (people?.[0]) await send('gm', 'POST', live, { rev, person: { id: people[0].personId, shown: true } })
    })
    await send('player', 'POST', `/games/${id}/log`, { text: 'I look around.' })
    const setup = table.fightSetup
    if (!setup?.scene.length) return
    let now = table
    const change = async (who, body) => { now = await send(who, 'POST', live, { rev: now.rev, ...body }) }
    // Everyone holds cards, and the player a card up their sleeve and some tokens, where the GameSet has them. A player dealt
    // too few cards to put one there starts the fight again: how many come is chance.
    for (let tries = 0; tries < 5; tries++) {
      if (tries) await change('gm', { fight: { do: 'end' } })
      await change('gm', { fight: { do: 'start', foes: setup.scene, setup: Object.fromEntries(setup.setup.map(s => [s.game, s.options[0].id])) } })
      const { draw } = now.fight.can
      for (const hand of draw) await change('gm', { fight: { do: 'draw', hand } })
      if (!draw.length || (await send('player', 'GET', live)).fight.can.hold.length > 1) break
    }
    const tokens = liveDefinition(set.id).character.find(p => p.type === 'tokens')
    const id0 = characters.player[0]
    if (tokens) await change('gm', { character: { id: id0, set: { [tokens.id]: Object.fromEntries(tokens.colours.map((c, i) => [c.id, Math.max(0, 3 - i * 2)])) } } })
    // And the table's own tokens, such as a pot everyone sees, where the GameSet has any.
    const pot = liveDefinition(set.id).table.find(p => p.type === 'tokens')
    if (pot) await change('gm', { table: { [pot.id]: Object.fromEntries(pot.colours.map((c, i) => [c.id, i < 2 ? 1 : 0])) } })
    now = await send('player', 'GET', live)
    const spare = now.fight.can.hold.at(-1)
    if (spare && now.fight.can.hold.length > 1) await change('player', { fight: { do: 'hold', hand: spare.hand, card: spare.card } })
  })
  // And a fight in a Game with the last option of each of the GameSet's settings, not the default (VTTER-220).
  const settings = Object.entries(shipped[set.id].character?.gameSettings ?? {}).map(([id, s]) => [id, Object.keys(s.options).at(-1)])
  if (settings.length) await make(out, 'styled', async id => {
    await game(id, 'Another way to play', false, Object.fromEntries(settings))
    const live = `/games/${id}/live`
    const table = await begin(live, 'arrival')
    if (!table.fightSetup?.scene.length) return
    let now = table
    const change = async (who, body) => { now = await send(who, 'POST', live, { rev: now.rev, ...body }) }
    await change('gm', { fight: { do: 'start', foes: table.fightSetup.scene, setup: {} } })
    // Its first turn is under way, for the turn bar (VTTER-262), where the GameSet's turns come from cards.
    for (const hand of now.fight.can.draw) await change('gm', { fight: { do: 'draw', hand } })
    // The foes' turns before the player's are taken for them, so the picture is of the player's whatever was dealt.
    for (let n = 0; n < 20 && now.fight?.active !== characters.player[0]; n++) {
      now = await send('player', 'GET', live)
      const card = now.fight.can.play.find(c => !c.sleeved)
      if (card) await change('player', { fight: { do: 'play', hand: card.hand, card: card.card } })
      else now = await send('gm', 'GET', live)
      const { active, can: { begin, finish, play } } = now.fight
      if (begin.length) await change(card ? 'player' : 'gm', { fight: { do: 'begin', entity: begin[0] } })
      else if (active || card) { if (active !== characters.player[0]) await change('gm', { fight: { do: 'endTurn' } }) }
      else if (finish || play.length) await change('gm', { fight: finish ? { do: 'finish' } : { do: 'play', hand: play[0].hand, card: play[0].card } })
      else break
    }
  })
  // And a fighter out of play on the map, in a fight started from the tokens on it, and one not started yet (VTTER-306). An API
  // from before that starts it from the scene's list.
  if (set.id === defaultSet && out.map) last.push(async () => {
    const onMap = async (id, name) => {
      await game(id, name, false)
      const live = `/games/${id}/live`
      const table = await begin(live, 'arrival')
      return { live, table, token: table.pieces?.find(p => p.shown === false && !p.concealed) }
    }
    // The one not started is in a scene with no foes of its own, on a map that has some to pick (VTTER-352).
    await make(out, 'ready', async id => {
      const { live, table } = await onMap(id, 'Before the fight')
      if (out.aimMap) await send('gm', 'POST', live, { rev: table.rev, stage: { sceneId: 'the-end', mapId: out.aimMap } })
    })
    await make(out, 'beaten', async id => {
      const { live, table, token } = await onMap(id, 'One is out of the fight')
      if (!token || !table.fightSetup) return
      // The start shows the players its tokens (VTTER-352). A version from before that leaves them hidden.
      let now = table
      const who = now.fightSetup.tokens ? { foes: now.fightSetup.scene.slice(1), tokens: now.fightSetup.tokens.map(t => t.id) } : { foes: now.fightSetup.scene }
      now = await send('gm', 'POST', live, { rev: now.rev, fight: { do: 'start', ...who, show: true, setup: {} } })
      const theirs = now.fight.correct.find(c => now.fight.tokens?.[c.entity] === token.id)
      if (theirs) await send('gm', 'POST', live, { rev: now.rev, fight: { do: 'correct', entity: theirs.entity, property: theirs.property, value: 0 } })
    })
  })
  // And a slide deck on the last scene, shown to the players in a Game of its own (VTTER-223).
  last.push(async () => {
    const imageIds = await sceneImages(out.adventure)
    if (imageIds.length) {
      story.scenes.at(-1).stage = { kind: 'slides', imageIds }
      await send('gm', 'PUT', `/adventures/${out.adventure}`, story)
    }
    await make(out, 'pictures', async id => {
      await game(id, 'A picture on the stage', false)
      const live = `/games/${id}/live`
      const { rev } = await begin(live, 'arrival')
      const table = await send('gm', 'POST', live, { rev, stage: { sceneId: 'the-end' } })
      if (table.stage.slides) await send('gm', 'POST', live, { rev: table.rev, slide: { shown: true } })
    })
  })
  // And one Game between sessions, and one whose adventure is over (VTTER-230).
  last.push(async () => {
    for (const [field, name, step] of [['paused', 'Between sessions', 'pause'], ['finished', 'All done', 'end']]) {
      await make(out, field, async id => {
        await game(id, name, false)
        const { rev } = await begin(`/games/${id}/live`, 'arrival')
        await send('gm', 'POST', `/games/${id}/live/${step}`, { rev })
      })
    }
  })
  // And a check the GM called for (VTTER-228): one rolled, and one the player is asked for now, in a Game of its own. An API
  // from before checks shows that Game without them.
  const rules = shipped[set.id].adventure?.checks
  if (rules && set.id === defaultSet) last.push(async () => {
    const { attribute, skill } = rules.default
    const dc = rules.difficulties.at(1).dc
    const check = { id: 'look', label: 'Notice what is wrong', attribute, skill, dc, kind: 'group' }
    story.scenes[0].checks = [check]
    await send('gm', 'PUT', `/adventures/${out.adventure}`, story)
    await make(out, 'checks', async id => {
      await game(id, 'A check at the table', false)
      const live = `/games/${id}/live`
      const post = async (who, body) => send(who, 'POST', live, { rev: (await send(who, 'GET', live)).rev, ...body })
      await begin(live, 'arrival')
      const characterId = characters.player[0]
      const call = { label: check.label, attribute, skill, dc, kind: 'single', characterIds: [characterId], ups: 0, downs: 1 }
      const tokens = liveDefinition(set.id).character.find(p => p.type === 'tokens')
      if (tokens) await post('gm', { character: { id: characterId, set: { [tokens.id]: Object.fromEntries(tokens.colours.map(c => [c.id, 1])) } } })
      try {
        const { rev } = await post('gm', { check: { do: 'call', call } })
        await post('player', { check: { do: 'roll', n: rev, characterId } })
        await post('gm', { check: { do: 'call', call: { ...call, label: 'Read the keeper', skill: null } } })
      } catch { /* the picture of that version shows how it looked without */ }
    })
  })
  // And a rest on offer between scenes, with an NPC whose attitude the players know and a foe who has come over to them
  // (VTTER-232), where the GameSet has them. An API from before them shows that Game without.
  const between = shipped[set.id].adventure
  if (between?.rests && set.id === defaultSet) last.push(async () => {
    story.counters = [{ id: 'storm', label: 'The storm', max: 4, rests: { [between.rests[0].id]: 1 }, notes: [{ at: 1, text: 'What the GM reads as it gets here.' }] }]
    await send('gm', 'PUT', `/adventures/${out.adventure}`, story)
    await make(out, 'rests', async id => {
      await game(id, 'A rest between scenes', false)
      const live = `/games/${id}/live`
      const post = async (who, body) => send(who, 'POST', live, { rev: (await send(who, 'GET', live)).rev, ...body })
      const { people } = await begin(live, 'arrival')
      if (people?.[0]) await post('gm', { person: { id: people[0].personId, shown: true } })
      try {
        if (people?.[0]) await post('gm', { cast: { list: 'npcs', id: people[0].personId, shown: true } })
        const { allies } = between.attitudes ?? {}
        if (allies && foes[0]) {
          await post('gm', { cast: { list: 'enemies', id: foes[0].id, attitude: allies.from } })
          await post('gm', { cast: { list: 'enemies', id: foes[0].id, ally: { characterId: characters.player[0], on: true } } })
        }
        await post('gm', { counter: { id: 'storm', value: 1 } })
        await post('gm', { rest: { do: 'offer', id: between.rests[0].id } })
      } catch { /* the picture of that version shows how it looked without */ }
    })
  })
  // And a scene the GM made up at the table, which has ended (VTTER-156). An API from before that stays in the first scene.
  if (set.id === defaultSet) last.push(() => make(out, 'scenes', async id => {
    await game(id, 'Off the written path', false)
    const live = `/games/${id}/live`
    let { rev, people } = await begin(live, 'arrival')
    // The players met an NPC in the scene before it (VTTER-350).
    if (people?.[0]) ({ rev } = await send('gm', 'POST', live, { rev, person: { id: people[0].personId, shown: true } }))
    try {
      const open = await send('gm', 'POST', live, { rev, scene: { do: 'open', end: true, title: 'Over the rooftops', readAloud: 'Tiles skitter away under your boots.', gmNotes: 'They chase the keeper. Nobody falls far.' } })
      await send('gm', 'POST', live, { rev: open.rev, scene: { do: 'end' } })
    } catch { /* the picture of that version shows how it looked without */ }
  }))
  // And a fight with the adventure's own prompts showing (VTTER-231): the GM's, everyone's and one about the player's character.
  // An API from before them drops them.
  if (set.id === defaultSet) last.push(() => make(out, 'prompts', async id => {
    await game(id, 'The adventure\'s own rules', false)
    const live = `/games/${id}/live`
    let now = await begin(live, 'arrival')
    if (!now.fightSetup?.scene.length) return
    const change = async body => { now = await send('gm', 'POST', live, { rev: now.rev, ...body }) }
    await change({ fight: { do: 'start', foes: now.fightSetup.scene, setup: {} } })
    // One the sheet shows, not one that only the rules keep.
    const known = shipped[set.id].character?.live?.properties.find(p => p.id === 'conditions')?.options ?? []
    const condition = now.fight.conditions.find(c => known.includes(c)) ?? now.fight.conditions[0]
    // In a scene no other Game fights in, so only this one shows them.
    const scene = 'the-end'
    await change({ stage: { sceneId: scene, mapId: out.map ?? null } })
    story.prompts = [
      { id: 'each-round', title: 'What falls each round', text: 'What the GM does as each round starts.', when: { scene, everyRound: true } },
      { id: 'his-turn', title: 'What the foe does', text: 'What the GM does on its turns.', when: { scene, foe: { id: foes[0].id } } },
      { id: 'for-all', title: 'What everyone sees', text: 'A rule that everyone at the table reads.', to: 'everyone', when: { scene, round: 1 } },
      { id: 'for-one', title: 'What one character can do', text: 'What the player of that character reads.', to: 'character', mark: 'Held fast', when: { scene, character: { has: condition } } },
    ]
    await send('gm', 'PUT', `/adventures/${out.adventure}`, story)
    await change({ fight: { do: 'condition', entity: characters.player[0], condition, on: true } })
  }))
  // And enemies the GM put on the map and took off it, some of them not in the fight that is on (VTTER-305). An API from before
  // that shows the map as it was saved.
  if (set.id === defaultSet && out.map) last.push(() => make(out, 'setUp', async id => {
    await game(id, 'Enemies added to the map', false)
    const live = `/games/${id}/live`
    let now = await begin(live, 'arrival')
    const change = async body => { now = await send('gm', 'POST', live, { rev: now.rev, ...body }) }
    const [token] = now.pieces?.filter(p => p.shown === false && !p.concealed) ?? []
    if (!token || !now.fightSetup) return
    try {
      const { types, foes: [first, second = first] } = now.enemies
      const add = (foe, count, at) => ({ pieces: { do: 'add', type: types[0].id, id: foe.id, count, at } })
      await change(add(second, 3, token.at))
      await change({ show: { pieces: now.pieces.filter(p => p.id.startsWith('a:')).slice(0, 1).map(p => p.id), shown: true } })
      await change(add(first, 1, token.at))
      await change({ pieces: { do: 'remove', piece: token.id } })
      await change({ fight: { do: 'start', foes: [], tokens: now.pieces.filter(p => p.id.startsWith('a:')).slice(-1).map(p => p.id), setup: {} } })
      // One joins once it is under way (VTTER-353).
      await change({ fight: { do: 'enter', tokens: now.pieces.filter(p => p.id.startsWith('a:')).slice(0, 1).map(p => p.id), show: true } })
    } catch { /* the picture of that version shows how it looked without */ }
  }))
  // And a character standing where the most doors are in reach (VTTER-209), one of them a secret one the GM showed. A version
  // from before that has no doors to open.
  if (set.id === defaultSet && out.map) doors = () => make(out, 'doors', async id => {
    await game(id, 'Doors to open', false)
    const live = `/games/${id}/live`
    let now = await begin(live, 'arrival')
    const change = async (who, body) => { now = await send(who, 'POST', live, { rev: now.rev, ...body }) }
    await change('gm', { stage: { sceneId: 'arrival', mapId: out.map } })
    try {
      const { besideDoor, opens } = await load('app/src/engine/doors.ts')
      const map = await send('gm', 'GET', `/maps/${out.map}`)
      const all = map.objects.filter(o => opens(o, set.id))
      const closed = closedHexes(pieceRulesOf(set.id), map)
      const near = h => all.filter(o => besideDoor(map, o, h, 1)).length
      const [spot] = Array.from({ length: hexCount(map) }, (_, h) => h).filter(h => !closed.has(h)).sort((a, b) => near(b) - near(a) || a - b)
      await change('gm', { move: { piece: `c:${characters.player[0]}`, to: spot } })
      const secret = now.doors.find(d => d.can.includes('reveal'))
      if (secret) await change('gm', { openable: { id: secret.id, do: 'reveal' } })
    } catch { /* the picture of that version shows how it looked without */ }
  })
  // And a token moved on its turn (VTTER-354): the player's, and a foe's by the GM, with that foe's turn before it moves. In a version
  // from before that, a foe's move costs nothing.
  if (set.id === defaultSet) moves = async () => {
    if (!out.aimMap) return
    const map = await send('gm', 'GET', `/maps/${out.aimMap}`)
    const closed = closedHexes(pieceRulesOf(set.id), map)
    const foe = fight => Object.keys(fight.tokens).find(e => fight.tokens[e].endsWith('screens-foe-0'))
    for (const [field, name, who, turnOf, goes] of [['moved', 'After a move', 'player', undefined, true], ['foeTurn', 'A foe\'s turn', 'gm', foe, false], ['foeMoved', 'A foe that moved', 'gm', foe, true]]) await make(out, field, async id => {
      const { change, table } = await ontoTheirTurn(out, id, name, turnOf)
      if (!goes) return
      const token = table.fight.tokens[table.fight.active]
      const { at } = table.pieces.find(p => p.id === token)
      const to = Array.from({ length: hexCount(map) }, (_, h) => h).find(h => !closed.has(h) && distance(map, at, h) === 1 && !table.pieces.some(p => p.at === h))
      if (to !== undefined) await change(who, { move: { piece: token, to } })
    })
    // And a turn with tokens of every colour, for what each does (VTTER-374), and one with everybody asked to stake theirs, the GM playing
    // a character too. A version from before that has no such question, and shows the turn as it was.
    const tokens = liveDefinition(set.id).character.find(p => p.type === 'tokens')
    const full = tokens && { [tokens.id]: { ...Object.fromEntries(tokens.colours.map((c, i) => [c.id, i ? 1 : 3])), ...(tokens.apart ? { [tokens.apart.id]: 1 } : {}) } }
    if (tokens) await make(out, 'holding', async id => {
      const { change } = await ontoTheirTurn(out, id, 'Something of everything')
      await change('gm', { character: { id: characters.player[0], set: full } })
    })
    const together = Object.keys(data('gamesets/fights.json').gameSets[set.id].combat.agree ?? {})[0]
    if (tokens) await make(out, 'together', async id => {
      const { change } = await ontoTheirTurn(out, id, 'Everyone in', undefined, characters.player[0], characters.gm?.[0])
      for (const c of [characters.player[0], characters.gm?.[0]].filter(Boolean)) await change('gm', { character: { id: c, set: full } })
      const now = await change('gm', { character: { id: characters.player[0], set: full } })
      const a = together && now.fight.can.actions.find(x => x.action === together) ? now : await send('player', 'GET', `/games/${id}/live`)
      const can = a.fight.can.actions.find(x => x.action === together)
      if (can) await change('player', { fight: { do: 'act', entity: can.entity, action: together, target: can.targets[0] } })
    })
    // And what a player may know of a foe only while something tells them (VTTER-359): their other character's turn, having
    // taken the action that tells. A version from before that has none, and shows the turn as it was.
    await make(out, 'told', async id => {
      const { change, table } = await ontoTheirTurn(out, id, 'Told more of the foes', undefined, characters.player[1])
      const { combat, version: { actions } } = data('gamesets/fights.json').gameSets[set.id]
      const knows = Object.values(combat.show).flat().map(r => r.knows).filter(Boolean)
      const tells = table.fight.can.actions.find(a => a.entity === table.fight.active && actions[a.action]?.steps?.some(s => s.do === 'apply' && knows.includes(s.condition)))
      if (tells) await change('player', { fight: { do: 'act', entity: tells.entity, action: tells.action } })
    })
    // And what the later stages of what a character has can do (VTTER-359): their list, a rule asking where a token goes, and an answer
    // to an attack before its target rolls. A version from before that has none of it, so these are new screens.
    const { combat, version } = data('gamesets/fights.json').gameSets[set.id]
    const { fields } = combat.characters
    const given = Object.entries(version.actions).filter(([, a]) => typeof a.grantedBy === 'object' && fields[Object.keys(a.grantedBy)[0]]?.slug)
    // Their other character for as long as it takes, so no list of characters grows: a fight keeps what it began with.
    const [, who] = characters.player
    const having = async ([key, what]) => {
      // The last of whatever comes in order, such as a stage.
      const last = Object.values(fields).filter(f => Array.isArray(f.lookup)).map(f => [f.sheet, f.lookup.at(-1).id])
      await send('player', 'PUT', `/characters/${who}`, { ...sheets[1], ...Object.fromEntries(last), [fields[key].sheet]: what })
    }
    const goes = given.filter(([, a]) => a.steps?.some(s => s.do === 'move') && !/\btarget\b/.test(a.when)).at(-1)
    if (goes) {
      await having(Object.entries(goes[1].grantedBy)[0])
      await make(out, 'later', async id => { await ontoTheirTurn(out, id, 'A later stage', undefined, who) })
      await make(out, 'placing', async id => {
        const { change } = await ontoTheirTurn(out, id, 'Where they go', undefined, who)
        // One of each token, since it may need more than a fight starts them with.
        const tokens = liveDefinition(set.id).character.find(p => p.type === 'tokens')
        if (tokens) await change('gm', { character: { id: who, set: { [tokens.id]: Object.fromEntries(tokens.colours.map(c => [c.id, 1])) } } })
        let now = await change('player', { fight: { do: 'act', entity: who, action: goes[0] } })
        // What it is paid with is asked first, where it costs something they choose.
        for (let n = 0; n < 5 && now.fight.waiting?.options; n++) now = await change('player', { fight: { do: 'answer', value: now.fight.waiting.options[0] } })
      })
    }
    const answers = given.find(([name]) => combat.answers?.[name])
    if (answers) {
      await having(Object.entries(answers[1].grantedBy)[0])
      await make(out, 'answering', async id => {
        const { change, table } = await ontoTheirTurn(out, id, 'Before the roll', foe, who)
        const at = table.pieces.find(p => p.id === `c:${who}`).at
        const to = Array.from({ length: hexCount(map) }, (_, h) => h).find(h => !closed.has(h) && distance(map, at, h) === 1 && !table.pieces.some(p => p.at === h))
        await change('gm', { move: { piece: table.fight.tokens[table.fight.active], to } })
        await change('gm', { fight: { do: 'act', entity: table.fight.active, action: combat.answers[answers[0]][0], target: who } })
      })
    }
    await send('player', 'PUT', `/characters/${who}`, sheets[1])
  }
  // And an action of each shape that is set down on the map (VTTER-372), for their other character, who knows one of each. A
  // version without a shape has no picture of it.
  if (set.id === defaultSet) shapes = async () => {
    if (!out.aimMap) return
    const { combat, version: { actions } } = data('gamesets/fights.json').gameSets[set.id]
    // The list of named rows that grants them, such as `spells` for what a `spell` grants, and someone who has one.
    const [key, { sheet: field } = {}] = Object.entries(combat.characters.fields).find(([, f]) => f.slug && f.path === 'name') ?? []
    const caster = sheets.find(s => s[field]?.length)
    if (!caster) return
    out.shapes = {}
    for (const [id, { shape }] of Object.entries(combat.aims?.actions ?? {})) {
      const [by, name] = Object.entries(Object(actions[id]?.grantedBy))[0] ?? []
      if (by && key.startsWith(by) && shape && shape !== 'around') out.shapes[shape] ??= name
    }
    const [, who] = characters.player
    await send('player', 'PUT', `/characters/${who}`, { ...caster, [field]: Object.values(out.shapes).map(name => ({ ...caster[field][0], name })) })
    // And a wall as it stands, with their turn still going. A version without walls has the same table with none.
    await make(out, 'standing', async id => {
      const { change, table } = await ontoTheirTurn(out, id, 'What still stands', undefined, who)
      const raises = table.fight.can.actions.find(a => a.area?.kind === 'strip')
      if (!raises) return
      // In the middle of the map, where zooming in shows them: a room with floor all round.
      const map = await send('gm', 'GET', `/maps/${out.aimMap}`)
      const closed = closedHexes(pieceRulesOf(set.id), map)
      const middle = Math.floor(map.height / 2) * map.width + Math.floor(map.width / 2)
      const from = Array.from({ length: hexCount(map) }, (_, h) => h).filter(h => [h, ...neighbours(map, h)].every(n => !closed.has(n)))
        .sort((a, b) => distance(map, middle, a) - distance(map, middle, b))[0]
      const round = neighbours(map, from)
      const { [who]: own, ...others } = table.fight.tokens
      await change('gm', { move: { piece: own, to: from } })
      await change('gm', { move: { piece: Object.values(others)[0], to: round[3] } })
      await change('player', { fight: { do: 'act', entity: who, action: raises.action, hex: round[0], towards: round[1] } })
    })
    await make(out, 'shaping', async id => { await ontoTheirTurn(out, id, 'Where it lands', undefined, who) })
    await send('player', 'PUT', `/characters/${who}`, sheets[1])
  }
  // And a round as it starts (VTTER-360): a player who rolls for their hand, beside a foe with a card up its sleeve, and one whose
  // hand is drawn for them, in the round after the first. In a version from before that, somebody has to press each step.
  if (set.id === defaultSet) rounds = async () => {
    if (!out.aimMap) return
    for (const [field, name, auto] of [['drawing', 'A hand to roll for', false], ['nextRound', 'The next round', true]]) await make(out, field, async id => {
      await game(id, name, false)
      const live = `/games/${id}/live`
      let now = await begin(live, 'arrival')
      const change = async (who, body) => (now = await send(who, 'POST', live, { rev: now.rev, ...body }))
      if (auto) await change('player', { rolling: { draw: true } }).catch(() => { /* a version from before that has no such choice */ })
      await change('gm', { stage: { sceneId: 'arrival', mapId: out.aimMap } })
      await change('gm', { show: { pieces: now.pieces.filter(p => p.shown === false && !p.concealed).map(p => p.id), shown: true } })
      await change('gm', { fight: { do: 'start', ...(auto ? { foes: [], tokens: now.fightSetup.tokens.map(t => t.id) } : { foes: now.fightSetup.scene }), setup: {} } })
      const mine = hand => hand === characters.player[0]
      const drawFor = async hands => { for (const hand of hands) await change('gm', { fight: { do: 'draw', hand } }) }
      if (!auto) {
        await drawFor(now.fight.can.draw.filter(h => !mine(h)))
        // From a hand that has another to show beside it, where chance dealt one.
        const spare = now.fight.can.hold.find((c, i, all) => !mine(c.hand) && all.some((o, j) => j !== i && o.hand === c.hand))
        if (spare) await change('gm', { fight: { do: 'hold', hand: spare.hand, card: spare.card } })
        return
      }
      for (let n = 0; n < 60 && now.fight && now.fight.round < 2; n++) {
        const { can } = now.fight
        if (can.draw.length) await drawFor(can.draw)
        else await change('gm', { fight: can.begin.length ? { do: 'begin', entity: can.begin[0] } : now.fight.active ? { do: 'endTurn' } : can.finish ? { do: 'finish' }
          : can.play.length ? { do: 'play', hand: can.play[0].hand, card: can.play[0].card } : { do: 'endRound' } })
      }
    })
  }
  // And every way a check can come out (VTTER-333), in a Game where players see the number to meet and one where they don't.
  // An API from before that has no such setting, and shows them without.
  const { check: roller, table: called } = shipped[set.id].roller ?? {}
  if (rules && called && set.id === defaultSet) last.push(async () => {
    const [setting, { targets } = {}] = Object.entries(shipped[set.id].character?.gameSettings ?? {}).find(([, s]) => s.targets) ?? []
    for (const [field, name, settings] of [['results', 'How it came out'], ['targets', 'With the number to meet', setting && { [setting]: targets[0] }]]) await make(out, field, async id => {
      await game(id, name, false, settings).catch(() => game(id, name, false))
      const live = `/games/${id}/live`
      await begin(live, 'arrival')
      const post = async (who, body, draw) => send(who, 'POST', live, { rev: (await send(who, 'GET', live)).rev, ...body }, draw)
      const characterId = characters.player[0]
      const { attribute, skill } = rules.default
      const roll = async (dc, face, more) => {
        const { rev } = await post('gm', { check: { do: 'call', call: { label: 'Notice what is wrong', attribute, skill, dc, kind: 'single', characterIds: [characterId], ups: 0, downs: 0, ...more } } })
        await post('player', { check: { do: 'roll', n: rev, characterId } }, (face - 0.5) / roller.die)
        return (await send('gm', 'GET', live)).calls.called.at(-1).seats[0].result.total
      }
      const middle = Math.ceil(roller.die / 2)
      // Far out of reach, which also tells what this character adds.
      const total = await roll(40, middle)
      for (const d of roller.degrees) {
        if (d.natural) await roll(total, d.natural)
        else if (d.beatBy !== undefined) await roll(total - d.beatBy, middle)
        else if (d.missBy !== undefined) await roll(total + d.missBy, middle)
      }
      try { await roll(total, middle, { secret: true }) } catch { /* the picture of that version shows how it looked without */ }
      await post('gm', { check: { do: 'call', call: { label: 'Read the keeper', attribute, skill, dc: total, kind: 'single', characterIds: [characterId], ups: 0, downs: 0 } } })
    })
  })
  // And a check called for a party whose player has their dice roll by themselves (VTTER-347), with someone else still to roll.
  // An API from before that asks them both.
  if (rules && called && set.id === defaultSet) last.push(async () => {
    const characterId = uuid()
    await send('guest', 'PUT', `/characters/${characterId}`, sheets.at(3) ?? sheets[0])
    await make(out, 'autoRolled', async id => {
      await game(id, 'A check for everyone', false)
      await send('gm', 'PUT', `/games/${id}/members/${ids.guest}`)
      await send('guest', 'PUT', `/games/${id}/character`, { characterId })
      const live = `/games/${id}/live`
      await begin(live, 'arrival')
      const post = async (who, body, draw) => send(who, 'POST', live, { rev: (await send(who, 'GET', live)).rev, ...body }, draw)
      // Dice roll by themselves only for someone at the table.
      await send('player', 'PUT', `/games/${id}/presence`)
      try { await post('player', { rolling: { auto: true } }) } catch { /* the picture of that version shows both still to roll */ }
      const { attribute, skill } = rules.default
      await post('gm', { check: { do: 'call', call: { label: '', attribute, skill, dc: rules.difficulties.at(1).dc, kind: 'single', characterIds: [characters.player[0], characterId], ups: 0, downs: 0 } } }, 0.7)
      await send('player', 'PUT', '/presence')
    })
  })
  // And an attack made in a fight (VTTER-333): one roll that hits and, in a Game of its own, one that misses.
  const strike = data('gamesets/fights.json').gameSets[set.id]?.combat.practice?.action
  if (strike && set.id === defaultSet) last.push(async () => {
    if (!out.aimMap) return
    for (const [field, name, draw] of [['hit', 'An attack that hits', 0.72], ['miss', 'An attack that misses', 0.02]]) await make(out, field, async id => {
      const { change, table } = await ontoTheirTurn(out, id, name)
      const attack = table.fight.can.actions.find(a => a.action === strike && a.entity === characters.player[0] && a.targets?.length)
      if (!attack) return
      let now = await change('player', { fight: { do: 'act', entity: attack.entity, action: attack.action, target: attack.targets[0] } }, draw)
      // The rules may ask before a roll is settled. The first answer leaves it as it fell.
      for (let n = 0; n < 5 && now.fight.waiting?.options; n++) now = await change('player', { fight: { do: 'answer', value: now.fight.waiting.options[0] } })
    })
  })
  // And a foe with something only the GM reads until they show it (VTTER-370), part of the way there, and once it is shown.
  const { combat, version } = data('gamesets/fights.json').gameSets[set.id] ?? {}
  const [kind, secret] = Object.entries(combat?.show ?? {}).flatMap(([t, rules]) => rules.filter(r => r.once).map(r => [t, r]))[0] ?? []
  if (secret && set.id === defaultSet) secrets = async () => {
    const holder = foes.find(f => f[combat.foes.fields[secret.has]?.field])
    const [reveal] = Object.entries(version.actions).find(([, a]) => a.steps?.some(s => s.do === 'set' && s.property === secret.once)) ?? []
    const found = combat.correct?.[kind]?.find(r => r.has === secret.has)
    if (!holder || !reveal) return
    for (const [field, name] of [['secret', 'A foe with a secret'], ['revealed', 'A secret the GM showed'], ['kept', 'A hit before the secret is out']]) await make(out, field, async id => {
      await game(id, name, false)
      const live = `/games/${id}/live`
      let now = await begin(live, 'arrival')
      const change = async (body, who = 'gm', draw) => { now = await send(who, 'POST', live, { rev: now.rev, ...body }, draw) }
      await change({ fight: { do: 'start', foes: [{ id: holder.id, count: 1 }], setup: {} } })
      const { id: entity } = now.fight.entities.find(e => e.values.some(v => v.label === secret.label))
      if (found) await change({ fight: { do: 'correct', entity, property: found.value, value: 2 } })
      if (field === 'revealed') await change({ fight: { do: 'act', entity, action: reveal } })
      // And a player who hits it before anyone knows: what the roll says of it (VTTER-371).
      const mine = characters.player[0]
      if (field === 'kept' && strike) {
        for (let n = 0; n < 40 && now.fight.active !== mine; n++) {
          const { can } = now.fight
          await change({ fight: can.draw.length ? { do: 'draw', hand: can.draw[0] } : can.begin.length ? { do: 'begin', entity: can.begin.includes(mine) ? mine : can.begin[0] }
            : now.fight.active ? { do: 'endTurn' } : can.finish ? { do: 'finish' } : can.play.length ? { do: 'play', hand: can.play[0].hand, card: can.play[0].card } : { do: 'endRound' } })
        }
        await change({ fight: { do: 'act', entity: mine, action: strike, target: entity } }, 'player', 0.72)
        for (let n = 0; n < 5 && now.fight.waiting?.options; n++) await change({ fight: { do: 'answer', value: now.fight.waiting.options[0] } }, 'player')
      }
    })
  }
}
for (const who of ['gm', 'player']) await send(who, 'PUT', '/presence')
for (const step of last) await step()
await doors()
await moves()
await rounds()
await shapes()
await secrets()

// One more character of the GM's, who carries what the sheet's own tables list and attacks with it (VTTER-357): one attack
// in each grip, one with a number typed over, one nobody has to carry anything for and one written by hand. A version from
// before that keeps only the words.
{
  const { equipment } = shipped[defaultSet].sheet
  const id = '00000000-0000-4000-8000-000000000357'
  let sheet = { ...sheets[0], name: 'Test Carrier' }
  if (equipment?.attacks) {
    const { attacks, tables } = equipment
    const { rows } = tables.find(t => t.id === attacks.table)
    const held = rows.filter(r => !attacks.always.includes(r.id))
    const ways = r => attacks.grips.filter(g => r[g.column])
    const either = held.find(r => ways(r).length > 1) ?? held[0]
    const most = held.reduce((a, b) => ((b.properties?.length ?? 0) > (a.properties?.length ?? 0) ? b : a))
    const from = (n, grip) => ({ source: equipment.field, id: `i${n}`, ...(grip && { grip }) })
    const [number] = Object.keys(attacks.set)
    const line = (name, more) => ({ name, ...more })
    sheet = {
      ...sheet,
      [equipment.field]: [
        { id: 'i1', table: attacks.table, row: either.id, name: 'Old Faithful', count: 1 },
        { id: 'i2', table: attacks.table, row: most.id, name: '', count: 1 },
        { id: 'i3', table: '', row: '', name: 'Brass key', count: 2, properties: ['Warm to the touch'] },
      ],
      [attacks.field]: [
        ...ways(either).map((g, i) => line(i ? `Old Faithful, ${g.label}` : 'Old Faithful', { from: from(1, ways(either).length > 1 ? g.id : undefined) })),
        line(most.name, { [number]: '1d20 + 9', from: from(2) }),
        ...attacks.always.map(row => line(rows.find(r => r.id === row).name, { from: { source: 'always', id: row } })),
        { ...sheets[0][attacks.field][0], name: 'By hand' },
      ],
    }
  }
  await send('gm', 'PUT', `/characters/${id}`, sheet)
  characters.carrier = id
}

// Each book in the Library, with a page of it to open.
const books = Object.entries(data('gamesets/shipped.json').gameSets).flatMap(([gameSet, { rulebook, books }]) =>
  [...(rulebook ? [{ id: 'rulebook', ...rulebook }] : []), ...(books?.books ?? [])].map(b => ({ key: `${gameSet}/${b.id}`, name: `${b.id}-${gameSet}`, to: (b.start ?? b.lookups)?.[0].anchor, warning: !!b.warning })))
console.log(JSON.stringify({ playerIds: ids, characters, sets, problems, slices: data('app.json').slices, books }))
