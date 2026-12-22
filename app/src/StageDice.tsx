// A roll's dice on every member's stage (VTTER-234), over whatever is staged. The result comes with the live table, fixed,
// and only for the rolls this member may see; each page then shows dice landing on exactly those faces. With motion off,
// or where 3D can't run, the faces show at once. It names no game: what a die is called and its colours are the GameSet's.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FightView } from './api/types.ts'
import DieIcon from './dice/DieIcon.tsx'
import type { StageScene } from './dice/stageScene.ts'
import { loadStyles } from './dice/styles.ts'
import { styleFor, type DiceStyle } from './engine/diceStyle.ts'
import { freshRolls, kindOf, stageDice, type Seen } from './engine/sharedDice.ts'
import type { DieKind } from './engine/polyhedra.ts'

type Roll = FightView['rolls'][number]
type Looks = FightView['labels']['dice']

/** How long landed dice stay, and how long before the next throw takes their place, in milliseconds. */
export const STAY_MS = 7000
/** What only the GM saw stays longer, so they can show it to the table. */
const KEEP_MS = 20_000
const NEXT_MS = 1500

interface Props {
  /** The fight as this member sees it: null with none, undefined until the table has loaded. */
  fight: FightView | null | undefined
  /** Dice roll across the stage. Off, their faces show at once. */
  motion: boolean
  /** The GM shows the table rolls only they saw. */
  onShare?: (rolls: number[]) => void
  busy?: boolean
}

export default function StageDice({ fight, motion, onShare, busy }: Props) {
  // One throw: everything new when it began. `landed` once its faces may be read.
  const [shown, setShown] = useState<{ rolls: Roll[]; looks: Looks; landed: boolean } | null>(null)
  const waiting = useRef<{ rolls: Roll[]; looks: Looks }>({ rolls: [], looks: undefined })
  const throwing = useRef(false)
  const seen = useRef<Seen | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<StageScene | null>(null)
  const flat = useRef(false)

  /** Throws what is waiting, if nothing else is in the air. */
  const next = useCallback(() => {
    if (throwing.current || !waiting.current.rolls.length) return
    throwing.current = true
    setShown({ ...waiting.current, landed: false })
    waiting.current = { rolls: [], looks: undefined }
  }, [])

  useEffect(() => {
    if (fight === undefined) return
    const out = freshRolls(seen.current, fight && { rolls: fight.rolls ?? [], log: fight.log.at(-1)?.n ?? -1 })
    seen.current = out.seen
    if (!out.fresh.length || !fight) return
    waiting.current = { rolls: [...waiting.current.rolls, ...out.fresh], looks: fight.labels.dice }
    next()
  }, [fight, next])

  const rolls = shown?.rolls
  const looks = shown?.looks
  const landed = !!shown?.landed

  // Throw them. Once landed, a throw that is waiting goes after a moment to read this one.
  useEffect(() => {
    if (!rolls || landed) return
    let off = false
    const land = () => { if (!off) setShown(s => s && { ...s, landed: true }) }
    const dice = stageDice(rolls)
    if (!motion || flat.current || !dice.length) {
      scene.current?.clear()
      land()
      return
    }
    void (async () => {
      try {
        if (!scene.current) {
          const { createStageScene } = await import('./dice/stageScene.ts')
          if (off || !canvas.current) return
          scene.current = createStageScene(canvas.current)
        }
        const styles = loadStyles()
        scene.current.throwDice(dice, d => looks?.[d.look ?? ''] ? lookStyle(looks[d.look!]) : styleFor(styles, d.kind), land)
      } catch {
        // No WebGL here: the faces alone from now on.
        flat.current = true
        land()
      }
    })()
    return () => { off = true }
  }, [rolls, looks, landed, motion])

  useEffect(() => {
    if (!landed) return
    const timer = setTimeout(() => { throwing.current = false; next() }, motion ? NEXT_MS : 0)
    return () => clearTimeout(timer)
  }, [landed, rolls, motion, next])

  useEffect(() => () => { scene.current?.dispose(); scene.current = null }, [])

  const secret = (rolls ?? []).filter(r => fight?.rolls?.find(x => x.n === r.n)?.secret).map(r => r.n)
  const kept = secret.length > 0 && !!onShare
  const put = useCallback(() => {
    setShown(null)
    scene.current?.clear()
    throwing.current = false
    next()
  }, [next])
  // Landed dice clear off by themselves.
  useEffect(() => {
    if (!landed) return
    const timer = setTimeout(put, kept ? KEEP_MS : STAY_MS)
    return () => clearTimeout(timer)
  }, [landed, rolls, kept, put])

  return (
    <>
      <canvas ref={canvas} className="stage-dice" aria-hidden="true" />
      {shown?.landed && (
        <div className="stage-roll" role="group" aria-label="Dice rolled">
          <Results rolls={shown.rolls} looks={looks} />
          <div className="stage-roll-actions">
            {kept && <button type="button" className="chip" disabled={busy} onClick={() => onShare(secret)}>Show the table</button>}
            <button type="button" className="chip" aria-label="Clear the dice" onClick={put}>×</button>
          </div>
        </div>
      )}
    </>
  )
}

const lookStyle = (look: { body: string; number: string }): DiceStyle => ({ body: look.body, number: look.number, finish: 'opaque' })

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
          {p.rolls.map(r => {
            const kind = kindOf(r.sides)
            const look = r.look === undefined ? undefined : looks?.[r.look]
            const title = look?.name ?? r.label
            return (
              <span key={r.n} className="stage-roll-one">
                {title && <span className="muted">{title}</span>}
                {r.dice.map((d, i) => (
                  <span key={i} className="stage-roll-die" role="img" aria-label={`d${r.sides}: ${d.face}`}>
                    {kind ? <DieIcon kind={kind} style={styleOf(kind, look)} face={d.face} size={30} /> : <span className="dice-chip">{d.face}</span>}
                  </span>
                ))}
                {(r.dice.length !== 1 || r.dice[0].face !== r.total) && <b>= {r.total}</b>}
              </span>
            )
          })}
        </li>
      ))}
    </ul>
  )
}
