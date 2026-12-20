// VTTER-155: whole Pocketwarden fights run from the published GameSet, *Inside Out* included. A simple policy plays
// both Sides through the card turn order, so every step a fight takes is run, many times over.

import { describe, expect, it } from 'vitest'
import { act, offers, type Offer } from '../engine/gameset/battle.ts'
import { beginBonus, beginMember, drawHand, endMember, endRound, extraTurn, finishCard, playable, playCard } from '../engine/gameset/cards.ts'
import type { Answer, BattleState, Outcome, Rng } from '../engine/gameset/types.ts'
import { emberreach as engine, newFight, PREGENS, space, type Setup } from './emberreach.ts'
import { seeded } from './sim.ts'

/** Answers every question with its first option, or its smallest number. */
function settle(run: (answers: Answer[], rng: Rng) => Outcome, rng: Rng): BattleState {
  const answers: Answer[] = []
  const draws: number[] = []
  for (;;) {
    let at = 0
    const out = run(answers, () => {
      if (at === draws.length) draws.push(rng())
      return draws[at++]!
    })
    if (!out.pending) return out.state
    const q = out.pending
    answers.push(q.kind === 'number' ? q.min : q.kind === 'option' ? q.options[0]! : { to: 0, facing: 0 })
  }
}

/** What each side tries first. Anything not offered is passed over. */
const WANTS = ['show-big-attack', 'land-big-attack', 'redeem', 'heart-strike', 'upend', 'shake', 'climb-out', 'stabilize',
  'mend-wounds', 'ember-bolt', 'radiant-lash', 'attack', 'foe-attack', 'foe-will']

const present = (state: BattleState, id: string) => state.entities.some((e) => e.id === id && e.inPlay)

function turn(state: BattleState, id: string, rng: Rng): BattleState {
  for (let taken = 0; taken < 6 && state.turn.active === id && !state.over; taken++) {
    const list = offers(engine, state, space, id)
    let offer: Offer | undefined
    for (const want of WANTS) if ((offer ??= list.find((o) => o.action === want))) break
    if (!offer) break
    const chosen = offer
    // Allies who are Down come first for help, and foes for everything else.
    const targets = chosen.targets ? [chosen.targets[Math.floor(rng() * chosen.targets.length)]!] : undefined
    state = settle((answers, r) => act(engine, state, space, { entity: id, action: chosen.action, target: targets?.[0], targets }, r, answers), rng)
  }
  return state
}

function fight(setup: Setup, seed: number, oswinNear = false) {
  const rng = seeded(seed)
  let state = newFight(setup, rng)
  state.game.oswinNear = oswinNear
  let rounds = 0
  for (; rounds < 40 && !state.over; rounds++) {
    for (const hand of Object.values(state.cards!.hands)) {
      if (!hand.drawn && hand.members.some((id) => present(state, id))) state = drawHand(engine, state, space, hand.key, rng)
    }
    for (let cards = 0; cards < 60 && !state.over; cards++) {
      const [next] = playable(engine, state, space).filter((p) => !p.sleeved)
      if (!next) break
      const hand = state.cards!.hands[next.hand]!
      const holders = hand.members.filter((id) => present(state, id))
      const allies = state.entities
        .filter((e) => e.inPlay && holders.includes(String(e.values.leader ?? '')) && !hand.acted.includes(e.id)).map((e) => e.id)
      state = playCard(engine, state, space, { hand: next.hand, card: next.card, members: allies.length ? [...holders, ...allies] : undefined })
      for (const id of [...state.cards!.plays.at(-1)!.waiting]) {
        if (state.over || !present(state, id)) continue
        state = settle((answers, r) => beginMember(engine, state, space, id, r, answers), rng)
        state = turn(state, id, rng)
        if (!state.over && state.turn.active) state = endMember(engine, state, space, rng)
      }
      const bonus = state.cards!.plays.at(-1)
      if (!state.over && bonus?.bonus) {
        const id = state.cards!.hands[bonus.hand]!.members.find((m) => present(state, m))!
        state = beginBonus(engine, state, space, id)
        state = turn(state, id, rng)
        if (!state.over) state = endMember(engine, state, space, rng)
      }
      if (!state.over) state = finishCard(engine, state, space)
    }
    const boss = Object.values(state.cards!.hands).find((h) => h.members.includes('pocketwarden'))
    if (!state.over && boss && !boss.extraUsed && present(state, 'pocketwarden') && Number(state.game.dread) >= 3) {
      state = extraTurn(engine, state, space, boss.key)
      state = settle((answers, r) => beginMember(engine, state, space, 'pocketwarden', r, answers), rng)
      state = turn(state, 'pocketwarden', rng)
      if (!state.over && state.turn.active) state = endMember(engine, state, space, rng)
      if (!state.over) state = finishCard(engine, state, space)
    }
    if (!state.over) state = endRound(engine, state, space, rng)
  }
  return { state, rounds }
}

const party = PREGENS.slice(0, 4).map((p) => p.id)
const phase = (state: BattleState) => Number(state.entities.find((e) => e.id === 'pocketwarden')!.values.phase ?? 1)

describe('a whole Pocketwarden fight', () => {
  it.each(['storyteller', 'dice'] as const)('runs to an end in the %s style, through Inside Out', (gmStyle) => {
    let insideOut = 0
    let bigAttacks = 0
    for (let seed = 1; seed <= 10; seed++) {
      const { state } = fight({ characters: party, gmStyle, grubbin: true, mistmimic: true }, seed)
      expect([seed, state.over !== null]).toEqual([seed, true])
      if (phase(state) === 2) insideOut++
      if (state.log.some((l) => l.kind === 'action' && l.action === 'land-big-attack')) bigAttacks++
    }
    expect(insideOut).toBeGreaterThan(0)
    expect(bigAttacks).toBeGreaterThan(0)
  }, 60_000)

  it('can end by bringing him back, once the heart is out and Oswin is in Reach', () => {
    const redeemed = Array.from({ length: 20 }, (_, i) => fight({ characters: party, gmStyle: 'storyteller', grubbin: false, mistmimic: false }, i + 1, true))
      .filter(({ state }) => state.log.some((l) => l.kind === 'action' && l.action === 'redeem') && state.over?.winner === 'characters')
    expect(redeemed.length).toBeGreaterThan(0)
  })

  it('runs for every pre-made character, alone or all nine', () => {
    for (const [seed, characters] of [...PREGENS.map((p) => [p.id]), PREGENS.map((p) => p.id)].entries()) {
      const { state } = fight({ characters, gmStyle: 'storyteller', grubbin: false, mistmimic: false }, seed + 1)
      expect([characters, state.over !== null]).toEqual([characters, true])
    }
  })
})
