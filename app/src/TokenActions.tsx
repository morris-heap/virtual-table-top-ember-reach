// The live table's token actions (VTTER-217): what a character does with what they hold, and what the GM does with the
// pot. Every word comes from the GameSet's token rules (api/src/tokens.ts), so this names no game's. All of them are the GM's,
// to put right by hand what dice at the table did (VTTER-374): a player taps a token instead (TokenStacks.tsx).
import { useState } from 'react'
import { BET_RESULTS, gainId, GAMBLE_RESULTS, potPays, priceOf, spendPays, type TokenAction, type TokensDef } from '../../api/src/tokens.ts'
import type { LiveCharacter, LiveView } from './api/types.ts'
import { tokenCount, tokensOf } from './engine/live.ts'

type Act = (action: TokenAction) => void

/** The colours with their labels, the one held apart last. */
const coloursOf = (def: TokensDef) =>
  [...def.prop.colours.map(c => ({ id: c.id, label: c.label })), ...(def.prop.apart ? [{ id: def.prop.apart.id, label: def.prop.apart.label }] : [])]

interface ActionProps { def: TokensDef; character: LiveCharacter; name: string; busy: boolean; act: Act }

export function CharacterActions(props: ActionProps) {
  return (
    <details className="token-actions">
      <summary>{props.name}: {props.def.prop.label.toLowerCase()} actions</summary>
      <ActionList {...props} />
    </details>
  )
}

/** `from` is the colour the list was opened from, which a bet starts on. */
export function ActionList({ def, character, name, busy, act, from = '' }: ActionProps & { from?: string }) {
  const held = tokensOf(character.state[def.prop.id])
  const characterId = character.characterId
  const [spend, setSpend] = useState(def.spend.items[0]?.id ?? '')
  const [picked, setPicked] = useState(from)
  const item = def.spend.items.find(i => i.id === spend)
  const affords = item !== undefined && spendPays(def.prop, held, item) !== null
  const bettable = coloursOf(def).filter(c => def.bet.colours[c.id] && (held[c.id] ?? 0) > 0)
  const colour = bettable.find(c => c.id === picked)?.id ?? bettable[0]?.id
  const bet = colour ? def.bet.colours[colour] : undefined
  const max = character.max[def.prop.id]
  const full = max !== null && max !== undefined && tokenCount(def.prop, held) >= max
  const short = tokenCount(def.prop, held) < def.allIn.min
  const holdsApart = def.prop.apart !== undefined && (held[def.prop.apart.id] ?? 0) > 0

  return (
    <>
      {def.gain.length > 0 && (
        <p>
          {def.gain.map(g => (
            <button key={gainId(g)} type="button" disabled={busy || full} onClick={() => act({ action: 'gain', characterId, id: gainId(g) })}>{g.label}</button>
          ))}
        </p>
      )}
      {def.spend.items.length > 0 && (
        <p>
          <select aria-label={`${name} ${def.spend.label}`} value={spend} onChange={e => setSpend(e.target.value)}>
            {def.spend.items.map(i => <option key={i.id} value={i.id}>{priceOf(def, i)}: {i.effect}</option>)}
          </select>{' '}
          <button type="button" disabled={busy || !affords} onClick={() => act({ action: 'spend', characterId, id: spend })}>{def.spend.label}</button>
        </p>
      )}
      {colour && bet && (
        <p>
          <select aria-label={`${name} ${def.bet.label}`} value={colour} onChange={e => setPicked(e.target.value)}>
            {bettable.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>{' '}
          {BET_RESULTS.filter(r => !bet.spendOnly || r === 'won').map(result => (
            <button key={result} type="button" disabled={busy} onClick={() => act({ action: 'bet', characterId, colour, result })}>
              {def.bet.label}: {bet.spendOnly ? def.bet.spendLabel : def.bet.results[result]}
            </button>
          ))}
          <span className="fine">{bet.text}</span>
        </p>
      )}
      <p>
        <button type="button" disabled={busy || short} onClick={() => act({ action: 'allIn', characterId, result: 'won' })}>{def.allIn.label}: {def.allIn.results.won}</button>
        <button type="button" disabled={busy || short} onClick={() => act({ action: 'allIn', characterId, result: 'lost' })}>{def.allIn.label}: {def.allIn.results.lost}</button>
        <span className="fine">{def.allIn.text}</span>
      </p>
      {holdsApart && (
        <p>
          {def.menu.items.map(i => (
            <button key={i.id} type="button" title={i.text} disabled={busy} onClick={() => act({ action: 'menu', characterId, id: i.id })}>
              {def.menu.label}: {i.label}
            </button>
          ))}
        </p>
      )}
    </>
  )
}

/** What is in the bag and the pot, for everyone. */
export function TableTokens({ def, live }: { def: TokensDef; live: LiveView }) {
  const state = live.tokens
  if (!state) return null
  const list = (counts: Record<string, number>) => def.prop.colours.map(c => `${counts[c.id] ?? 0} ${c.label.toLowerCase()}`).join(', ')
  return (
    <p className="fine">
      In the bag: {list(state.bag)}.{lostToPot(live) > 0 && ` Lost to the pot: ${list(state.lost)}.`}
      {state.apart > 0 && def.prop.apart && ` The GM holds ${state.apart} ${def.prop.apart.label.toLowerCase()}.`}
      {def.crewAllIn && state.used?.includes('crewAllIn') && ` ${def.crewAllIn.label}: already used this adventure.`}
    </p>
  )
}

const lostToPot = (live: LiveView) => Object.values(live.tokens?.lost ?? {}).reduce((n, x) => n + x, 0)

/** What the GM does with the pot: gamble a colour on a roll, spend and gain tokens, award one, put everyone all in, and
 * pay the pot out. */
export function PotActions({ def, live, names, busy, act }: {
  def: TokensDef; live: LiveView; names: Map<string, string>; busy: boolean; act: Act
}) {
  const [target, setTarget] = useState('')
  const [picked, setPicked] = useState('')
  const [spend, setSpend] = useState('')
  const [awarded, setAwarded] = useState('')
  const [attacker, setAttacker] = useState('')
  const { gamble, award, crewAllIn: crew, loot, potRules } = def
  const value = def.pot ? live.table[def.pot.id] : undefined
  const held = def.pot?.type === 'tokens' ? tokensOf(value) : undefined
  const colours = def.prop.colours.filter(c => gamble?.colours[c.id])
  const colour = colours.find(c => c.id === picked) ?? colours[0]
  const rule = colour && gamble?.colours[colour.id]
  // A pot of tokens gambles that very token; a number pays its worth.
  const tooSmall = !colour || (held ? !held[colour.id] : typeof value !== 'number' || value < colour.worth)
  const spends = potRules?.spend?.items ?? []
  const item = spends.find(i => i.id === spend) ?? spends[0]
  const here = (id: string) => live.characters.find(c => c.characterId === id)
  const count = (c: LiveCharacter) => tokenCount(def.prop, tokensOf(c.state[def.prop.id]))
  const nameOf = (id: string) => names.get(id) ?? 'A character'
  const hitter = here(attacker)?.characterId ?? live.characters[0]?.characterId
  const crewUsed = live.tokens?.used?.includes('crewAllIn') ?? false
  const short = crew ? live.characters.filter(c => count(c) < crew.min) : []
  const bagEmpty = Object.values(live.tokens?.bag ?? {}).every(n => n === 0)
  const characterId = live.characters.some(c => c.characterId === target) ? target : undefined

  return (
    <>
      {gamble && colour && rule && (
        <p>
          <span>{gamble.label}</span>
          <select aria-label={gamble.label} value={colour.id} onChange={e => setPicked(e.target.value)}>
            {colours.map(c => <option key={c.id} value={c.id}>{c.label}{held ? '' : `: ${c.worth} ${def.pot!.label}`}</option>)}
          </select>
          {!rule.spendOnly && (
            <select aria-label={`${gamble.label}: target`} value={characterId ?? ''} onChange={e => setTarget(e.target.value)}>
              <option value="">Target: no one</option>
              {live.characters.map(c => <option key={c.characterId} value={c.characterId}>Target: {names.get(c.characterId) ?? 'A character'}</option>)}
            </select>
          )}
          {GAMBLE_RESULTS.filter(r => !rule.spendOnly || r === 'hit').map(result => (
            <button
              key={result} type="button" disabled={busy || tooSmall}
              onClick={() => act({ action: 'gamble', colour: colour.id, result, ...(characterId && !rule.spendOnly ? { characterId } : {}) })}
            >
              {rule.spendOnly ? `${colour.label}: ${gamble.spendLabel}` : gamble.results[result]}
            </button>
          ))}
          <span className="fine">{rule.text}</span>
        </p>
      )}
      {held && item && (
        <p>
          <select aria-label={potRules!.spend!.label} value={item.id} onChange={e => setSpend(e.target.value)}>
            {spends.map(i => <option key={i.id} value={i.id}>{def.prop.colours.find(c => c.id === i.colour)!.label}: {i.label}</option>)}
          </select>
          <button type="button" disabled={busy || !potPays(def.prop, held, item.colour)} onClick={() => act({ action: 'potSpend', id: item.id })}>Spend</button>
        </p>
      )}
      {held && potRules?.gain && (
        <p>
          {potRules.gain.map(g => (
            <button key={gainId(g)} type="button" disabled={busy || bagEmpty} onClick={() => act({ action: 'potGain', id: gainId(g) })}>{g.label}</button>
          ))}
        </p>
      )}
      {award && (
        <p>
          {live.characters.length > 0 && (
            <>
              <select aria-label={award.label} value={here(awarded)?.characterId ?? live.characters[0].characterId} onChange={e => setAwarded(e.target.value)}>
                {live.characters.map(c => <option key={c.characterId} value={c.characterId}>{nameOf(c.characterId)}</option>)}
              </select>
              <button type="button" disabled={busy || bagEmpty} onClick={() => act({ action: 'award', characterId: here(awarded)?.characterId ?? live.characters[0].characterId })}>{award.label}</button>
            </>
          )}
          {held && <button type="button" disabled={busy || bagEmpty} onClick={() => act({ action: 'award' })}>{award.potLabel}</button>}
        </p>
      )}
      {crew && hitter && !(crew.action && live.fight) && (
        <p>
          <select aria-label={`${crew.label}: who attacks`} value={hitter} onChange={e => setAttacker(e.target.value)}>
            {live.characters.map(c => <option key={c.characterId} value={c.characterId}>{nameOf(c.characterId)} attacks</option>)}
          </select>
          {(['won', 'lost'] as const).map(result => (
            <button
              key={result} type="button" disabled={busy || crewUsed || short.length > 0}
              onClick={() => act({ action: 'crewAllIn', characterId: hitter, result })}
            >
              {crew.label}: {crew.results[result]}
            </button>
          ))}
          <span className="fine">
            {crewUsed ? 'Already used this adventure.' : short.length ? `Too few ${def.prop.label.toLowerCase()}: ${short.map(c => nameOf(c.characterId)).join(', ')}.` : crew.text}
          </span>
        </p>
      )}
      {loot && (
        <p><button type="button" disabled={busy || (held ? tokenCount(def.prop, held) : lostToPot(live)) === 0} onClick={() => act({ action: 'loot' })}>{loot.label}</button></p>
      )}
      {(live.tokens?.apart ?? 0) > 0 && (
        <p>
          {def.villainMenu.items.map(i => (
            <button key={i.id} type="button" title={i.text} disabled={busy} onClick={() => act({ action: 'villain', id: i.id })}>
              {def.villainMenu.label}: {i.label}
            </button>
          ))}
        </p>
      )}
    </>
  )
}
