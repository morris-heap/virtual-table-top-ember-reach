// A roll's dice on every member's stage (VTTER-234), over whatever is staged. The result comes with the live table, fixed,
// and only for the rolls this member may see; each page then shows dice landing on exactly those faces. With motion off,
// or where 3D can't run, the faces show at once. It names no game: what a die is called and its colours are the GameSet's.
//
// It is also where you throw dice yourself (VTTER-266, VTTER-301): what is in your `hand` lies on the stage to be picked up
// and flung. The API is asked what they show at the moment they leave the hand, and they land on that.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FightView, LiveView } from './api/types.ts'
import RollCardBody from './RollCardBody.tsx'
import type { RollCardView } from './engine/rollCard.ts'
import DieIcon from './dice/DieIcon.tsx'
import type { StageScene } from './dice/stageScene.ts'
import { loadStyles } from './dice/styles.ts'
import { styleFor, type DiceStyle } from './engine/diceStyle.ts'
import { freshRolls, heldDice, kindOf, stageDice, type Seen, type StageDie } from './engine/sharedDice.ts'
import type { DieKind } from './engine/polyhedra.ts'

/** A free throw's rolls come with its own number, made negative so that it is never one of a fight's. */
type Roll = FightView['rolls'][number] & { free?: { mine: boolean; total: number } }
type Looks = FightView['labels']['dice']
type Throws = NonNullable<LiveView['throws']>

/** How long landed dice stay, and how long before the next throw takes their place, in milliseconds. */
export const STAY_MS = 7000
/** What only the GM saw stays longer, so they can show it to the table. */
const KEEP_MS = 20_000
const NEXT_MS = 1500
/** How long dice stay in the air for a throw the API took, before they are put away. */
const LOST_MS = 4000

/** Dice you are about to throw. */
export interface DiceInHand {
  /** Another key is another throw. */
  key: string
  /** Thrown freely, rather than for a roll in the fight. */
  free: boolean
  label: string
  dice: { sides: number; count: number; look?: string }[]
  /** Asks the API for the result. Says whether it took the throw. */
  onThrow: () => Promise<boolean>
  onPutBack?: () => void
}

interface Props {
  /** The fight as this member sees it: null with none, undefined until the table has loaded. */
  fight: FightView | null | undefined
  /** Dice thrown freely, as this member sees them. */
  throws?: Throws
  /** Dice roll across the stage. Off, their faces show at once. */
  motion: boolean
  hand?: DiceInHand | null
  /** Looks for dice outside a fight, by the key a roll names. The same object each time. */
  looks?: Looks
  /** The GM shows the table rolls only they saw. */
  onShare?: (rolls: number[]) => void
  busy?: boolean
}

const asRolls = (t: Throws[number]): Roll[] => t.rolls.map(r => ({ ...r, n: -t.n, free: { mine: t.mine, total: t.total } }))

export default function StageDice({ fight, throws, motion, hand, looks: always, onShare, busy }: Props) {
  // One throw: everything new when it began. `landed` once its faces may be read. `air` when a throw by hand is already flying.
  const [shown, setShown] = useState<{ rolls: Roll[]; looks: Looks; landed: boolean; air?: boolean } | null>(null)
  const waiting = useRef<{ rolls: Roll[]; looks: Looks }>({ rolls: [], looks: undefined })
  // Dice are on their way, or have only just landed: nothing else is thrown.
  const [throwing, setThrowing] = useState(false)
  const busyAir = useRef(false)
  const setAir = useCallback((on: boolean) => { busyAir.current = on; setThrowing(on) }, [])
  /** What left your hand and has no result yet. */
  const flying = useRef<{ free: boolean } | null>(null)
  const holding = useRef(false)
  const seen = useRef<Seen | null>(null)
  const seenThrows = useRef<Set<number> | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<StageScene | null>(null)
  const [flat, setFlat] = useState(false)

  /** The 3D stage, made on first use, or null where it can't run. */
  const getScene = useCallback(async () => {
    try {
      const { createStageScene } = await import('./dice/stageScene.ts')
      if (!canvas.current) return null
      return scene.current ??= createStageScene(canvas.current)
    } catch {
      return null
    }
  }, [])

  /** Throws what is waiting, if nothing else is in the air. */
  const next = useCallback(() => {
    if (busyAir.current || !waiting.current.rolls.length) return
    // With dice in your hand they stay there, and this shows only its faces.
    if (!holding.current) setAir(true)
    setShown({ ...waiting.current, landed: false })
    waiting.current = { rolls: [], looks: undefined }
  }, [setAir])

  useEffect(() => {
    if (fight === undefined) return
    const out = freshRolls(seen.current, fight && { rolls: fight.rolls ?? [], log: fight.log.at(-1)?.n ?? -1 })
    seen.current = out.seen
    const known = seenThrows.current
    seenThrows.current = new Set(throws?.map(t => t.n))
    const free = known ? (throws ?? []).filter(t => !known.has(t.n)).flatMap(asRolls) : []
    const fresh: Roll[] = [...out.fresh, ...free]
    if (!fresh.length) return
    const looks = always || fight?.labels.dice ? { ...always, ...fight?.labels.dice } : undefined
    const air = flying.current
    const mine = air ? fresh.filter(r => (air.free ? r.free?.mine : !r.free)) : []
    if (mine.length) {
      // What the dice in the air are to show.
      flying.current = null
      setShown({ rolls: mine, looks, landed: false, air: true })
    }
    const others = fresh.filter(r => !mine.includes(r))
    if (others.length) waiting.current = { rolls: [...waiting.current.rolls, ...others], looks }
    next()
  }, [fight, throws, always, next])

  const rolls = shown?.rolls
  const looks = shown?.looks
  const landed = !!shown?.landed
  const air = !!shown?.air

  // Throw them. Once landed, a throw that is waiting goes after a moment to read this one.
  useEffect(() => {
    if (!rolls || landed) return
    let off = false
    const land = () => { if (!off) setShown(s => s && { ...s, landed: true }) }
    const dice = stageDice(rolls)
    // Dice in your hand stay there: what others roll then shows only its faces.
    if (!air && (!motion || flat || !dice.length || holding.current)) {
      if (!holding.current) scene.current?.clear()
      land()
      return
    }
    void getScene().then(s => {
      if (off) return
      if (!s) {
        // The faces alone from now on.
        setFlat(true)
        return land()
      }
      s[air ? 'land' : 'throwDice'](dice, styleIn(looks), land)
    })
    return () => { off = true }
  }, [rolls, looks, landed, air, motion, flat, getScene])

  useEffect(() => {
    if (!landed) return
    const timer = setTimeout(() => { setAir(false); next() }, motion ? NEXT_MS : 0)
    return () => clearTimeout(timer)
  }, [landed, rolls, motion, next, setAir])

  useEffect(() => () => { scene.current?.dispose(); scene.current = null }, [])

  // Your hand. The dice lie on the stage once nothing else rolls there.
  const latest = useRef(hand)
  useEffect(() => { latest.current = hand })
  const handLooks = useRef<Looks>(undefined)
  useEffect(() => { handLooks.current = { ...always, ...fight?.labels.dice } })
  const inHand = !!hand && !throwing
  // Goes up each time a throw comes back to the hand, so the dice are laid out again.
  const [back, setBack] = useState(0)
  const key = hand?.key

  const release = useCallback(async () => {
    const now = latest.current
    if (!now || flying.current) return
    holding.current = false
    const mine = { free: now.free }
    flying.current = mine
    setAir(true)
    const took = await now.onThrow()
    const lost = () => {
      if (flying.current !== mine) return
      flying.current = null
      scene.current?.clear()
      // Refused: they are back in the hand.
      setAir(false)
      setBack(n => n + 1)
      next()
    }
    if (took) setTimeout(lost, LOST_MS)
    else lost()
  }, [next, setAir])

  useEffect(() => {
    if (!inHand || !motion || flat) return
    let off = false
    void getScene().then(s => {
      const now = latest.current
      if (off || !now) return
      if (!s) return setFlat(true)
      holding.current = true
      s.hold(heldDice(now.dice), styleIn(handLooks.current), () => void release())
    })
    return () => {
      off = true
      // Put back, not thrown.
      if (holding.current) scene.current?.clear()
      holding.current = false
    }
  }, [inHand, key, back, motion, flat, getScene, release])

  /** The Roll button: the same throw, without a hand. */
  function roll() {
    if (holding.current && scene.current) scene.current.toss()
    else void hand?.onThrow()
  }

  const secret = [...new Set((rolls ?? []).filter(r => (r.free ? throws?.find(t => t.n === -r.n) : fight?.rolls?.find(x => x.n === r.n))?.secret).map(r => r.n))]
  const kept = secret.length > 0 && !!onShare
  const put = useCallback(() => {
    setShown(null)
    if (!holding.current) scene.current?.clear()
    setAir(false)
    next()
  }, [next, setAir])
  // Landed dice clear off by themselves. Those of a throw since are not touched.
  useEffect(() => {
    if (!landed) return
    const timer = setTimeout(() => { if (flying.current) setShown(null); else put() }, kept ? KEEP_MS : STAY_MS)
    return () => clearTimeout(timer)
  }, [landed, rolls, kept, put])

  return (
    <>
      <canvas ref={canvas} className="stage-dice" aria-hidden="true" />
      {inHand && (
        <div className="stage-hand" role="group" aria-label="Dice in your hand">
          <span role="status">{hand.label}{motion && !flat && <span className="muted"> Grab them and fling.</span>}</span>
          <button type="button" className="roll dice-roll" disabled={busy} onClick={roll}>Roll</button>
          {hand.onPutBack && <button type="button" className="btn ghost" disabled={busy} onClick={hand.onPutBack}>Put back</button>}
        </div>
      )}
      {shown?.landed && (
        <div className="stage-roll" role="group" aria-label="Dice rolled">
          <Shown rolls={shown.rolls} looks={looks} fight={fight} throws={throws} />
          <div className="stage-roll-actions">
            {kept && <button type="button" className="chip" disabled={busy} onClick={() => onShare(secret)}>Show the table</button>}
            <button type="button" className="chip" aria-label="Clear the dice" onClick={() => (flying.current ? setShown(null) : put())}>×</button>
          </div>
        </div>
      )}
    </>
  )
}

const lookStyle = (look: { body: string; number: string }): DiceStyle => ({ body: look.body, number: look.number, finish: 'opaque' })

/** How each die is drawn: the GameSet's look for it, or this device's own colours. */
function styleIn(looks: Looks): (d: StageDie) => DiceStyle {
  const styles = loadStyles()
  return d => (looks?.[d.look ?? ''] ? lookStyle(looks[d.look!]) : styleFor(styles, d.kind))
}

/** The rolls that landed, each as its card (VTTER-333). One with no card yet, such as dice thrown by hand while the rest of the roll waits, is its faces. */
function Shown({ rolls, looks, fight, throws }: { rolls: Roll[]; looks: Looks; fight: FightView | null | undefined; throws?: Throws }) {
  const carded = new Set<Roll>()
  const cards: { key: string; card: RollCardView }[] = []
  for (const c of fight?.cards ?? []) {
    const mine = rolls.filter(r => !r.free && c.rolls.includes(r.n))
    if (!mine.length) continue
    mine.forEach(r => carded.add(r))
    cards.push({ key: `f${c.rolls[0]}`, card: c })
  }
  for (const t of throws ?? []) {
    const mine = rolls.filter(r => r.free && r.n === -t.n)
    if (!t.card || !mine.length) continue
    mine.forEach(r => carded.add(r))
    cards.push({ key: `t${t.n}`, card: t.card })
  }
  const rest = rolls.filter(r => !carded.has(r))
  return (
    <div className="roll-card-body">
      {cards.map(c => <div key={c.key} className="roll-card-body"><RollCardBody roll={c.card} /></div>)}
      {rest.length > 0 && <Results rolls={rest} looks={looks} />}
    </div>
  )
}

/** Every die's face, and each roll's total, by who rolled. */
function Results({ rolls, looks }: { rolls: Roll[]; looks: Looks }) {
  const [styles] = useState(loadStyles)
  const people = rolls.reduce<{ who: string; rolls: Roll[] }[]>((all, r) => {
    const last = all.at(-1)
    if (last?.who === r.who) last.rolls.push(r)
    else all.push({ who: r.who, rolls: [r] })
    return all
  }, [])
  const styleOf = (kind: DieKind, look?: { body: string; number: string }) => (look ? lookStyle(look) : styleFor(styles, kind))
  return (
    <ul>
      {people.map(p => (
        <li key={p.rolls[0].n}>
          <b>{p.who}</b>
          {p.rolls.map((r, at) => {
            const kind = kindOf(r.sides)
            const look = r.look === undefined ? undefined : looks?.[r.look]
            const title = look?.name ?? r.label
            // Every kind of die in a free throw adds up together, after the last of them.
            const more = r.free && p.rolls[at + 1]?.n === r.n
            const total = r.free?.total ?? r.total
            return (
              <span key={at} className="stage-roll-one">
                {title && <span className="muted">{title}</span>}
                {r.dice.map((d, i) => (
                  <span key={i} className="stage-roll-die" role="img" aria-label={`d${r.sides}: ${d.face}`}>
                    {kind ? <DieIcon kind={kind} style={styleOf(kind, look)} face={d.face} size={30} /> : <span className="dice-chip">{d.face}</span>}
                  </span>
                ))}
                {!more && (r.dice.length !== 1 || r.dice[0].face !== total) && <b>= {total}</b>}
              </span>
            )
          })}
        </li>
      ))}
    </ul>
  )
}
