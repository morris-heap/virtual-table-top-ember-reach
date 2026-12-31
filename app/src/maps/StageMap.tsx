// The map on a Game's stage (VTTER-222) and the tokens on it (VTTER-112). Lazy-loaded from the Game page so the canvas
// code stays out of the main bundle. The API decides what this member may see and do: the GM gets the whole map and every
// token, everyone else the player view (playerViewOfMap) and the tokens shown to them, so nothing here filters secrets.
import { useEffect, useMemo, useRef, useState } from 'react'
import { gamesApi } from '../api/client.ts'
import type { LiveChange, LiveView } from '../api/types.ts'
import { paintOf } from '../engine/mapView.ts'
import { doorAt, withDoors, type DoorStates } from '../engine/doors.ts'
import { distance, hexCount } from '../engine/hex.ts'
import { joinsCombat, onEdges, unitsOf, type StageDoc } from '../engine/mapModel.ts'
import { countsAs, scaleText } from '../engine/mapUnits.ts'
import { wallText } from '../engine/walls.ts'
import CastFace from '../CastFace.tsx'
import { characterColour, fillsHex, hasGrid, initials, isOut, moves, plainName, TONES, outMark, obstacles, pieceRulesOf, rangeBand, rangeBetween } from '../engine/pieces.ts'
import { LoadState } from '../Shell.tsx'
import { portraitSrc } from '../portraitSrc.ts'
import { useGridChoice } from '../useGridChoice.ts'
import { useLoad } from '../useLoad.ts'
import type { Against, MapAim } from '../useAim.ts'
import { NO_PORTRAITS, type Portraits } from '../usePortraits.ts'
import { DoorButtons, DoorList } from './StageDoors.tsx'
import { doorState, type DoorDo, type StageDoor } from './doorState.ts'
import MapCanvas, { type HexTint, type Spot, type MapToken } from './MapCanvas.tsx'

const noop = () => {}
const NONE: string[] = []
const NO_DOORS: StageDoor[] = []
const NO_LIGHTS = { acting: NONE, lit: NONE, fighting: NONE, aimed: NONE, aim: undefined, against: undefined, taking: undefined, joins: undefined }

type Piece = NonNullable<LiveView['pieces']>[number]
type StageWall = NonNullable<LiveView['walls']>[number]
const NO_WALLS: StageWall[] = []

interface Props {
  gameId: string
  /** The change number that last set the stage: a new one reads the map again, so the stage follows the GM. */
  rev: number
  gm?: boolean
  /** The GM is looking at what players see (VTTER-233). */
  asPlayer?: boolean
  pieces?: Piece[]
  /** What opens on the map, as it stands now (VTTER-209). */
  doors?: StageDoor[]
  /** Walls raised on it that still stand (VTTER-372). */
  walls?: StageWall[]
  /** Goes up when something hidden on the map is found: the map is read again, and stays up meanwhile. */
  found?: number
  change?: (change: LiveChange) => Promise<boolean>
  busy?: boolean
  portraits?: Portraits
  /** The tokens the turn bar lights, and whoever is acting now (VTTER-262). */
  turn?: TurnLights
  /** Enemies the next tap puts on the map (VTTER-305). */
  placing?: PlacingHere | null
}

export interface PlacingHere { label: string; onPlace: (hex: number) => void; onCancel: () => void }

export interface TurnLights {
  acting: string[]
  lit: string[]
  /** The tokens of a fight's fighters: the fight says which of them are out, not the GM's hand (VTTER-306). */
  fighting?: string[]
  /** The last action's line: the token it comes from, then those it was aimed at (VTTER-240). */
  aimed?: string[]
  /** The action being aimed, which taps on the map finish. */
  aim?: MapAim
  /** What you can do to the fighter whose token is picked. */
  against?: Against
  /** Tokens the GM may add to the fight under way, once picked (VTTER-353). */
  joins?: { tokens: string[]; onJoin: (token: string) => void }
  /** The turn being taken from this screen (VTTER-311): a tap on a hex moves its token, and a tap on a token opens what can be done. */
  taking?: Taking
  /** The token someone picked here, or null. */
  onPicked: (token: string | null) => void
}

export interface Taking {
  /** The token of whoever is acting, when it is on the map. */
  token?: string
  /** Is something open over the map about whoever is picked? */
  open: boolean
  /** What to keep in sight while it is: the tokens, the one it is about last. */
  spot?: { tokens: string[] } & Omit<Spot, 'hexes'>
  /** A new number lets go of the token that is picked. */
  release: number
}

/** What to read out when a token goes out of play or comes back, for someone who can't see the mark (VTTER-306). */
function useOutNews(pieces: Piece[], out: (p: Piece) => boolean, label: string): string {
  const now = pieces.filter(out).map(p => p.id).join('\n')
  const before = useRef(now)
  const [news, setNews] = useState('')
  useEffect(() => {
    if (before.current === now) return
    const [was, is] = [before.current, now].map(ids => new Set(ids ? ids.split('\n') : []))
    before.current = now
    // One that was shown, hidden or taken away meanwhile only says what it is now.
    setNews(pieces.filter(p => was.has(p.id) !== is.has(p.id)).map(p => `${p.name}: ${is.has(p.id) ? label : `no longer ${label}`}`).join('. '))
  }, [now, pieces, label])
  return news
}

/** The portraits as pictures the canvas can draw, by address, each once it has loaded. */
function usePictures(urls: string[], onStale: () => void): Record<string, HTMLImageElement> {
  const [ready, setReady] = useState<Record<string, HTMLImageElement>>({})
  const wanted = [...new Set(urls)].sort().join('\n')
  useEffect(() => {
    let on = true
    for (const url of wanted ? wanted.split('\n') : []) {
      const img = new Image()
      img.onload = () => { if (on) setReady(r => ({ ...r, [url]: img })) }
      img.onerror = () => { if (on) onStale() }
      img.src = portraitSrc(url)
    }
    // A new set of links starts afresh, so pictures of tokens since hidden aren't kept.
    return () => { on = false; setReady({}) }
  }, [wanted, onStale])
  return ready
}

export default function StageMap({ gameId, rev, gm = false, asPlayer = false, pieces, doors = NO_DOORS, walls = NO_WALLS, found = 0, change, busy, portraits = NO_PORTRAITS, turn, placing }: Props) {
  const map = useLoad(() => gamesApi.stageMap(gameId, asPlayer), [gameId, rev, asPlayer])
  const saved = map.state.status === 'ready' ? map.state.data : null
  const { set } = map
  // Kept here, not on the board, so it outlives the map that is up.
  const [gridOn, onGrid] = useGridChoice('table')
  const read = useRef(found)
  useEffect(() => {
    if (read.current === found) return
    read.current = found
    let on = true
    gamesApi.stageMap(gameId, asPlayer).then(m => { if (on) set(m) }, () => {})
    return () => { on = false }
  }, [found, gameId, asPlayer, set])
  // The map as its doors stand now, drawn again only when one of them changes.
  const stand = JSON.stringify(Object.fromEntries(doors.flatMap(d => (d.open === undefined ? [] : [[d.id, { open: d.open, barred: d.barred }]]))))
  const doc = useMemo(() => saved && withDoors(saved, JSON.parse(stand) as DoorStates), [saved, stand])
  // With tokens, the Entities that fight are drawn as tokens, not as the map's own marks.
  const drawn = useMemo(
    () => (doc && pieces ? { ...doc, objects: doc.objects.filter(o => !joinsCombat(o, doc.gameSet)) } : doc),
    // Only whether there are tokens matters here, not where they are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc, pieces !== undefined],
  )
  const paint = useMemo(() => (drawn ? paintOf(drawn) : null), [drawn])
  if (map.state.status !== 'ready') return <LoadState state={map.state} reload={map.reload} what="the map" />
  if (!drawn || !paint) return null
  return (
    <figure className="stage-map">
      <Board doc={drawn} paint={paint} gm={gm} pieces={pieces} doors={doors} walls={walls} change={change} busy={busy} portraits={portraits} turn={turn} placing={placing} gridOn={gridOn} onGrid={onGrid} />
      {/* The GM sees the name in the stage's own picker. */}
      <figcaption className={gm ? 'sr-only' : undefined}>{drawn.name}</figcaption>
    </figure>
  )
}

function Board({ doc, paint, gm, pieces = [], doors, walls, change, busy, portraits, turn, placing, gridOn, onGrid }: {
  doc: StageDoc; paint: ReturnType<typeof paintOf>; gm: boolean; pieces?: Piece[]; doors: StageDoor[]; walls: StageWall[]; change?: Props['change']; busy?: boolean; portraits: Portraits; turn?: TurnLights; placing?: PlacingHere | null; gridOn: boolean; onGrid: () => void
}) {
  const [selectedId, setSelected] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [strip, setStrip] = useState<HTMLElement | null>(null)
  // The door someone tapped, and the hex, where a token could also go there.
  const [tapped, setTapped] = useState<{ id: string; move?: { piece: string; to: number } } | null>(null)
  const door = doors.find(d => d.id === tapped?.id && d.can.length > 0)
  const rules = useMemo(() => pieceRulesOf(doc.gameSet ?? ''), [doc.gameSet])
  const grid = hasGrid(doc.gameSet)
  const units = unitsOf(doc.gameSet)
  const scale = scaleText(units, doc)
  const selected = pieces.find(p => p.id === selectedId)
  const pickedId = selected?.id ?? null
  const onPicked = turn?.onPicked
  useEffect(() => {
    onPicked?.(pickedId)
    return () => onPicked?.(null)
  }, [pickedId, onPicked])
  const { acting, lit, fighting = NONE, aimed = NONE, aim, against, taking, joins } = turn ?? NO_LIGHTS
  const out = (p: Piece) => rules !== null && isOut(rules, p)
  const news = useOutNews(pieces, out, (rules && outMark(rules)?.label) ?? '')
  const [released, setReleased] = useState(taking?.release)
  if (taking?.release !== released) {
    setReleased(taking?.release)
    setSelected(null)
  }
  // On a turn everything is measured from whoever is taking it.
  const actor = pieces.find(p => p.id === taking?.token && p.at !== null)
  const base = actor ?? selected
  const from = base?.at ?? null
  const colourOf = useMemo(() => {
    const characters = pieces.filter(p => p.kind === 'character').map(p => p.id)
    return (p: Piece) => (p.kind === 'character' ? characterColour(characters.indexOf(p.id)) : TONES[p.tone ?? ''] ?? TONES.other)
  }, [pieces])
  // How far one Move gets the selected character, by the API's own check; the GM isn't held to it.
  const reach = useMemo(() => {
    if (from === null || !base || base.speed === undefined || rules?.movement !== 'hex') return null
    return moves(rules, doc, from, base.speed, obstacles(rules, pieces, base, walls))
  }, [doc, from, base, rules, pieces, walls])
  const aimTints = aim && [
    ...aim.reach.filter(hex => !aim.cells.includes(hex)).map(hex => ({ hex, alpha: 0.16, reach: false })),
    ...aim.cells.map(hex => ({ hex, alpha: 0.42, reach: true })),
  ]
  const tints = useMemo(() => {
    if (from === null || !rules) return undefined
    const out: HexTint[] = []
    // Only where a tap goes, so the map stays easy to read.
    if (actor) return actor.canMove && reach ? [...reach.keys()].filter(hex => hex !== from).map(hex => ({ hex, alpha: 0.2, reach: true, go: true })) : undefined
    for (let hex = 0; hex < hexCount(doc); hex++) {
      const band = rangeBand(rules, distance(doc, from, hex))
      if (!band) continue
      const k = rules.ranges.indexOf(band)
      out.push({ hex, alpha: 0.3 * (1 - k / rules.ranges.length), reach: reach?.has(hex) ?? false })
    }
    return out
  }, [doc, from, reach, rules, actor])
  const pictures = usePictures(pieces.flatMap(p => portraits.pieces[p.id] ?? []), portraits.stale)
  const tokens = useMemo<MapToken[]>(() => pieces.filter(p => p.at !== null).map(p => ({
    id: p.id, hex: p.at!, label: initials(p.name), colour: colourOf(p), square: p.kind === 'entity',
    mine: p.mine, faint: p.shown === false,
    picture: pictures[portraits.pieces[p.id] ?? ''], note: p.tags?.join(', '),
    acting: acting.includes(p.id), lit: lit.includes(p.id) || (taking?.open === true && p.id === selectedId), out: rules !== null && isOut(rules, p),
  })), [pieces, colourOf, pictures, portraits.pieces, acting, lit, rules, taking?.open, selectedId])
  const aimMarks = aim?.marks
  const shownTokens = useMemo(() => (aimMarks ? tokens.map(t => (aimMarks[t.id] ? { ...t, aim: aimMarks[t.id] } : t)) : tokens), [tokens, aimMarks])

  const send = (c: LiveChange) => { setNotice(''); void change?.(c) }

  /** A tap while an action is being aimed: it never moves anyone. */
  function aimAt(hex: number, by: MapAim) {
    if (by.placing) return by.onHex(hex)
    // Where tokens share a hex, the first that can still be picked.
    const order = ['in', 'unknown', 'picked', 'far']
    const [best] = pieces.filter(p => p.at === hex && by.marks[p.id]).sort((a, b) => order.indexOf(by.marks[a.id]!) - order.indexOf(by.marks[b.id]!))
    by.onToken(best?.id ?? null)
  }

  // What a hex that can't be reached holds, or one with nobody in it.
  const wallIn = (hex: number) => walls.filter(w => w.cells.includes(hex)).map(w => `${w.label}, raised by ${w.by}: ${wallText(w)}.`).join(' ')

  const doDoor = (id: string, does: DoorDo) => { setTapped(null); send({ openable: { id, do: does } }) }

  function pick(hex: number, at?: readonly [number, number], fingertip = 0) {
    setNotice('')
    setTapped(null)
    // Putting someone on the map was asked for last, so it goes first (VTTER-305).
    if (placing) return placing.onPlace(hex)
    if (aim) return aimAt(hex, aim)
    const here = pieces.filter(p => p.at === hex)
    const by = doorAt(doc, new Set(doors.filter(d => d.open !== undefined && d.can.length).map(d => d.id)), hex, at, here.length ? 0 : fingertip)
    const mover = selected?.canMove ? selected : actor?.canMove ? actor : undefined
    // Whoever stands in the hex goes before a door that fills it, but not before one on its edge.
    if (by && (onEdges(by, doc.gameSet) || !here.length)) return setTapped({ id: by.id, ...(mover && !here.length && (gm || reach?.has(hex)) ? { move: { piece: mover.id, to: hex } } : {}) })
    if (actor && (!selected || !selected.canMove)) {
      // A tap on the open map closes what is open, and otherwise moves whoever's turn it is, never further than one Move.
      if (!here.some(p => rules === null || fillsHex(rules, p)) && !selected && actor.canMove && reach?.has(hex) && hex !== actor.at) return send({ move: { piece: actor.id, to: hex } })
      if (!here.length) {
        if (selected) setSelected(null)
        else if ((actor.canMove && !gm) || wallIn(hex)) setNotice(wallIn(hex) || 'That is farther than one Move, or the way is blocked.')
        return
      }
    }
    // A tap on a free hex moves the selected token; a tap on a token picks it, where two can't share a hex. One that is out
    // may leave its hex free: a tap there is a Move if one reaches it, and otherwise picks the token.
    const empty = here.length === 0 || (rules !== null && here.every(p => !fillsHex(rules, p)) && (gm || reach?.has(hex)))
    if (selected?.canMove && selected.at !== hex && (rules?.occupancy.shared || empty)) {
      if (!gm && selected.at === null) return setNotice('The Game Master places your token first.')
      if (!gm && !reach?.has(hex)) return setNotice(wallIn(hex) || 'That is farther than one Move, or the way is blocked.')
      send({ move: { piece: selected.id, to: hex } })
      if (selected === actor) setSelected(null)
      return
    }
    // Tokens sharing a hex take turns; a tap on nothing lets go.
    const next = here[(here.findIndex(p => p.id === selectedId) + 1) % (here.length || 1)]
    if (!next) setNotice(wallIn(hex))
    setSelected(here.length === 1 && next.id === selectedId ? null : next?.id ?? null)
  }

  const usable = doors.filter(d => d.can.length > 0)
  const hidden = pieces.filter(p => p.shown === false && !p.concealed)
  // Several of one kind can be shown at once (VTTER-305).
  const kinds = [...new Set(hidden.map(p => plainName(p.name)))].map(name => ({ name, ids: hidden.filter(p => plainName(p.name) === name).map(p => p.id) }))
    .filter(k => k.ids.length > 1 && k.ids.length < hidden.length)
  const takeOff = (p: Piece) => {
    if (fighting.includes(p.id) && !out(p) && !window.confirm(`${p.name} is in the fight. An enemy taken off the map leaves the fight too. Take it off?`)) return
    send({ pieces: { do: 'remove', piece: p.id } })
  }
  const nameOf = (id: string) => pieces.find(p => p.id === id)?.name ?? ''
  // Placing something on the map brings everywhere it can go close (VTTER-372), and picking someone brings those who can be tapped (VTTER-375).
  const spotted = aim?.placing && aim.reach.length ? { hexes: [...aim.reach, ...(from === null ? [] : [from])], lid: null, close: true, cap: strip } : aim?.near ? { hexes: aim.near, lid: null, close: true, cap: strip } : taking?.spot && { hexes: taking.spot.tokens.flatMap(id => pieces.find(p => p.id === id)?.at ?? []), lid: taking.spot.lid, onAt: taking.spot.onAt }
  const rangeText = (to: number) => {
    const band = rules && from !== null ? rangeBetween(rules, doc, from, to) : null
    const more = [band?.size, band?.note].filter(Boolean).join(', ')
    return band ? band.label + (more ? ` (${more})` : '') : 'Out of range'
  }

  return (
    <>
      <MapCanvas map={doc} mapId={doc.id} showGrid={grid && (gridOn || selected !== undefined || actor !== undefined || aim !== undefined || !!placing)} gridOn={gridOn} onGrid={grid ? onGrid : undefined} scale={scale === null ? undefined : { text: scale, fights: countsAs(units, !!rules?.measure, doc) }} paint={paint} selectedId={null} edgeTarget={false}
        tool="select" onStroke={noop} onStrokeEnd={noop} onPick={pick} tokens={shownTokens} tints={aimTints ?? tints} walls={walls} onOver={placing ? undefined : aim?.onOver} carry={placing || !aim?.onOver ? undefined : aim.cells} aimed={aimed} spot={spotted} />
      {placing ? (
        <p className="notice stage-notice" role="status">
          Tap where to put {placing.label}. <button type="button" onClick={placing.onCancel}>Cancel</button>
        </p>
      ) : aim ? aim.says !== null && (
        <div ref={setStrip} className="notice stage-notice stage-aim">
          <span role="status">{aim.says}</span>
          {aim.turn && <button type="button" className="chip" disabled={busy} onClick={aim.turn}>Turn it</button>}
          {aim.go && <button type="button" className="btn" disabled={busy} onClick={aim.go}>Go</button>}
          <button type="button" className="btn ghost" onClick={aim.cancel}>Cancel</button>
        </div>
      ) : door ? (
        <div className="notice stage-notice stage-aim" role="group" aria-label={door.label}>
          <span role="status">{door.label}: {doorState(door)}</span>
          <DoorButtons door={door} tryLock={rules?.doors?.tryLock} busy={busy} onDo={doDoor} />
          {tapped?.move && (
            <button type="button" className="chip" disabled={busy} onClick={() => { setTapped(null); send({ move: tapped.move! }) }}>Move here</button>
          )}
          <button type="button" className="btn ghost" onClick={() => setTapped(null)}>Close</button>
        </div>
      ) : !(selected && against) && (notice || (selected && !taking?.open)) && (
        <p className="notice stage-notice" role="status">
          {notice || (selected?.canMove ? `Tap a hex to move ${selected.name}.` : `Measuring from ${selected?.name}.`)}
          {selected && joins?.tokens.includes(selected.id) && (
            <> <button type="button" className="chip" disabled={busy} aria-label={`Add ${selected.name} to the fight`} onClick={() => { joins.onJoin(selected.id); setSelected(null) }}>Add to the fight</button></>
          )}
        </p>
      )}
      {!aim && !door && selected && against && (
        <div className="notice stage-notice stage-aim against" role="group" aria-label={`Against ${against.name}`}>
          <span>Against {against.name}</span>
          {against.options.map(o => (
            <button key={o.key} type="button" className="chip" disabled={busy || o.why !== undefined} onClick={o.choose}>
              {o.label}{o.why !== undefined && <span> · {o.why}</span>}
            </button>
          ))}
          {(notice || selected.canMove) && <span role="status">{notice || `Tap a hex to move ${selected.name}.`}</span>}
        </div>
      )}
      <div className="sr-only" aria-live="polite">{news}</div>
      {(pieces.length > 0 || usable.length > 0 || walls.length > 0) && (
        <details className="stage-pieces">
          <summary>Tokens ({pieces.length}){usable.length > 0 && <span className="stage-doors-count">{gm ? ' and doors' : ` · Doors (${usable.length})`}</span>}{walls.length > 0 && <span className="stage-doors-count">{` · Walls (${walls.length})`}</span>}</summary>
          <p className="fine">Tap a token, on the map or here, to measure from it{gm && ', mark it or take it off'}.</p>
          {gm && hidden.length > 0 && (
            <div className="piece-shows">
              <button type="button" disabled={busy} onClick={() => send({ show: { pieces: hidden.map(p => p.id), shown: true } })}>
                Show all to players
              </button>
              {kinds.map(k => (
                <button key={k.name} type="button" disabled={busy} onClick={() => send({ show: { pieces: k.ids, shown: true } })}>
                  Show {k.ids.length} × {k.name}
                </button>
              ))}
            </div>
          )}
          <ul className="piece-key" aria-label="Tokens">
            {pieces.map(p => (
              <li key={p.id} className={[lit.includes(p.id) && 'lit', out(p) && 'out'].filter(Boolean).join(' ') || undefined}>
                <button type="button" className="piece-pick" aria-pressed={p.id === selectedId} onClick={() => {
                  if (aim) return p.at === null ? aim.onToken(p.id) : aim.placing ? aim.onHex(p.at) : aim.onToken(p.id)
                  setNotice('')
                  setSelected(p.id === selectedId ? null : p.id)
                }}>
                  {p.kind === 'entity'
                    ? <CastFace name={p.name} url={portraits.pieces[p.id]} tone={p.tone} onStale={portraits.stale} />
                    : <span className="piece-chip" style={{ background: colourOf(p) }} aria-hidden="true">{initials(p.name)}</span>}
                  {p.name}{p.mine && ' (you)'}
                </button>
                {acting.includes(p.id) && <span className="map-tag">Acting now</span>}
                {aim?.marks[p.id] && <span className="map-tag">{aim.why[p.id] ?? { in: 'In range', picked: 'Picked', unknown: 'Range not known', far: 'Out of range' }[aim.marks[p.id]!]}</span>}
                {!aim && aimed.indexOf(p.id) > 0 && <span className="map-tag">Aimed at by {nameOf(aimed[0]!)}</span>}
                {p.at === null && <span className="muted">not placed</span>}
                {rules && !aim && base && p.id !== base.id && from !== null && p.at !== null && (
                  <span className="muted">{rangeText(p.at)}</span>
                )}
                {p.tags?.map(t => <span key={t} className="map-tag">{t}</span>)}
                {rules?.marks.filter(m => p.flags.includes(m.id)).map(m => <span key={m.id} className="map-tag">{m.label}</span>)}
                {rules?.marks.filter(m => p.links[m.id]).map(m => <span key={m.id} className="map-tag">{m.label}: {nameOf(p.links[m.id])}</span>)}
                {gm && p.concealed === true && <span className="map-tag gm">GM only</span>}
                {gm && p.shown !== undefined && !p.concealed && (
                  <button type="button" disabled={busy} aria-label={`${p.shown ? 'Hide' : 'Show'} ${p.name}`} onClick={() => send({ show: { pieces: [p.id], shown: !p.shown } })}>
                    {p.shown ? 'Hide' : 'Show'}
                  </button>
                )}
                {gm && p.kind === 'entity' && p.id === selectedId && (
                  <button type="button" disabled={busy} aria-label={`Take ${p.name} off the map`} onClick={() => takeOff(p)}>Take off the map</button>
                )}
              </li>
            ))}
          </ul>
          {gm && selected && rules?.marks.map(m => (m.type === 'flag'
            ? (
              <label key={m.id} className="check">
                <input type="checkbox" checked={selected.flags.includes(m.id)} disabled={busy || (m.out && fighting.includes(selected.id))} onChange={e => send({ mark: { piece: selected.id, mark: m.id, value: e.target.checked } })} />
                <span>{m.label}{m.out && fighting.includes(selected.id) && ' (the fight sets this)'}</span>
              </label>
            )
            : (
              <label key={m.id} className="field">
                <span>{m.label}</span>
                <select value={selected.links[m.id] ?? ''} disabled={busy} onChange={e => send({ mark: { piece: selected.id, mark: m.id, value: e.target.value || null } })}>
                  <option value="">Nobody</option>
                  {pieces.filter(p => p.id !== selected.id).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            )))}
          {walls.length > 0 && (
            <ul className="piece-key" aria-label="Walls">
              {walls.map(w => (
                <li key={w.id}>
                  <b>{w.label}</b> <span className="muted">raised by {w.by}: {wallText(w)}</span>
                  {gm && <button type="button" disabled={busy} aria-label={`Take down ${w.label}, raised by ${w.by}`} onClick={() => send({ raised: { do: 'remove', id: w.id } })}>Take down</button>}
                </li>
              ))}
            </ul>
          )}
          <DoorList doors={usable} title={gm ? 'Doors and hidden places' : 'Doors beside you'} tryLock={rules?.doors?.tryLock} busy={busy} onDo={doDoor} />
        </details>
      )}
    </>
  )
}
