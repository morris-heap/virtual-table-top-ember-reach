// An adventure's own rules, shown when they matter (VTTER-231): "a hailstone lands each round", "he is down, so shake him".
// The adventure's file says what each one reads and when it shows; a person carries it out, and nothing here changes the
// table. The conditions and values a prompt names are its GameSet's, so nothing here names any one game. A prompt is the
// GM's alone unless its author wrote it for players: see `promptsView`.
import { read } from '../../app/src/engine/gameset/battle.ts'
import { fightEngine } from '../../app/src/engine/gameset/fight.ts'
import { gameDecl } from '../../app/src/engine/gameset/load.ts'
import { RuleError } from '../../app/src/engine/gameset/run.ts'
import { openSpace } from '../../app/src/engine/gameset/space.ts'
import type { Entity } from '../../app/src/engine/gameset/types.ts'
import type { AdventurePrompt } from './adventure.ts'
import { fightRulesOf } from './fight.ts'
import type { LiveState } from './live.ts'
import { countOf } from './story.ts'

/** A prompt that shows now, and the characters it is about. */
export interface ActivePrompt { prompt: AdventurePrompt; key: string; characterIds: string[] }

const has = (e: Entity, condition: string) => e.conditions.some(c => c.name === condition)

/** The adventure's prompts that show now. One that names something its GameSet or adventure lacks never does. */
export function activePrompts(prompts: AdventurePrompt[] | undefined, gameSet: string, state: LiveState): ActivePrompt[] {
  if (!prompts?.length) return []
  const rules = fightRulesOf(gameSet)
  const fight = rules && state.fight && !state.fight.state.over ? state.fight : undefined
  const engine = fight && fightEngine(rules!, fight)
  const s = fight?.state
  const inPlay = s?.entities.filter(e => e.inPlay) ?? []
  const valueOf = (e: Entity, name: string) => {
    try {
      return read(engine!, s!, openSpace, e.id, name)
    } catch (err) {
      if (err instanceof RuleError) return undefined
      throw err
    }
  }

  return prompts.flatMap(prompt => {
    const { scene, counter, round, everyRound, foe, character, game } = prompt.when
    if (scene !== undefined && state.stage.sceneId !== scene) return []
    if (counter && countOf(state.story ?? {}, counter.id) < counter.from) return []
    const show = (characterIds: string[] = []) => [{ prompt, characterIds, key: everyRound ? `${prompt.id} ${s!.turn.round}` : prompt.id }]
    if (round === undefined && !everyRound && !foe && !character && !game) return show()
    if (!s) return []
    if (round !== undefined && s.turn.round < round) return []
    if (foe && !inPlay.some(e => e.table === rules!.def.foes.table && e.row === foe.id
      && (!foe.turn || s.turn.active === e.id)
      && (foe.has === undefined || has(e, foe.has))
      && (foe.lacks === undefined || !has(e, foe.lacks))
      && Object.entries(foe.is ?? {}).every(([k, v]) => valueOf(e, k) === v))) return []
    if (Object.entries(game ?? {}).some(([k, v]) => (Object.hasOwn(s.game, k) ? s.game[k] : gameDecl(engine!, k)?.default) !== v)) return []
    if (!character) return show()
    const about = inPlay.filter(e => Object.hasOwn(state.characters, e.id) && has(e, character.has)).map(e => e.id)
    return about.length ? show(about) : []
  })
}

export interface PromptView {
  /** Tells this showing from the next, so one put away stays away until it matters again. */
  key: string
  title: string
  text: string
  /** Whom it is about. */
  who?: string[]
  /** For the GM: who else is reading it. */
  seenBy?: 'everyone' | 'character'
}

/** The prompts one member is sent, field by field. A player gets only those written for everyone, or about their own character. */
export function promptsView(
  active: ActivePrompt[], characters: { characterId: string; memberId: string; sheet: { name: string } }[], gm: boolean, userId: string,
): PromptView[] {
  return active.flatMap(({ prompt, key, characterIds }) => {
    const about = characters.filter(c => characterIds.includes(c.characterId))
    const mine = about.some(c => c.memberId === userId)
    if (!gm && !(prompt.to === 'everyone' || (prompt.to === 'character' && mine))) return []
    return [{
      key, title: prompt.title, text: prompt.text,
      ...(about.length ? { who: about.map(c => c.sheet.name) } : {}),
      ...(gm && prompt.to ? { seenBy: prompt.to } : {}),
    }]
  })
}

/** The words each character's token carries now, by the token's id. */
export function promptTags(active: ActivePrompt[]): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const { prompt, characterIds } of active) {
    if (prompt.mark === undefined) continue
    for (const id of characterIds) (out[`c:${id}`] ??= []).push(prompt.mark)
  }
  return out
}
