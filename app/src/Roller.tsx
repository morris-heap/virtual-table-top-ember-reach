import { lazy, Suspense, useState } from 'react'
import core from '../../data/core.json'
import AccountBar from './auth/AccountBar.tsx'
import type { Auth } from './auth/useAuth.ts'
import { Logo } from './Landing.tsx'
import Link from './Link.tsx'
import { DEGREE_HINT, DEGREE_LABEL, endScene, MAX_STEPS, netModifierDie, rollTest, type TestResult } from './engine/dice'

// The 3D dice tray loads on demand, so the Test roller's first load stays small (VTTER-79).
const DiceTray = lazy(() => import('./dice/DiceTray.tsx'))

const HEAT_MAX = core.heat.max

type Mode = 'test' | 'tray'

function Stepper({ label, value, min, max, signed = false, onChange }: {
  label: string; value: number; min: number; max: number; signed?: boolean; onChange: (v: number) => void
}) {
  return (
    <div className="stepper">
      <span className="stepper-label">{label}</span>
      <div className="stepper-controls">
        <button type="button" aria-label={`Decrease ${label}`} onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min}>−</button>
        <output aria-live="polite">{signed && value > 0 ? `+${value}` : value}</output>
        <button type="button" aria-label={`Increase ${label}`} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max}>+</button>
      </div>
    </div>
  )
}

function describeMod(plunders: number, perils: number) {
  const die = netModifierDie(plunders, perils)
  if (die === 0) return 'No modifier die'
  return die > 0 ? `Plunder: +1d${die}` : `Peril: −1d${-die}`
}

/** The Test roller and Heat tracker: the app itself, for signed-in users and guests. */
export default function Roller({ auth, onHome }: { auth: Auth; onHome?: () => void }) {
  const [attribute, setAttribute] = useState(2)
  const [skill, setSkill] = useState(1)
  const [dc, setDc] = useState(12)
  const [plunders, setPlunders] = useState(0)
  const [perils, setPerils] = useState(0)
  const [heat, setHeat] = useState(0)
  const [history, setHistory] = useState<TestResult[]>([])
  const [mode, setMode] = useState<Mode>('test')
  const last = history[0]

  function onRoll() {
    const r = rollTest({ attribute, skill, dc, plunders, perils })
    setHistory(h => [r, ...h].slice(0, 10))
    if (r.heatGained) setHeat(m => Math.min(HEAT_MAX, m + r.heatGained))
  }

  return (
    <main className={mode === 'tray' ? 'wide' : undefined}>
      <div className="topbar">
        {onHome
          ? <button type="button" className="brand" onClick={onHome} aria-label="Emberreach home"><Logo size={26} /><span>Emberreach</span></button>
          : <span className="brand"><Logo size={26} /><span>Emberreach</span></span>}
        <AccountBar auth={auth} />
      </div>
      <header>
        <p className="eyebrow">Emberreach · v{core.version}</p>
        <h1>{mode === 'test' ? 'Test Roller' : 'Dice Tray'}</h1>
        <p className="sub">
          {mode === 'test'
            ? 'd20 + Attribute + Skill vs DC. Plunders and Perils cancel one for one.'
            : 'Throw any mix of dice and add them up. For the table: no Attributes, DCs or Heat.'}
        </p>
        {onHome && <p className="muted">Trying something new: <Link to={{ name: 'slice' }}>Fissionbreak</Link>, a mech battle whose rules run from its GameSet's tables.</p>}
      </header>

      <div className="tabs" role="tablist" aria-label="Roller mode">
        <button type="button" role="tab" id="tab-test" aria-selected={mode === 'test'} aria-controls="roller-panel" onClick={() => setMode('test')}>Test</button>
        <button type="button" role="tab" id="tab-tray" aria-selected={mode === 'tray'} aria-controls="roller-panel" onClick={() => setMode('tray')}>Dice tray</button>
      </div>

      {mode === 'tray' && (
        <div id="roller-panel" role="tabpanel" aria-labelledby="tab-tray" className="roller-panel">
          <Suspense fallback={<p className="muted" role="status">Loading the dice tray…</p>}>
            <DiceTray />
          </Suspense>
        </div>
      )}

      {mode === 'test' && <div id="roller-panel" role="tabpanel" aria-labelledby="tab-test" className="roller-panel">

      <section className="panel" aria-label="Test setup">
        <div className="grid">
          <Stepper label="Attribute" value={attribute} min={-1} max={5} signed onChange={setAttribute} />
          <Stepper label="Skill rank" value={skill} min={0} max={4} signed onChange={setSkill} />
          <Stepper label="Plunders" value={plunders} min={0} max={MAX_STEPS} onChange={setPlunders} />
          <Stepper label="Perils" value={perils} min={0} max={MAX_STEPS} onChange={setPerils} />
        </div>

        <fieldset className="dcs">
          <legend>Difficulty</legend>
          {core.difficulties.map(d => (
            <button key={d.dc} type="button" className={d.dc === dc ? 'chip active' : 'chip'} aria-pressed={d.dc === dc} onClick={() => setDc(d.dc)}>
              {d.name} <span>{d.dc}</span>
            </button>
          ))}
        </fieldset>

        <p className="mod">{describeMod(plunders, perils)}</p>
        <button type="button" className="roll" onClick={onRoll}>Roll the Test</button>
      </section>

      {last && (
        <section className={`result ${last.degree}`} aria-live="polite" aria-label="Result">
          <div className="total">{last.total}</div>
          <div>
            <h2>{DEGREE_LABEL[last.degree]}</h2>
            <p>{DEGREE_HINT[last.degree]}</p>
            <p className="math">
              d20 <b>{last.natural}</b> + {attribute} + {skill}
              {last.modDie && <> {last.modDie.sign > 0 ? '+' : '−'} d{last.modDie.sides} <b>{last.modDie.roll}</b></>}
              {' '}vs DC {last.dc} ({last.margin >= 0 ? '+' : ''}{last.margin})
            </p>
          </div>
        </section>
      )}

      <section className="panel heat" aria-label="Heat">
        <div className="heat-head">
          <h2>Party Heat</h2>
          <div className="pips" aria-label={`${heat} of ${HEAT_MAX}`}>
            {Array.from({ length: HEAT_MAX }, (_, i) => <span key={i} className={i < heat ? 'pip on' : 'pip'} />)}
          </div>
        </div>
        <div className="heat-actions">
          <button type="button" onClick={() => setHeat(m => Math.min(HEAT_MAX, m + 1))}>+1</button>
          <button type="button" onClick={() => setHeat(m => Math.max(0, m - 1))}>−1</button>
          <button type="button" onClick={() => setHeat(endScene)} title="Heat empties at the end of each scene">End scene</button>
        </div>
        <ul className="costs">
          {core.heat.costs.map(c => (
            <li key={c.effect}>
              <button type="button" disabled={heat < c.cost} onClick={() => setHeat(m => m - c.cost)}>
                <span className="cost">{c.cost}</span> {c.effect}
              </button>
            </li>
          ))}
        </ul>
      </section>

      {history.length > 1 && (
        <section className="panel" aria-label="Recent rolls">
          <h2>Recent rolls</h2>
          <ol className="history">
            {history.slice(1).map((r, i) => (
              <li key={i}><b>{r.total}</b> vs {r.dc}: {DEGREE_LABEL[r.degree]} <span>(d20 {r.natural})</span></li>
            ))}
          </ol>
        </section>
      )}
      </div>}

      <footer>First iteration of the Emberreach companion · <a href="https://github.com/morris-heap/virtual-table-top-ember-reach">GitHub</a></footer>
    </main>
  )
}
