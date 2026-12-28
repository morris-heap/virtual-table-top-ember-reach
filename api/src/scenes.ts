// Running an adventure scene by scene (VTTER-156). The written scenes are the GM's prep, not a track: the GM moves to any of
// them (a `stage` change), or opens an improvised one, which lives in the Game's story and never in the adventure. Ending
// a scene ends a fight left in it, takes away what the GameSet says lasts a scene and moves the adventure's counters. Pure:
// the handler says who is asking. A scene's title, its text and that it was improvised are the GM's alone (VTTER-221).
import adventureData from '../../data/adventure.json'
import { afterScene } from '../../app/src/engine/sceneRun.ts'
import { runFightChange } from './fight.ts'
import { adventureRulesOf } from './gameset.ts'
import { liveDefinition } from './live-props.ts'
import type { LiveState, Stage } from './live.ts'
import { fail, obj, text } from './sheet.ts'
import { changesText, countOf, moveCounter, type Story, type StoryAdventure, type StoryCharacter, type StoryOutcome } from './story.ts'

const { limits } = adventureData

export interface SceneText { title: string; readAloud: string; gmNotes: string }
/** A scene the GM made up at the table. `after` is the written scene it left, if any. */
export interface ImprovisedScene extends SceneText { id: string; after: string | null }

/** Its `~` keeps it apart from every scene an author can write. */
export const IMPROVISED_ID = /^~[1-9][0-9]{0,15}$/

export type SceneRequest =
  | { do: 'end' }
  /** `end` ends the scene the table is in first. */
  | ({ do: 'open'; end: boolean } & SceneText)
  | ({ do: 'edit'; id: string } & SceneText)
  | { do: 'remove'; id: string }

const improvisedId = (v: unknown) => (typeof v === 'string' && IMPROVISED_ID.test(v) ? v : fail('scene.id must be an improvised scene')) as string

/** Reads whether the scene the table is in ends with the move. */
export const endFlag = (v: unknown, field: string) => (v === undefined || typeof v === 'boolean' ? v === true : fail(`${field} must be true or false`)) as boolean

export function parseScene(raw: unknown): SceneRequest {
  const b = obj(raw, 'scene')
  const words = (): SceneText => ({
    title: text(b.title, 'scene.title', { min: 1, max: limits.titleMax }),
    readAloud: text(b.readAloud, 'scene.readAloud', { max: limits.readAloudMax }),
    gmNotes: text(b.gmNotes, 'scene.gmNotes', { max: limits.gmNotesMax }),
  })
  switch (b.do) {
    case 'end': return { do: b.do }
    case 'open': return { do: b.do, end: endFlag(b.end, 'scene.end'), ...words() }
    case 'edit': return { do: b.do, id: improvisedId(b.id), ...words() }
    case 'remove': return { do: b.do, id: improvisedId(b.id) }
    default: return fail('scene.do is unknown') as never
  }
}

export interface SceneContext {
  gameSet: string
  /** The GM. */
  owner: string
  characters: StoryCharacter[]
  adventure: StoryAdventure | null
  rng: () => number
}

type Ended = Pick<StoryOutcome, 'state' | 'events' | 'gmEvents'>

/** Whether the scene the table is in has ended. */
export const sceneEnded = (state: LiveState) => state.stage.sceneId !== null && state.story?.ended === state.stage.sceneId

/** Ends the scene the table is in, once. Its characters keep everything the GameSet doesn't say lasts a scene. */
export function endScene(state: LiveState, ctx: SceneContext): Ended {
  const { sceneId } = state.stage
  if (sceneId === null || sceneEnded(state)) return { state, events: [], gmEvents: [] }
  const { gameSet } = ctx
  let next = state
  const events: StoryOutcome['events'] = []
  if (state.fight) {
    const out = runFightChange({ do: 'end' }, { gameSet, settings: {}, gm: true, owner: ctx.owner, seats: [], state, cast: null, rng: ctx.rng })
    next = out.state
    events.push(...out.events)
  }
  events.push('The scene ended')
  const rule = adventureRulesOf(gameSet)?.sceneEnd
  const props = liveDefinition(gameSet).character
  const characters = { ...next.characters }
  for (const c of ctx.characters) {
    const was = characters[c.characterId]
    if (!was) continue
    const values = afterScene(rule, props, was.values)
    const said = changesText(props, was.values, values)
    if (!said) continue
    characters[c.characterId] = { ...was, values }
    events.push(`${c.sheet.name}: ${said}`)
  }
  // Going back to a scene and ending it again is not another scene, so the counters move once for each.
  const counted = next.story?.counted ?? []
  let story: Story = { ...next.story, ended: sceneId, counted: counted.includes(sceneId) ? counted : [...counted, sceneId] }
  const gmEvents: string[] = []
  for (const counter of counted.includes(sceneId) ? [] : ctx.adventure?.counters ?? []) {
    if (!counter.sceneEnd) continue
    const moved = moveCounter(story, counter, countOf(story, counter.id) + counter.sceneEnd)
    story = moved.story
    gmEvents.push(...moved.said)
  }
  // Whatever still stood until now goes with the scene (VTTER-372).
  return { state: { ...next, characters, story, ...(next.walls ? { walls: {} } : {}) }, events, gmEvents }
}

/** Puts another stage up. In another scene, whoever was shown is only someone met earlier (VTTER-350), and the rest that was on offer is gone. */
export function setStage(state: LiveState, stage: Omit<Stage, 'rev'>, rev: number): LiveState {
  const { npcs, met } = state.stage
  const next: LiveState = { ...state, stage: { ...stage, rev, ...(met ? { met } : {}) } }
  if (stage.sceneId === state.stage.sceneId) {
    if (npcs) next.stage.npcs = npcs
    return next
  }
  if (npcs?.length) next.stage.met = [...new Set([...met ?? [], ...npcs])]
  if (state.story) {
    const { rest: _rest, ended: _ended, ...story } = state.story
    next.story = story
  }
  return next
}

/** Applies a scene change. Throws a ValidationError when it can't be done. */
export function runScene(req: SceneRequest, state: LiveState, n: number, ctx: SceneContext): StoryOutcome {
  if (req.do === 'end') {
    if (state.stage.sceneId === null) fail('The table is in no scene')
    if (sceneEnded(state)) fail('This scene has already ended')
    return { ...endScene(state, ctx), what: 'The scene ended' }
  }
  const scenes = state.story?.scenes ?? []
  if (req.do === 'open') {
    if (scenes.length >= limits.maxImprovisedScenes) fail(`A Game keeps at most ${limits.maxImprovisedScenes} improvised scenes. Delete one first.`)
    const left = req.end ? endScene(state, ctx) : { state, events: [], gmEvents: [] }
    const from = state.stage.sceneId
    // One improvised scene after another still knows where the story was left.
    const after = scenes.find(s => s.id === from)?.after ?? (from !== null && IMPROVISED_ID.test(from) ? null : from)
    const made: ImprovisedScene = { id: `~${n}`, title: req.title, readAloud: req.readAloud, gmNotes: req.gmNotes, after }
    const moved = setStage(left.state, { sceneId: made.id, mapId: null }, n)
    return {
      state: { ...moved, story: { ...moved.story, scenes: [...scenes, made] } },
      events: [...left.events, 'The stage changed'], gmEvents: left.gmEvents, what: 'The stage changed',
    }
  }
  const found = scenes.find(s => s.id === req.id) ?? (fail('That improvised scene is gone') as never)
  if (req.do === 'remove' && state.stage.sceneId === req.id) fail('Move to another scene before you delete this one')
  const kept = req.do === 'remove' ? scenes.filter(s => s !== found)
    : scenes.map(s => (s === found ? { ...s, title: req.title, readAloud: req.readAloud, gmNotes: req.gmNotes } : s))
  // Only the GM can tell, so nobody else hears of it.
  return { state: { ...state, story: { ...state.story, scenes: kept } }, events: [], gmEvents: [] }
}

/** The GM's part of the view: the improvised scenes, and whether the one the table is in has ended. */
export const scenesView = (state: LiveState) => ({
  improvised: (state.story?.scenes ?? []).map(s => ({ id: s.id, title: s.title, readAloud: s.readAloud, gmNotes: s.gmNotes, after: s.after })),
  sceneEnded: sceneEnded(state),
})
