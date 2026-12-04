// The Fissionbreak slice (VTTER-133): its published GameSet, loaded for the table engine. Only this folder names
// Fissionbreak; the engine in engine/gameset/ reads the file and knows no game.

import version from '../../../data/gamesets/fissionbreak/versions/0.1.0.json'
import { loadGameSet } from '../engine/gameset/load.ts'
import type { MapProperty } from '../engine/gameset/space.ts'

export const fissionbreak = loadGameSet(version)

/** The GameSet's map rules: what each map Property does. */
export const mapProperties = (fissionbreak.def.map?.properties ?? []) as MapProperty[]
