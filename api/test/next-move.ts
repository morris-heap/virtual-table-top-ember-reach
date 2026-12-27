// Plays a fight on, for tests that need one to get somewhere: what a member could do now, from their own view of it.
/** One request someone at the table would make now, by what their view offers them. */
export function nextMove(view: Record<string, any>): unknown | undefined {
  const w = view.waiting
  if (w?.kind === 'question') return { do: 'answer', value: w.options ? w.options[0] : w.min }
  if (w?.kind === 'roll') return { do: 'roll' }
  if (w) return undefined
  const can = view.can
  if (can.draw.length) return { do: 'draw', hand: can.draw[0] }
  if (can.play.length) return { do: 'play', hand: can.play[0].hand, card: can.play[0].card }
  if (can.begin.length) return { do: 'begin', entity: can.begin[0] }
  if (view.turn) {
    const attack = can.actions.find((a: any) => a.entity === view.active && !a.anyTime && a.targets?.length && /attack/.test(a.action) && !/spark|all-in|land/.test(a.action))
    return attack ? { do: 'act', entity: attack.entity, action: attack.action, target: attack.targets[0] } : { do: 'endTurn' }
  }
  if (can.finish) return { do: 'finish' }
  if (can.endRound) return { do: 'endRound' }
  return undefined
}
