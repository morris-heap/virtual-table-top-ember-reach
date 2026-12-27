// A door on the stage map as the API sends it (VTTER-209), and how it stands in words.
import type { LiveView } from '../api/types.ts'

export type StageDoor = NonNullable<LiveView['doors']>[number]
export type DoorDo = StageDoor['can'][number]

/** How it stands, in a word or two. */
export const doorState = (d: StageDoor): string => [
  d.open === undefined ? '' : d.open ? 'Open' : d.barred ? 'Locked' : 'Shut', d.hidden ? 'Hidden from players' : '',
].filter(Boolean).join(', ')
