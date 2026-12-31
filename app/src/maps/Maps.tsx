// Your maps (VTTER-74): each as a picture, by the Mythos it belongs to (VTTER-340), and a new map from scratch or from a
// generator. Up to `limits.mapsPerUser` maps each (data/map.json); the API refuses one more with the message shown here.
import { useState, type FormEvent } from 'react'
import { ApiError, mapsApi, mythosApi } from '../api/client.ts'
import type { MythosSummary } from '../api/types.ts'
import type { Auth } from '../auth/useAuth.ts'
import { DEFAULT_GAME_SET, gameSetOf, gameSets, generatorsOf } from '../engine/gameSets.ts'
import { generateMap } from '../engine/mapGen.ts'
import { mapGroups, usedInLabel } from '../engine/mapGroups.ts'
import { ALLOWED_SIZES, MAP_LIMITS, MIN_SIDE, newMap, SIZES, sizeDef, unitsOf, type BuiltInMapSummary, type MapSummary } from '../engine/mapModel.ts'
import { scaleProblem, startScale } from '../engine/mapUnits.ts'
import { useGame } from '../gameContext.ts'
import GameSetTag from '../GameSetTag.tsx'
import Link from '../Link.tsx'
import { navigate } from '../nav.ts'
import { pathFor } from '../router.ts'
import Shell, { LoadState } from '../Shell.tsx'
import { useLoad } from '../useLoad.ts'
import MapThumb from './MapThumb.tsx'
import MythosField from './MythosField.tsx'
import ScaleFields from './ScaleFields.tsx'

export const NO_MAPS = "You haven't made a map yet. Draw one by hand, or generate a maze, a cave or a dungeon to start from."

/** Start from nothing rather than a generator. */
const BLANK = 'blank'

/** A short random seed an author can read back and type again. */
const randomSeed = () => Math.random().toString(36).slice(2, 8)

const sizeLabel = (id: string) => {
  const s = sizeDef(id)
  return s ? `${s.label} (up to ${s.max}×${s.max})` : id
}

/** `mythos` is the one the map starts in, which also sets its game. */
export function NewMapForm({ atLimit, limit, autoFocus = false, mythos = null }: { atLimit: boolean; limit: number; autoFocus?: boolean; mythos?: MythosSummary | null }) {
  const [name, setName] = useState('')
  const { current, canSwitch } = useGame()
  const [gameSet, setGameSet] = useState(mythos?.gameSet ?? current)
  const [mythosId, setMythosId] = useState(mythos?.id ?? null)
  const [size, setSize] = useState(ALLOWED_SIZES[0])
  const [start, setStart] = useState(BLANK)
  const [seed, setSeed] = useState(randomSeed)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const max = sizeDef(size)?.max ?? MIN_SIDE
  const [width, setWidth] = useState(max)
  const [height, setHeight] = useState(max)
  const [scale, setScale] = useState(() => startScale(unitsOf(gameSet)))

  /** Another game has its own Mythoi, and may not offer the same generators, so those choices are cleared. */
  function pickGameSet(id: string) {
    setGameSet(id)
    setMythosId(null)
    setScale(startScale(unitsOf(id)))
    if (!generatorsOf(gameSetOf(id)).some(g => g.id === start)) setStart(BLANK)
  }

  function pickSize(id: string) {
    setSize(id)
    const m = sizeDef(id)?.max ?? MIN_SIDE
    setWidth(m)
    setHeight(m)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const title = name.trim() || 'Untitled map'
    const badScale = scaleProblem(unitsOf(gameSet), scale)
    if (badScale) return setError(`Fix the map's scale: ${badScale}.`)
    setBusy(true)
    setError(null)
    try {
      const map = start === BLANK
        ? newMap(title, size, width, height, gameSet)
        : generateMap(start, title, size, seed.trim() || 'map', width, height, gameSet)
      const id = crypto.randomUUID()
      await mapsApi.save(id, { ...map, ...scale, mythosId })
      navigate(`/maps/${id}`)
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  if (atLimit) {
    return <p className="notice" role="status">You have {limit} maps, the most you can keep{canSwitch && ', in all your games together'}. Delete one to make another.</p>
  }
  return (
    <form className="map-new" onSubmit={onSubmit} aria-label="New map">
      <label className="field">
        <span>Name</span>
        <input autoFocus={autoFocus} value={name} onChange={e => setName(e.target.value)} maxLength={MAP_LIMITS.nameMax} placeholder="The Forge vent" />
      </label>
      <label className="field">
        <span>Game</span>
        <select value={gameSet} onChange={e => pickGameSet(e.target.value)} aria-describedby="game-help">
          {gameSets().map(g => <option key={g.id} value={g.id}>{g.label}</option>)}
        </select>
        <small id="game-help" className="muted">Sets what the map can hold and what it does. It can't be changed later.</small>
      </label>
      <MythosField gameSet={gameSet} value={mythosId} onPick={setMythosId} />
      <label className="field">
        <span>Size</span>
        <select value={size} onChange={e => pickSize(e.target.value)}>
          {SIZES.filter(s => ALLOWED_SIZES.includes(s.id)).map(s => <option key={s.id} value={s.id}>{sizeLabel(s.id)}</option>)}
        </select>
      </label>
      <div className="map-new-dims">
        <label className="field">
          <span>Width</span>
          <input type="number" min={MIN_SIDE} max={max} value={width} onChange={e => setWidth(Number(e.target.value))} />
        </label>
        <label className="field">
          <span>Height</span>
          <input type="number" min={MIN_SIDE} max={max} value={height} onChange={e => setHeight(Number(e.target.value))} />
        </label>
      </div>
      <ScaleFields gameSet={gameSet} value={scale} onUnit={id => setScale(startScale(unitsOf(gameSet), id))} onScale={n => setScale(s => ({ ...s, scale: n }))} />
      <label className="field">
        <span>Start from</span>
        <select value={start} onChange={e => setStart(e.target.value)}>
          <option value={BLANK}>A blank map</option>
          {generatorsOf(gameSetOf(gameSet)).map(g => <option key={g.id} value={g.id}>A generated {g.label.toLowerCase()}</option>)}
        </select>
      </label>
      {start !== BLANK && (
        <label className="field">
          <span>Seed</span>
          <span className="map-seed">
            <input aria-label="Seed" value={seed} onChange={e => setSeed(e.target.value)} maxLength={40} aria-describedby="seed-help" />
            <button type="button" className="account-btn" onClick={() => setSeed(randomSeed())}>New seed</button>
          </span>
          <small id="seed-help" className="muted">The same seed always makes the same map. There is always a way from Start to Exit.</small>
        </label>
      )}
      {error && <p className="notice error" role="alert">{error}</p>}
      <div><button type="submit" className="account-btn primary" disabled={busy}>{busy ? 'Making the map…' : 'Make the map'}</button></div>
    </form>
  )
}

/** The maps that ship with the game (VTTER-225): only their names and sizes, until you copy one to open and change it. */
export function BuiltInMaps({ maps, atLimit, limit }: { maps: BuiltInMapSummary[]; atLimit: boolean; limit: number }) {
  const [copying, setCopying] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function copy(builtInId: string) {
    setCopying(builtInId)
    setError(null)
    try {
      const id = crypto.randomUUID()
      await mapsApi.copyBuiltIn(id, builtInId)
      navigate(`/maps/${id}`)
    } catch (err) {
      setError((err as Error).message)
      setCopying(null)
    }
  }

  return (
    <section className="panel" aria-labelledby="built-in-maps-title">
      <h2 id="built-in-maps-title">Built-in</h2>
      <p className="muted">
        These come with the built-in adventures, and any scene can use one. Copy one to open and change it: a copy shows everything on the map, its
        secrets too, and counts toward your {limit}.
        {atLimit && ' You have no room for a copy. Delete a map first.'}
      </p>
      {error && <p className="notice error" role="alert">{error}</p>}
      <ul className="rows">
        {maps.map(m => (
          <li key={m.id} className="row">
            <b>{m.name}</b>
            <span className="muted">{sizeDef(m.size)?.label ?? m.size} · {m.width}×{m.height} hexes</span>
            <GameSetTag listed id={m.gameSet} />
            <div className="row-actions">
              <button type="button" className="account-btn" aria-label={`Copy ${m.name} to my maps`} disabled={atLimit || copying !== null} onClick={() => void copy(m.id)}>
                {copying === m.id ? 'Copying…' : 'Copy to my maps'}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** One of your maps as a picture, with where it is used. */
function MapCard({ map: m, deleting, onDelete }: { map: MapSummary; deleting: boolean; onDelete: () => void }) {
  const used = usedInLabel(m.usedIn)
  return (
    <li className="map-card">
      <Link to={{ name: 'map', id: m.id }} className="map-card-link">
        <MapThumb id={m.id} updatedAt={m.updatedAt} />
        <b>{m.name}</b>
      </Link>
      {used && <span className="muted">{used}</span>}
      <span className="map-card-foot">
        <GameSetTag listed id={m.gameSet} />
        <button type="button" className="link-btn" aria-label={`Delete ${m.name}`} disabled={deleting} onClick={onDelete}>{deleting ? 'Deleting…' : 'Delete'}</button>
      </span>
    </li>
  )
}

export default function Maps({ auth, startNew = false, mythosId }: { auth: Auth; startNew?: boolean; mythosId?: string }) {
  const maps = useLoad(mapsApi.listWithUses)
  const mythoi = useLoad(mythosApi.list)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Each press of "New map here" starts the form afresh.
  const [presses, setPresses] = useState(0)

  async function remove(id: string, name: string) {
    if (!window.confirm(`Delete “${name}”? This can't be undone.`)) return
    setDeleting(id)
    setError(null)
    try {
      await mapsApi.remove(id)
      maps.reload()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setDeleting(null)
    }
  }

  function newMapIn(mythos: MythosSummary | null) {
    setPresses(n => n + 1)
    navigate(pathFor({ name: 'newMap', mythosId: mythos?.id }))
    window.scrollTo({ top: 0 })
  }

  const { shows, current } = useGame()
  const list = maps.state.status === 'ready' ? maps.state.data : null
  const here = list?.maps.filter(m => shows(m.gameSet)) ?? []
  const elsewhere = (list?.maps.length ?? 0) - here.length
  const builtIns = list?.builtIns?.filter(m => shows(m.gameSet ?? DEFAULT_GAME_SET)) ?? []
  const atLimit = !!list && list.maps.length >= list.limit
  // Without the Mythoi the maps still show, in one group with no title.
  const known = mythoi.state.status === 'ready' ? mythoi.state.data : []
  const worlds = known.filter(m => shows(m.gameSet))

  return (
    <Shell auth={auth} wide>
      <header className="panel-head">
        <h1>Your maps</h1>
        {startNew
          ? <Link to={{ name: 'maps' }} className="account-btn">Close</Link>
          : <button type="button" className="account-btn primary" onClick={() => newMapIn(null)}>New map</button>}
      </header>

      {startNew && (
        <section className="panel" aria-labelledby="new-map-title">
          <h2 id="new-map-title">New map</h2>
          {/* One started in a Mythos waits for it, since it sets the map's game. */}
          {list && !(mythosId && mythoi.state.status === 'loading')
            ? <NewMapForm key={`${mythosId ?? ''}-${presses}-${current}`} autoFocus atLimit={atLimit} limit={list.limit} mythos={known.find(m => m.id === mythosId)} />
            : <p className="muted">Loading…</p>}
        </section>
      )}

      {error && <p className="notice error" role="alert">{error}</p>}
      {mythoi.state.status === 'error' && <LoadState state={mythoi.state} reload={mythoi.reload} what="your Mythoi" />}
      {maps.state.status !== 'ready' || mythoi.state.status === 'loading'
        ? <LoadState state={maps.state.status === 'ready' ? { status: 'loading' } : maps.state} reload={maps.reload} what="your maps" />
        : here.length === 0
          ? <p className="muted">{NO_MAPS}</p>
          : mapGroups(here, worlds).map(g => {
            const id = `maps-${g.mythos?.id ?? 'none'}`
            return (
              <section key={id} className="map-group" aria-labelledby={worlds.length ? id : undefined} aria-label={worlds.length ? undefined : 'Your maps'}>
                {worlds.length > 0 && (
                  <div className="panel-head">
                    <div>
                      {g.mythos && <p className="eyebrow">Mythos</p>}
                      <h2 id={id}>{g.mythos ? <Link to={{ name: 'mythos', id: g.mythos.id }} className="heading-link">{g.mythos.title}</Link> : 'Not in a Mythos'}</h2>
                    </div>
                    {g.mythos && (
                      <button type="button" className="link-btn" aria-label={`New map in ${g.mythos.title}`} onClick={() => newMapIn(g.mythos)}>New map here</button>
                    )}
                  </div>
                )}
                <ul className="map-cards">
                  {g.maps.map(m => <MapCard key={m.id} map={m} deleting={deleting === m.id} onDelete={() => void remove(m.id, m.name)} />)}
                </ul>
              </section>
            )
          })}
      {list && list.maps.length > 0 && <p className="muted">{list.maps.length} of {list.limit} maps{elsewhere > 0 && `, ${elsewhere} of them in another game`}.</p>}

      {list && builtIns.length > 0 && <BuiltInMaps maps={builtIns} atLimit={atLimit} limit={list.limit} />}
    </Shell>
  )
}
