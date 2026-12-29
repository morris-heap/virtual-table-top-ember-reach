// Your tokens on the Test roller (VTTER-217): one character's, on this device only, run by the same token rules as the
// live table (api/src/tokens.ts). Every word comes from the GameSet.
import { gainId, priceOf, spendPays } from '../../api/src/tokens.ts'
import { tokenCount, tokenWorth } from './engine/live.ts'
import type { BetsDef } from './engine/roller.ts'
import type { RollerTokens } from './useRollerTokens.ts'

export default function TokenPanel({ tokens, bets }: { tokens: RollerTokens; bets: BetsDef }) {
  const { def, id: characterId, held, cap, level, act, betting } = tokens
  const count = tokenCount(def.prop, held)
  const label = def.prop.label
  const stakes = def.prop.colours.filter(c => bets.colours[c.id] && !def.bet.colours[c.id]?.spendOnly)
  return (
    <section className="panel" aria-label={label}>
      <div className="pool-head">
        <h2>Your {label.toLowerCase()}</h2>
        <span>{count} of {cap}{def.prop.worthLabel && ` · worth ${tokenWorth(def.prop, held)} ${def.prop.worthLabel}`}</span>
      </div>
      <p>{def.prop.colours.map(c => <span key={c.id} className="live-token" style={c.tint && { background: c.tint.background, color: c.tint.text }}>{held[c.id] ?? 0} {c.label.toLowerCase()} </span>)}</p>
      <label className="field">
        <span>Level</span>
        <select value={level} onChange={e => tokens.setLevel(Number(e.target.value))}>
          {Array.from({ length: def.cap.levels.max - def.cap.levels.min + 1 }, (_, i) => i + def.cap.levels.min)
            .map(n => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <div className="pool-actions">
        <button type="button" onClick={() => act({ action: 'session' })} disabled={count >= cap}>{def.session.label}</button>
        {def.gain.map(g => (
          <button key={gainId(g)} type="button" disabled={count >= cap || !tokens.has(g.colour)} onClick={() => act({ action: 'gain', characterId, id: gainId(g) })}>{g.label}</button>
        ))}
        {def.onGain?.map(g => (
          <button key={g.property} type="button" disabled={count >= cap || !tokens.bag[g.colour]} onClick={() => tokens.earn(g.property)}>{g.label}</button>
        ))}
      </div>
      {stakes.length > 0 && (
        <fieldset className="dcs">
          <legend>{def.bet.label} on the next roll</legend>
          <button type="button" className={betting ? 'chip' : 'chip active'} aria-pressed={!betting} onClick={() => tokens.setBetting('')}>No {def.bet.label.toLowerCase()}</button>
          {stakes.map(c => (
            <button
              key={c.id} type="button" disabled={!held[c.id]} title={def.bet.colours[c.id].text}
              className={betting === c.id ? 'chip active' : 'chip'} aria-pressed={betting === c.id} onClick={() => tokens.setBetting(c.id)}
            >
              {def.bet.label} {c.label.toLowerCase()}
            </button>
          ))}
          {betting && <p className="fine">{def.bet.colours[betting].text}</p>}
        </fieldset>
      )}
      <ul className="costs">
        {def.spend.items.map(item => (
          <li key={item.id}>
            <button type="button" disabled={!spendPays(def.prop, held, item)} onClick={() => act({ action: 'spend', characterId, id: item.id })}>
              <span className="cost">{priceOf(def, item)}</span> {item.effect}
            </button>
          </li>
        ))}
      </ul>
      {tokens.lost && def.pot && <p className="fine">Lost on bets: {tokens.lost} to {def.pot.label}.</p>}
      {tokens.error && <p className="notice error" role="alert">{tokens.error}</p>}
    </section>
  )
}
