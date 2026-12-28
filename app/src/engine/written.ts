// A number as a player writes it on a sheet, such as `1d20 + 1` or `d8 + 2, +1d4 cold`: reading one and saying one. Pure, and
// apart from the table engine so that the sheet can use it without loading that.

export interface Written {
  /** `d8` or `2d6`. Left out when only a number is written. */
  dice?: string
  bonus: number
  /** What follows the first comma, such as `+1d4 cold`. */
  extra: string
}

/**
 * Reads what a player wrote: `1d20 + 1`, `+6`, `d8 + 2, +1d4 cold`, `5`. Null when nothing is written, undefined when it
 * can't be read.
 */
export function readWritten(text: unknown): Written | null | undefined {
  const [first = '', ...rest] = String(text ?? '').replace(/[−–]/g, '-').split(',')
  if (!first.trim()) return null
  const m = /^\s*(?:(\d*)d(\d+)(?:\s*([+-])\s*(\d+))?|([+-]?)\s*(\d+))(?:\s+[a-z][a-z ]*)?\s*$/i.exec(first)
  if (!m) return undefined
  const extra = rest.join(',').trim()
  if (m[2] !== undefined) {
    const count = Number(m[1] || 1)
    if (count < 1 || Number(m[2]) < 1) return undefined
    return { dice: `${count > 1 ? count : ''}d${Number(m[2])}`, bonus: Number(m[4] ?? 0) * (m[3] === '-' ? -1 : 1), extra }
  }
  return { bonus: Number(m[6]) * (m[5] === '-' ? -1 : 1), extra }
}

/** `d8 + 2`, `d20 - 1`, or a plain number for a one-sided die, which always shows 1. */
export function sayWritten(dice: string, bonus: number): string {
  if (dice === 'd1') return String(1 + bonus)
  return bonus === 0 ? dice : `${dice} ${bonus < 0 ? '-' : '+'} ${Math.abs(bonus)}`
}
