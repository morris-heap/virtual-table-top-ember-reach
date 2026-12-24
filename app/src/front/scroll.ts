// How far down the front page someone is, and what that does to the scene and the panels (VTTER-321). Pure.
export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
const lerp = (a: number, b: number, k: number) => a + (b - a) * k

/** Where the page is scrolled to, and the point of the scene that belongs there. */
export type Stop = readonly [scroll: number, at: number]
/** A part of the page: how far down it starts, its height, and its point of the scene. */
export interface Part { top: number; height: number; at: number }

/** Where the scene stands at each part of the page: the first at the top, the last at the very end. */
export function stopsOf(parts: Part[], pageHeight: number, view: number): Stop[] {
  const end = Math.max(1, pageHeight - view)
  const middle = parts.slice(1, -1).map((p): Stop => [clamp(p.top + p.height / 2 - view / 2, 1, end), p.at])
  const [first, last] = [parts[0], parts[parts.length - 1]]
  // The scene all but arrives before the last panel does, so the panel doesn't cover the end of the way.
  const near: Stop = [clamp(last.top - view * 0.12, (middle[middle.length - 1]?.[0] ?? 0) + 1, Math.max(1, end - 1)), last.at - 0.1]
  return [[0, first.at], ...middle, near, [end, last.at]]
}

/** The point of the scene at this scroll, between the two stops either side. */
export function sceneAt(stops: Stop[], scroll: number): number {
  let i = 1
  while (i < stops.length - 1 && stops[i][0] < scroll) i++
  const [a, b] = [stops[i - 1], stops[i]]
  return lerp(a[1], b[1], clamp((scroll - a[0]) / (b[0] - a[0] || 1)))
}

/** How a panel swings: turns in degrees about x, y and z, then moves in pixels across, down and towards you. */
export type Swing = readonly [rx: number, ry: number, rz: number, x: number, y: number, z: number]

/** How far a panel is from lying flat: 1 still to come, 0 while it is read, −1 gone. `top` is from the top of the window. */
export function swingAt(top: number, height: number, view: number): number {
  const foot = top + height
  if (top > view * 0.68) return clamp((top - view * 0.68) / (view * 0.55))
  if (foot < view * 0.38) return clamp((foot - view * 0.38) / (view * 0.28), -1, 0)
  return 0
}

/** The style of a panel that far from flat. Narrow screens get less sideways travel, so nothing leaves the page. */
export function swingStyle(e: number, [rx, ry, rz, x, y, z]: Swing, narrow: boolean): { transform: string; opacity: string } {
  if (!e) return { transform: 'none', opacity: '1' }
  const k = e * Math.abs(e) * 0.55 + e * 0.45
  const a = Math.abs(k)
  return {
    transform: `translate3d(${x * k * (narrow ? 0.45 : 1)}px, ${y * k}px, ${z * a}px) rotateX(${-rx * k}deg) rotateY(${ry * k}deg) rotate(${rz * k}deg)`,
    opacity: String(1 - a * (e < 0 ? 1 : 0.75)),
  }
}

/** The still nearest this point of the scene. */
export const nearestStill = (stills: number[], at: number) => stills.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a))
