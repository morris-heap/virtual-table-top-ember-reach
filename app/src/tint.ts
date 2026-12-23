import type { CSSProperties } from 'react'

/** A token's colours, from the GameSet, for the discs that draw it. */
export const tint = (c: { tint?: { background: string; text: string } }) => ({ '--disc': c.tint?.background, '--disc-ink': c.tint?.text }) as CSSProperties
