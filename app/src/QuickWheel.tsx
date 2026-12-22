// The two wheels on the Quick picks tab (VTTER-300): roulette, with its printed numbers and no bets, and a spinner with
// slots you write. Where a wheel stops is picked first, then it turns to it.
import { useEffect, useState } from 'react'
import { Choice, OwnList } from './QuickOwn.tsx'
import {
  MAX_SLOTS, MIN_SLOTS, readList, spinWheel, turnTo, WHEEL_KINDS, wheelOf, type Ink, type Pocket, type WheelKind,
} from './engine/quickPicks.ts'
import { useMedia } from './useMedia.ts'
import { useSavedText } from './useSavedText.ts'

const SPIN_MS = 3500
const KINDS: Record<WheelKind, string> = { single: 'One zero', double: 'Two zeros' }
const INKS: Record<Ink, string> = { red: '#b3261e', black: '#1d2330', green: '#1f6b3f' }
const R = 95

/** Slots take their colours from around the colour circle, dark enough for white words. */
const fill = (p: Pocket, i: number, of: number) => (p.ink ? INKS[p.ink] : `hsl(${Math.round((i * 360) / of)} 50% 32%)`)

function slice(i: number, of: number): string {
  const at = (n: number) => {
    const a = ((n - 0.5) / of) * 2 * Math.PI
    return `${(R * Math.sin(a)).toFixed(3)} ${(-R * Math.cos(a)).toFixed(3)}`
  }
  return `M0 0L${at(i)}A${R} ${R} 0 0 1 ${at(i + 1)}Z`
}

const short = (label: string) => (label.length > 14 ? `${label.slice(0, 13)}…` : label)

/** One wheel: where it is turned to, and where it stopped. `clear` forgets that, for when its pockets change. */
function useSpin(pockets: number) {
  const still = useMedia('(prefers-reduced-motion: reduce)')
  const [angle, setAngle] = useState(0)
  const [stop, setStop] = useState<number | null>(null)
  const [spinning, setSpinning] = useState(false)

  useEffect(() => {
    if (!spinning) return
    const timer = setTimeout(() => setSpinning(false), SPIN_MS)
    return () => clearTimeout(timer)
  }, [spinning])

  return {
    angle, spinning,
    stop: spinning ? null : stop,
    clear: () => setStop(null),
    spin: () => {
      const next = spinWheel(pockets)
      setStop(next)
      setAngle(a => turnTo(a, next, pockets))
      setSpinning(!still)
    },
  }
}

function WheelFace({ pockets, angle, spinning }: { pockets: Pocket[]; angle: number; spinning: boolean }) {
  const turn = (i: number) => `rotate(${(i * 360) / pockets.length})`
  return (
    <div className="wheel" aria-hidden="true">
      <svg viewBox="-100 -104 200 204">
        <g className="wheel-turn" style={{ transform: `rotate(${angle}deg)`, transition: spinning ? `transform ${SPIN_MS}ms cubic-bezier(.12, .7, .1, 1)` : 'none' }}>
          {pockets.map((p, i) => <path key={i} d={slice(i, pockets.length)} fill={fill(p, i, pockets.length)} />)}
          {/* A number stands at the rim. A slot's words run along its slice. */}
          {pockets.map((p, i) => (p.ink
            ? <text key={i} fontSize="8" transform={`${turn(i)} translate(0 -85)`}>{p.label}</text>
            : <text key={i} fontSize={pockets.length > 24 ? 5 : 7} transform={`${turn(i)} translate(0 -57) rotate(-90)`}>{short(p.label)}</text>))}
        </g>
        <circle className="wheel-rim" r={R + 2} />
        <circle className="wheel-hub" r="16" />
        <path className="wheel-pointer" d="M-7 -103H7L0 -90Z" />
      </svg>
    </div>
  )
}

/** The numbered wheel. */
export function Roulette() {
  const [kind, setKind] = useState<WheelKind>('single')
  const pockets = wheelOf(kind)
  const wheel = useSpin(pockets.length)
  const landed = wheel.stop === null ? undefined : pockets[wheel.stop]

  return (
    <section className="panel" aria-label="Roulette wheel">
      <h2>Roulette wheel</h2>
      <Choice label="Wheel" options={WHEEL_KINDS} names={KINDS} value={kind} disabled={wheel.spinning} onPick={k => { setKind(k); wheel.clear() }} />
      <WheelFace pockets={pockets} angle={wheel.angle} spinning={wheel.spinning} />
      <div className="qp-result" role="status" aria-label="Roulette result">
        {landed
          ? <div><b className="qp-say">{landed.label}</b><p className="muted">{landed.ink![0]!.toUpperCase() + landed.ink!.slice(1)}</p></div>
          : <p className="muted">{wheel.spinning ? 'Spinning…' : 'Every number is as likely as the next.'}</p>}
      </div>
      <button type="button" className="roll" disabled={wheel.spinning} onClick={wheel.spin}>Spin the roulette wheel</button>
    </section>
  )
}

/** The wheel whose slots you write. */
export function Spinner() {
  const [text, setText] = useSavedText('quick.spinner')
  const pockets = readList(text, MAX_SLOTS).map((label): Pocket => ({ label }))
  const wheel = useSpin(pockets.length)
  const ready = pockets.length >= MIN_SLOTS
  const landed = wheel.stop === null ? undefined : pockets[wheel.stop]

  return (
    <section className="panel" aria-label="Spinner wheel">
      <h2>Spinner wheel</h2>
      <OwnList label="Slots, one per line" hint={`${MIN_SLOTS} to ${MAX_SLOTS}. Repeat a line to make it more likely. Saved on this device only.`}
        value={text} disabled={wheel.spinning} onChange={v => { setText(v); wheel.clear() }} />
      {ready && <WheelFace pockets={pockets} angle={wheel.angle} spinning={wheel.spinning} />}
      <div className="qp-result" role="status" aria-label="Spinner result">
        {landed
          ? <b className="qp-say">{landed.label}</b>
          : <p className="muted">{wheel.spinning ? 'Spinning…' : ready ? 'Every slot is as likely as the next.' : `Write at least ${MIN_SLOTS} slots to spin.`}</p>}
      </div>
      <button type="button" className="roll" disabled={!ready || wheel.spinning} onClick={wheel.spin}>Spin the spinner</button>
    </section>
  )
}
