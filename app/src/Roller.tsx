import { lazy, Suspense, useState } from 'react'
import AccountBar from './auth/AccountBar.tsx'
import type { Auth } from './auth/useAuth.ts'
import { Logo } from './Landing.tsx'
import Link from './Link.tsx'
import QuickPicks from './QuickPicks.tsx'
import TokenPanel from './RollerTokens.tsx'
import Stepper from './Stepper.tsx'
import { useTokens } from './useRollerTokens.ts'
import { aboutOf } from './engine/about.ts'
import { betResult, netModifierDie, rollCheck, upgraded, type CheckResult } from './engine/dice.ts'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import { useGame } from './gameContext.ts'
import { rollerOf, rollers, type CheckDef, type RollerDef } from './engine/roller.ts'
import { PRODUCT_NAME, REPOSITORY, SLICE_GAMESETS } from './product.ts'

// The 3D dice tray loads on demand, so the Test roller's first load stays small (VTTER-79).
const DiceTray = lazy(() => import('./dice/DiceTray.tsx'))

type Mode = 'test' | 'tray' | 'quick'

function describeMod(check: CheckDef, ups: number, downs: number) {
  const die = netModifierDie(check, ups, downs)
  if (die === 0 || !check.modifier) return 'No modifier die'
  return die > 0 ? `${check.modifier.up.one}: +1d${die}` : `${check.modifier.down.one}: −1d${-die}`
}

/** One GameSet's check and your tokens, as its roller.json describes them (VTTER-251). */
function CheckRoller({ roller }: { roller: RollerDef }) {
  const { check, bets } = roller
  const tokens = useTokens(roller.tokens)
  const [values, setValues] = useState<Record<string, number>>(() => Object.fromEntries(check.inputs.map(i => [i.id, i.start])))
  const [target, setTarget] = useState(check.start.dc)
  const [ups, setUps] = useState(0)
  const [downs, setDowns] = useState(0)
  const [history, setHistory] = useState<CheckResult[]>([])
  const last = history[0]
  const steps = check.modifier?.dice.length ?? 0

  function onRoll() {
    const colour = tokens?.betting
    const bet = colour ? bets?.colours[colour] : undefined
    const rolled = rollCheck(check, { values, target, ups: ups + (bet?.extraUp ?? 0), downs })
    let shown: CheckResult = rolled
    if (colour && bets) {
      const result = betResult(bets, rolled.degree)
      tokens.act({ action: 'bet', characterId: tokens.id, colour, result })
      if (result !== 'lost') shown = { ...rolled, degree: upgraded(check, rolled.degree, bet?.upgrade) }
      tokens.setBetting('')
    }
    // Taken for what was rolled, not for what a bet raised it to.
    if (rolled.degree.gives) tokens?.gain(rolled.degree.gives)
    setHistory(h => [shown, ...h].slice(0, 10))
  }

  /** Spend-only colours raise a roll already made. */
  const rescues = last && tokens && bets
    ? Object.entries(bets.colours).filter(([c, b]) =>
      tokens.def.bet.colours[c]?.spendOnly && (tokens.held[c] ?? 0) > 0 && b.upgrade?.[last.degree.id])
    : []
  function rescue(colour: string) {
    tokens!.act({ action: 'bet', characterId: tokens!.id, colour, result: 'won' })
    setHistory(([first, ...rest]) => [{ ...first, degree: upgraded(check, first.degree, bets!.colours[colour].upgrade) }, ...rest])
  }

  return (
    <>
      <section className="panel" aria-label={`${check.name} setup`}>
        <div className="grid">
          {check.inputs.map(i => (
            <Stepper key={i.id} label={i.label} value={values[i.id]} min={i.min} max={i.max} signed
              onChange={v => setValues(all => ({ ...all, [i.id]: v }))} />
          ))}
          {check.modifier && <>
            <Stepper label={check.modifier.up.many} value={ups} min={0} max={steps} onChange={setUps} />
            <Stepper label={check.modifier.down.many} value={downs} min={0} max={steps} onChange={setDowns} />
          </>}
        </div>

        <fieldset className="dcs">
          <legend>{check.targetsLabel}</legend>
          {check.targets.map(t => (
            <button key={t.name} type="button" className={t.dc === target ? 'chip active' : 'chip'} aria-pressed={t.dc === target} onClick={() => setTarget(t.dc)}>
              {t.name} <span>{t.dc}</span>
            </button>
          ))}
        </fieldset>

        {check.modifier && <p className="mod">{describeMod(check, ups, downs)}</p>}
        <button type="button" className="roll" onClick={onRoll}>Roll the {check.name}</button>
      </section>

      {last && (
        <section className={`result ${last.degree.tone}`} aria-live="polite" aria-label="Result">
          <div className="total">{last.total}</div>
          <div>
            <h2>{last.degree.label}</h2>
            <p>{last.degree.hint}</p>
            <p className="math">
              d{check.die} <b>{last.natural}</b>{last.added.map(n => ` + ${n}`).join('')}
              {last.modDie && <> {last.modDie.sign > 0 ? '+' : '−'} d{last.modDie.sides} <b>{last.modDie.roll}</b></>}
              {' '}vs {check.targetLabel} {last.target} ({last.margin >= 0 ? '+' : ''}{last.margin})
            </p>
            {rescues.map(([c]) => (
              <button key={c} type="button" onClick={() => rescue(c)}>
                Spend a {tokens!.def.prop.colours.find(x => x.id === c)?.label.toLowerCase()} one
              </button>
            ))}
          </div>
        </section>
      )}

      {tokens && bets && <TokenPanel tokens={tokens} bets={bets} />}

      {history.length > 1 && (
        <section className="panel" aria-label="Recent rolls">
          <h2>Recent rolls</h2>
          <ol className="history">
            {history.slice(1).map((r, i) => (
              <li key={i}><b>{r.total}</b> vs {r.target}: {r.degree.label} <span>(d{check.die} {r.natural})</span></li>
            ))}
          </ol>
        </section>
      )}
    </>
  )
}

/** The Test roller, the dice tray and the quick picks: the app itself, for signed-in users and guests. */
export default function Roller({ auth, onHome }: { auth: Auth; onHome?: () => void }) {
  const all = rollers()
  const { current } = useGame()
  const [roller, setRoller] = useState<RollerDef | undefined>(() => rollerOf(current) ?? rollerOf(DEFAULT_GAME_SET) ?? all[0])
  const [picked, setPicked] = useState<Mode>('test')
  // With no GameSet to roll for, the tray and the quick picks still work.
  const mode: Mode = picked === 'test' && !roller ? 'tray' : picked
  const about = aboutOf(roller?.gameSet ?? DEFAULT_GAME_SET)

  return (
    <main className={mode === 'test' ? undefined : 'wide'}>
      <div className="topbar">
        {onHome
          ? <button type="button" className="brand" onClick={onHome} aria-label={`${PRODUCT_NAME} home`}><Logo size={26} /><span>{PRODUCT_NAME}</span></button>
          : <span className="brand"><Logo size={26} /><span>{PRODUCT_NAME}</span></span>}
        <AccountBar auth={auth} />
      </div>
      <header>
        <p className="eyebrow">{about.label}{about.rulesVersion && ` · v${about.rulesVersion}`}</p>
        <h1>{mode === 'quick' ? 'Quick Picks' : mode === 'test' && roller ? `${roller.check.name} Roller` : 'Dice Tray'}</h1>
        <p className="sub">
          {mode === 'quick' ? 'Toss a coin, throw a hand, draw straws or cards, or spin a wheel.'
            : mode === 'test' && roller ? roller.check.summary : roller?.tray ?? 'Throw any mix of dice and add them up.'}
        </p>
        {onHome && SLICE_GAMESETS.map(gameSet => {
          const slice = aboutOf(gameSet)
          return <p key={gameSet} className="muted">Trying something new: <Link to={{ name: 'slice', gameSet }}>{slice.label}</Link>{slice.slice && `, ${slice.slice}`}.</p>
        })}
      </header>

      {all.length > 1 && (
        <label className="field">
          <span>Game</span>
          <select value={roller?.gameSet} onChange={e => setRoller(rollerOf(e.target.value))}>
            {all.map(r => <option key={r.gameSet} value={r.gameSet}>{aboutOf(r.gameSet).label}</option>)}
          </select>
        </label>
      )}

      <div className="tabs" role="tablist" aria-label="Roller mode">
        {roller && <button type="button" role="tab" id="tab-test" aria-selected={mode === 'test'} aria-controls="roller-panel" onClick={() => setPicked('test')}>{roller.check.name}</button>}
        <button type="button" role="tab" id="tab-tray" aria-selected={mode === 'tray'} aria-controls="tray-panel" onClick={() => setPicked('tray')}>Dice tray</button>
        <button type="button" role="tab" id="tab-quick" aria-selected={mode === 'quick'} aria-controls="quick-panel" onClick={() => setPicked('quick')}>Quick picks</button>
      </div>

      {mode === 'tray' && (
        <div id="tray-panel" role="tabpanel" aria-labelledby="tab-tray" className="roller-panel">
          <Suspense fallback={<p className="muted" role="status">Loading the dice tray…</p>}>
            <DiceTray />
          </Suspense>
        </div>
      )}

      {/* Hidden on the tray, not unmounted, so your tokens and the recent rolls are still there on the way back. */}
      {roller && (
        <div id="roller-panel" role="tabpanel" aria-labelledby="tab-test" className="roller-panel" hidden={mode !== 'test'}>
          <CheckRoller key={roller.gameSet} roller={roller} />
        </div>
      )}

      {/* Kept mounted too, so the deck keeps its drawn cards out and the names stay typed. */}
      <div id="quick-panel" role="tabpanel" aria-labelledby="tab-quick" className="roller-panel" hidden={mode !== 'quick'}>
        <QuickPicks />
      </div>

      <footer>First iteration of the {PRODUCT_NAME} companion · <a href={REPOSITORY}>GitHub</a></footer>
    </main>
  )
}
