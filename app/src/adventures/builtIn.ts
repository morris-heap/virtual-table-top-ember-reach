// Adventures that ship with the app, from /data/adventures. Anyone can play them, solo or with a GM (VTTER-72).
// Add a file there and list it here.
import { builtInId } from '../../../api/src/migrate.ts'
import pocketwarden from '../../../data/adventures/pocketwarden.json'
import type { Enemy, Npc, Scene } from '../api/types.ts'

export interface BuiltInAdventure {
  id: string
  title: string
  summary: string
  levelMin: number
  levelMax: number
  hours: string
  soloPlayable: boolean
  scenes: Scene[]
  hooks: string[]
  enemies: Enemy[]
  npcs: Npc[]
}

export const BUILT_IN: BuiltInAdventure[] = [pocketwarden]

/** A built-in adventure by id. An old id (a Game or a link from before a rename) finds the adventure it became. */
export function findBuiltIn(slug: string): BuiltInAdventure | undefined {
  return BUILT_IN.find(a => a.id === builtInId(slug))
}
