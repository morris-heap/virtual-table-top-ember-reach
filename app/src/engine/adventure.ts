// Pure helpers for writing an adventure: the empty draft, editing the scene list, and the checks the form
// shows before saving. The API repeats every check (api/src/adventure.ts). Numbers come from /data.
import adventureData from '../../../data/adventure.json'
import character from '../../../data/character.json'
import core from '../../../data/core.json'
import { migrateScene } from '../../../api/src/migrate.ts'
import type { Adventure, AdventureDraft, Enemy, FoeAttributes, Npc, Scene, SceneCheck, SceneReward, StageItem, Visibility } from '../api/types.ts'

export const SCENE_TYPES: string[] = adventureData.sceneTypes
export const ENEMY_TIERS: string[] = adventureData.enemyTiers
export const NPC_ATTITUDES: string[] = adventureData.npcAttitudes
export const CHECK_KINDS = adventureData.checkKinds as SceneCheck['kind'][]
export const REWARD_KINDS = adventureData.rewardKinds as SceneReward['kind'][]
/** The stage items the editor offers. Image and slides arrive with scene images (VTTER-223). */
export const EDITOR_STAGE_KINDS = adventureData.editorStageKinds as StageItem['kind'][]
/** The DCs a check may use, by name (data/core.json `difficulties`). */
export const DIFFICULTIES = core.difficulties
/** The skills a check may name: '' is an Attribute-only Test. */
export const CHECK_SKILLS: string[] = [...character.skills, ...character.weaponSkills]
export const LIMITS = adventureData.limits
export const LEVELS = character.levels
/** The visibilities the API accepts right now (data/adventure.json `liveVisibilities`): private and friends. */
export const LIVE_VISIBILITIES = adventureData.liveVisibilities as Visibility[]

export function visibilityLabel(v: Visibility): string {
  return v === 'friends' ? 'Friends' : v === 'public' ? 'Public' : 'Private'
}

/** One line under the picker saying who can read the adventure. */
export function visibilityHelp(v: Visibility): string {
  return v === 'friends' ? 'You and your friends can read this adventure. Friends see it read-only.' : 'Only you can see this adventure.'
}

/** The six Attributes, in order, as stored keys (`might` …) and as shown (`Might` …). */
export const ATTRIBUTE_NAMES: string[] = core.attributes
export const ATTRIBUTE_KEYS = core.attributes.map(a => a.toLowerCase()) as (keyof FoeAttributes)[]
/** Foe and NPC Attribute caps (rules/gm-guide.md §2.1, data/adventure.json `foeAttributes`). */
export const FOE_ATTRIBUTES = adventureData.foeAttributes
/** The highest value the API accepts for any foe or NPC: the largest cap. */
export const ATTRIBUTE_MAX = Math.max(FOE_ATTRIBUTES.npcMax, ...Object.values(FOE_ATTRIBUTES.max))

export function zeroAttributes(): FoeAttributes {
  return Object.fromEntries(ATTRIBUTE_KEYS.map(k => [k, 0])) as FoeAttributes
}

/** Every Attribute present: a foe or NPC saved before VTTER-180 reads as 0 in each. */
export function withAttributes<T extends { attributes?: Partial<FoeAttributes> }>(x: T): T & { attributes: FoeAttributes } {
  const have = x.attributes ?? {}
  return { ...x, attributes: Object.fromEntries(ATTRIBUTE_KEYS.map(k => [k, typeof have[k] === 'number' ? have[k] : 0])) as FoeAttributes }
}

/** The highest Attribute a foe of this tier, or an NPC, should have (GM guide §2.1). */
export function attributeCap(tierOrNpc: string): number {
  const caps = FOE_ATTRIBUTES.max as Record<string, number>
  return tierOrNpc === 'npc' ? FOE_ATTRIBUTES.npcMax : caps[tierOrNpc] ?? caps.standard
}

/** An Attribute as the rules write it: +2, 0, −1 (a real minus sign). */
export function signedAttribute(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0'
}
const signed = signedAttribute

/** "Might 0 · Grace +2 · Wits +1 …", as GM guide §3 writes it. Missing Attributes (saved before VTTER-180) read 0. */
export function attributeLine(a: Partial<FoeAttributes> | undefined): string {
  return ATTRIBUTE_KEYS.map((k, i) => `${ATTRIBUTE_NAMES[i]} ${signed(a?.[k] ?? 0)}`).join(' · ')
}

/**
 * Advice, never a block (decision 2026-12-18): an Attribute above its tier's cap, for each enemy and NPC. The API
 * accepts anything from `min` to ATTRIBUTE_MAX; problems() reports values outside that.
 */
export function attributeWarnings(d: Pick<AdventureDraft, 'enemies' | 'npcs'>): string[] {
  const out: string[] = []
  const check = (who: string, attrs: FoeAttributes | undefined, cap: number, what: string) => {
    ATTRIBUTE_KEYS.forEach((k, i) => {
      const v = attrs?.[k]
      if (typeof v === 'number' && v > cap && v <= ATTRIBUTE_MAX) out.push(`${who}'s ${ATTRIBUTE_NAMES[i]} ${signed(v)} is above the ${signed(cap)} cap for ${what}.`)
    })
  }
  d.enemies.forEach((e, i) => check(e.name.trim() || `Enemy ${i + 1}`, e.attributes, attributeCap(e.tier), `${/^[aeiou]/i.test(e.tier) ? 'an' : 'a'} ${sceneLabel(e.tier)} foe`))
  d.npcs.forEach((n, i) => check(n.name.trim() || `NPC ${i + 1}`, n.attributes, attributeCap('npc'), 'an NPC'))
  return out
}

export function emptyAdventure(): AdventureDraft {
  return { title: '', summary: '', levelMin: LEVELS.min, levelMax: LEVELS.max, visibility: 'private', scenes: [], hooks: [], enemies: [], npcs: [] }
}

/** The editable part of a saved adventure, without the server's own fields. */
export function draftOf(a: Adventure): AdventureDraft {
  const { title, summary, levelMin, levelMax, visibility, hooks } = a
  return { title, summary, levelMin, levelMax, visibility, scenes: a.scenes.map(normaliseScene), hooks, enemies: a.enemies.map(withAttributes), npcs: a.npcs.map(withAttributes) }
}

/** A scene id that isn't in `existing`. Ids are lowercase letters, digits and dashes (the API checks). */
export function newSceneId(existing: string[], rand: () => number = Math.random): string {
  for (;;) {
    const id = `scene-${Math.floor(rand() * 36 ** 5).toString(36).padStart(5, '0')}`
    if (!existing.includes(id)) return id
  }
}

export function emptyScene(id: string): Scene {
  return { id, title: '', type: SCENE_TYPES[0], readAloud: '', gmNotes: '', checks: [], rewards: [], enemies: [], npcs: [], stage: { kind: 'none' } }
}

/**
 * A scene as the editor needs it (VTTER-222). One saved with a single `text` field has it as GM notes, never as
 * read-aloud text, so nothing private is shown to players by accident. The same rule the API applies (migrateScene).
 */
export function normaliseScene(s: Scene): Scene {
  return migrateScene(s)
}

export function addScene(d: AdventureDraft, rand?: () => number): AdventureDraft {
  return { ...d, scenes: [...d.scenes, emptyScene(newSceneId(d.scenes.map(s => s.id), rand))] }
}

const sceneOf = (d: AdventureDraft, id: string) => d.scenes.find(s => s.id === id)

/** A new check, Standard Wits + Notice by default: the commonest call at a table. */
export function addCheck(d: AdventureDraft, sceneId: string, rand?: () => number): AdventureDraft {
  const cur = sceneOf(d, sceneId)?.checks ?? []
  const standard = DIFFICULTIES.find(x => x.name === 'Standard') ?? DIFFICULTIES[0]
  const check: SceneCheck = { id: newEntryId('check', cur.map(c => c.id), rand), label: '', attribute: core.attributes[2] ?? core.attributes[0], skill: 'Notice', dc: standard.dc, kind: 'single' }
  return updateScene(d, sceneId, { checks: [...cur, check] })
}

export function updateCheck(d: AdventureDraft, sceneId: string, checkId: string, patch: Partial<Omit<SceneCheck, 'id'>>): AdventureDraft {
  return updateScene(d, sceneId, { checks: (sceneOf(d, sceneId)?.checks ?? []).map(c => (c.id === checkId ? { ...c, ...patch } : c)) })
}

export function removeCheck(d: AdventureDraft, sceneId: string, checkId: string): AdventureDraft {
  return updateScene(d, sceneId, { checks: (sceneOf(d, sceneId)?.checks ?? []).filter(c => c.id !== checkId) })
}

export function addReward(d: AdventureDraft, sceneId: string, rand?: () => number): AdventureDraft {
  const cur = sceneOf(d, sceneId)?.rewards ?? []
  return updateScene(d, sceneId, { rewards: [...cur, { id: newEntryId('reward', cur.map(r => r.id), rand), kind: REWARD_KINDS[0], text: '' }] })
}

export function updateReward(d: AdventureDraft, sceneId: string, rewardId: string, patch: Partial<Omit<SceneReward, 'id'>>): AdventureDraft {
  return updateScene(d, sceneId, { rewards: (sceneOf(d, sceneId)?.rewards ?? []).map(r => (r.id === rewardId ? { ...r, ...patch } : r)) })
}

export function removeReward(d: AdventureDraft, sceneId: string, rewardId: string): AdventureDraft {
  return updateScene(d, sceneId, { rewards: (sceneOf(d, sceneId)?.rewards ?? []).filter(r => r.id !== rewardId) })
}

/** The scene's stage: one of my maps by id, or nothing (null). */
export function setStageMap(d: AdventureDraft, sceneId: string, mapId: string | null): AdventureDraft {
  return updateScene(d, sceneId, { stage: mapId ? { kind: 'map', map: { source: 'own', id: mapId } } : { kind: 'none' } })
}

/** The map a scene's stage shows, or null. */
export function stageMapOf(s: Pick<Scene, 'stage'>): string | null {
  return s.stage?.kind === 'map' ? s.stage.map.id : null
}

export function difficultyName(dc: number): string {
  return DIFFICULTIES.find(x => x.dc === dc)?.name ?? ''
}

/** "Wits + Notice · DC 12 Standard · group", as the GM reads a check. */
export function checkLine(c: SceneCheck): string {
  const roll = c.skill ? `${c.attribute} + ${c.skill}` : c.attribute
  const kind = c.kind === 'single' ? '' : ` · ${c.kind}`
  return `${roll} · DC ${c.dc} ${difficultyName(c.dc)}${kind}`
}

/** What the stage shows for a scene, in words. */
export function stageLabel(s: Scene, mapName: (id: string) => string | undefined): string {
  switch (s.stage?.kind) {
    case 'map': return `Map: ${mapName(s.stage.map.id) ?? 'a map no longer available'}`
    case 'image': return 'An image'
    case 'slides': return `Slides (${s.stage.imageIds.length})`
    default: return 'Nothing'
  }
}

export function updateScene(d: AdventureDraft, id: string, patch: Partial<Omit<Scene, 'id'>>): AdventureDraft {
  return { ...d, scenes: d.scenes.map(s => (s.id === id ? { ...s, ...patch } : s)) }
}

export function removeScene(d: AdventureDraft, id: string): AdventureDraft {
  return { ...d, scenes: d.scenes.filter(s => s.id !== id) }
}

/** Move a scene one place earlier (-1) or later (+1). Does nothing at either end. */
export function moveScene(d: AdventureDraft, id: string, delta: -1 | 1): AdventureDraft {
  const from = d.scenes.findIndex(s => s.id === id)
  const to = from + delta
  if (from < 0 || to < 0 || to >= d.scenes.length) return d
  const scenes = [...d.scenes]
  ;[scenes[from], scenes[to]] = [scenes[to], scenes[from]]
  return { ...d, scenes }
}

/** An id for an enemy or NPC that isn't in `existing`. */
export function newEntryId(prefix: string, existing: string[], rand: () => number = Math.random): string {
  for (;;) {
    const id = `${prefix}-${Math.floor(rand() * 36 ** 5).toString(36).padStart(5, '0')}`
    if (!existing.includes(id)) return id
  }
}

/** A new enemy with level-1 numbers from gm-guide §2.2 as a starting point. */
export function emptyEnemy(existing: string[], rand?: () => number): Enemy {
  return { id: newEntryId('enemy', existing, rand), name: '', tier: 'standard', attributes: zeroAttributes(), defense: 12, grit: 9, attackDc: 12, damage: '5', willDc: null, resolve: null, moves: '2', traits: [], dread: [] }
}

export function emptyNpc(existing: string[], rand?: () => number): Npc {
  return { id: newEntryId('npc', existing, rand), name: '', role: '', attitude: 'neutral', attributes: zeroAttributes(), description: '', secret: '' }
}

export function updateEnemy(d: AdventureDraft, id: string, patch: Partial<Omit<Enemy, 'id'>>): AdventureDraft {
  return { ...d, enemies: d.enemies.map(e => (e.id === id ? { ...e, ...patch } : e)) }
}

export function updateNpc(d: AdventureDraft, id: string, patch: Partial<Omit<Npc, 'id'>>): AdventureDraft {
  return { ...d, npcs: d.npcs.map(n => (n.id === id ? { ...n, ...patch } : n)) }
}

/** Remove an enemy and every scene's mention of it. */
export function removeEnemy(d: AdventureDraft, id: string): AdventureDraft {
  return { ...d, enemies: d.enemies.filter(e => e.id !== id), scenes: d.scenes.map(s => ({ ...s, enemies: s.enemies.filter(x => x.id !== id) })) }
}

/** Remove an NPC and every scene's mention of them. */
export function removeNpc(d: AdventureDraft, id: string): AdventureDraft {
  return { ...d, npcs: d.npcs.filter(n => n.id !== id), scenes: d.scenes.map(s => ({ ...s, npcs: s.npcs.filter(x => x !== id) })) }
}

/** Put an enemy or NPC in a scene, or take it out. Adding twice does nothing; an enemy starts at one. */
export function toggleSceneEnemy(d: AdventureDraft, sceneId: string, enemyId: string): AdventureDraft {
  const cur = d.scenes.find(s => s.id === sceneId)?.enemies ?? []
  return updateScene(d, sceneId, { enemies: cur.some(x => x.id === enemyId) ? cur.filter(x => x.id !== enemyId) : [...cur, { id: enemyId, count: 1 }] })
}

export function setSceneEnemyCount(d: AdventureDraft, sceneId: string, enemyId: string, count: number): AdventureDraft {
  const n = Math.min(LIMITS.maxCount, Math.max(1, Math.round(count) || 1))
  return updateScene(d, sceneId, {
    enemies: (d.scenes.find(s => s.id === sceneId)?.enemies ?? []).map(x => (x.id === enemyId ? { ...x, count: n } : x)),
  })
}

export function toggleSceneNpc(d: AdventureDraft, sceneId: string, npcId: string): AdventureDraft {
  const cur = d.scenes.find(s => s.id === sceneId)?.npcs ?? []
  return updateScene(d, sceneId, { npcs: cur.includes(npcId) ? cur.filter(x => x !== npcId) : [...cur, npcId] })
}

/** What stops this draft from saving, in plain words. Empty means it can be saved. */
export function problems(d: AdventureDraft): string[] {
  const out: string[] = []
  if (!d.title.trim()) out.push('Give the adventure a title.')
  if (d.title.trim().length > LIMITS.titleMax) out.push(`The title can be at most ${LIMITS.titleMax} characters.`)
  if (d.summary.length > LIMITS.summaryMax) out.push(`The summary can be at most ${LIMITS.summaryMax} characters.`)
  if (d.levelMin > d.levelMax) out.push('The lowest level cannot be higher than the highest level.')
  if (d.scenes.length > LIMITS.maxScenes) out.push(`An adventure can have at most ${LIMITS.maxScenes} scenes.`)
  d.scenes.forEach((s, i) => {
    if (!s.title.trim()) out.push(`Scene ${i + 1} needs a title.`)
    if (s.readAloud.length > LIMITS.readAloudMax) out.push(`Scene ${i + 1}'s read-aloud text can be at most ${LIMITS.readAloudMax} characters.`)
    if (s.gmNotes.length > LIMITS.gmNotesMax) out.push(`Scene ${i + 1}'s GM notes can be at most ${LIMITS.gmNotesMax} characters.`)
    if (s.checks.length > LIMITS.maxSceneChecks) out.push(`Scene ${i + 1} can have at most ${LIMITS.maxSceneChecks} checks.`)
    if (s.checks.some(c => !c.label.trim())) out.push(`Scene ${i + 1} has a check with no label.`)
    if (s.checks.some(c => c.label.trim().length > LIMITS.checkLabelMax)) out.push(`Scene ${i + 1}'s check labels can be at most ${LIMITS.checkLabelMax} characters.`)
    if (s.checks.some(c => !DIFFICULTIES.some(x => x.dc === c.dc))) out.push(`Scene ${i + 1} has a check whose DC isn't one of the difficulties.`)
    if (s.rewards.length > LIMITS.maxSceneRewards) out.push(`Scene ${i + 1} can have at most ${LIMITS.maxSceneRewards} rewards.`)
    if (s.rewards.some(r => !r.text.trim())) out.push(`Scene ${i + 1} has an empty reward.`)
    if (s.rewards.some(r => r.text.trim().length > LIMITS.lineMax)) out.push(`Scene ${i + 1}'s rewards can be at most ${LIMITS.lineMax} characters each.`)
    if (s.enemies.length > LIMITS.maxSceneEnemies) out.push(`Scene ${i + 1} can have at most ${LIMITS.maxSceneEnemies} enemies.`)
    if (s.npcs.length > LIMITS.maxSceneNpcs) out.push(`Scene ${i + 1} can have at most ${LIMITS.maxSceneNpcs} NPCs.`)
    if (s.enemies.some(x => !d.enemies.some(e => e.id === x.id))) out.push(`Scene ${i + 1} uses an enemy that is not in the adventure.`)
    if (s.npcs.some(x => !d.npcs.some(n => n.id === x))) out.push(`Scene ${i + 1} uses an NPC that is not in the adventure.`)
  })
  if (d.hooks.length > LIMITS.maxHooks) out.push(`An adventure can have at most ${LIMITS.maxHooks} hooks.`)
  if (d.hooks.some(h => !h.trim())) out.push('Remove the empty hook.')
  if (d.enemies.length > LIMITS.maxEnemies) out.push(`An adventure can have at most ${LIMITS.maxEnemies} enemies.`)
  d.enemies.forEach((e, i) => {
    if (!e.name.trim()) out.push(`Enemy ${i + 1} needs a name.`)
    for (const [label, n] of [['Defense', e.defense], ['Attack DC', e.attackDc], ['Will DC', e.willDc ?? 1], ['Resolve', e.resolve ?? 1]] as const) {
      if (!Number.isInteger(n) || n < 1 || n > LIMITS.statMax) out.push(`Enemy ${i + 1}'s ${label} must be a whole number from 1 to ${LIMITS.statMax}.`)
    }
    if (!Number.isInteger(e.grit) || e.grit < 1 || e.grit > LIMITS.statMax * 5) out.push(`Enemy ${i + 1}'s Grit must be a whole number from 1 to ${LIMITS.statMax * 5}.`)
    if (badAttributes(e.attributes)) out.push(`Enemy ${i + 1}'s Attributes must be whole numbers from ${signed(FOE_ATTRIBUTES.min)} to ${signed(ATTRIBUTE_MAX)}.`)
    if (e.traits.length > LIMITS.maxTraits || e.dread.length > LIMITS.maxTraits) out.push(`Enemy ${i + 1} can have at most ${LIMITS.maxTraits} traits and ${LIMITS.maxTraits} Dread abilities.`)
  })
  if (d.npcs.length > LIMITS.maxNpcs) out.push(`An adventure can have at most ${LIMITS.maxNpcs} NPCs.`)
  d.npcs.forEach((n, i) => {
    if (!n.name.trim()) out.push(`NPC ${i + 1} needs a name.`)
    if (badAttributes(n.attributes)) out.push(`NPC ${i + 1}'s Attributes must be whole numbers from ${signed(FOE_ATTRIBUTES.min)} to ${signed(ATTRIBUTE_MAX)}.`)
  })
  return out
}

function badAttributes(a: FoeAttributes | undefined): boolean {
  return ATTRIBUTE_KEYS.some(k => {
    const v = a?.[k] ?? 0
    return !Number.isInteger(v) || v < FOE_ATTRIBUTES.min || v > ATTRIBUTE_MAX
  })
}

export function levelRange(a: { levelMin: number; levelMax: number }): string {
  return a.levelMin === a.levelMax ? `Level ${a.levelMin}` : `Levels ${a.levelMin}–${a.levelMax}`
}

export function sceneLabel(type: string): string {
  return type.charAt(0).toUpperCase() + type.slice(1)
}
