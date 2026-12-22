// An adventure's cast: its NPCs and foes, named by list and id (VTTER-224). Pure, and shared with the app.

/** The adventure's two lists whose entries can have a portrait. */
export const CAST_LISTS = ['npcs', 'enemies'] as const
export type CastList = typeof CAST_LISTS[number]
/** One NPC or foe of an adventure, by its list and id. */
export interface CastRef { list: CastList; id: string }

export const isCastList = (v: string): v is CastList => (CAST_LISTS as readonly string[]).includes(v)

export const refKey = (ref: CastRef) => `${ref.list}/${ref.id}`

/** Every NPC and foe of an adventure. */
export const castOf = (a: { npcs?: { id: string }[]; enemies?: { id: string }[] }): CastRef[] =>
  CAST_LISTS.flatMap(list => (a[list] ?? []).map(x => ({ list, id: x.id })))

/** The entries an adventure had that it no longer has, whose portraits go with them. */
export function droppedCast(before: Parameters<typeof castOf>[0], after: Parameters<typeof castOf>[0]): CastRef[] {
  const kept = new Set(castOf(after).map(refKey))
  return castOf(before).filter(r => !kept.has(refKey(r)))
}
