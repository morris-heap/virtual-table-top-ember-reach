// The rulebook of the GameSet the page belongs to, opened over the page (VTTER-316). RulesDialog.tsx fills it for every
// page in a Shell. Null for a GameSet with no rulebook, and then nothing offers one.
import { createContext } from 'react'
import type { BookEntry } from './engine/books.ts'

export interface Rules {
  entry: BookEntry
  /** Opens it at `<chapter>` or `<chapter>/<section>`, or where it was last read. */
  open: (to?: string) => void
}
export const RulesContext = createContext<Rules | null>(null)
