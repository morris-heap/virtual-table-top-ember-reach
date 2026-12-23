// Running an adventure scene by scene (VTTER-156): where the GM is in the written story, what comes next, and what is over once
// a scene ends. The written order is the GM's prep, never a track, so nothing here says a move can't be made. What lasts a
// scene is the GameSet's (`sceneEnd` in its adventure.json), so this names no game. Pure: the API ends the scene.
import { emptyValue, type LiveProp, type LiveValue } from '../../../api/src/live-props.ts'
import type { SceneEndRule } from '../../../api/src/gameset.ts'

/** A character's live values once a scene is over: what the GameSet says lasts a scene is gone. */
export function afterScene(rule: SceneEndRule | undefined, props: LiveProp[], values: Record<string, LiveValue>): Record<string, LiveValue> {
  const out = { ...values }
  for (const p of props) {
    const what = rule && Object.hasOwn(rule.clears, p.id) ? rule.clears[p.id] : undefined
    if (what === undefined) continue
    const held = values[p.id]
    out[p.id] = what === true ? emptyValue(p) : Array.isArray(held) ? held.filter(v => !what.includes(v)) : held
  }
  return out
}

/** A scene the GM opened off-script. `after` is the written scene it left, so the story can be picked up from there. */
export interface OffScript { id: string; after: string | null }

export interface SceneRun<S, O> {
  /** The written scene the table is in, or null. */
  written: S | null
  /** The improvised scene the table is in, or null. */
  improvised: O | null
  /** The written scene an improvised one left. */
  back: S | null
  /** The next written scene, from where the story was left. Null at its end. */
  next: S | null
  /** The story as written ends with the scene the table is in. */
  last: boolean
}

export function sceneRun<S extends { id: string }, O extends OffScript>(scenes: S[], improvised: O[], sceneId: string | null | undefined): SceneRun<S, O> {
  const off = improvised.find(s => s.id === sceneId) ?? null
  const at = scenes.findIndex(s => s.id === (off ? off.after : sceneId))
  const from = at < 0 ? null : scenes[at]
  // In no scene, or one since taken out of the adventure, the story starts from its first.
  return { written: off ? null : from, improvised: off, back: off ? from : null, next: scenes[at + 1] ?? null, last: !off && at >= 0 && at === scenes.length - 1 }
}
