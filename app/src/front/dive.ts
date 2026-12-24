// Runs a front page's scene against the scroll (VTTER-321): works out where the page is, swings the panels, and draws the
// scene there. The page reads the same without it: with no 3D, or while the scene loads, the poster stays behind the words.
import type { FrontScene, FrontSound, SceneDef } from './scenes.ts'
import { clamp, nearestStill, sceneAt, stopsOf, swingAt, swingStyle, type Stop, type Swing } from './scroll.ts'

/** The most pixels drawn in one frame. The sea costs the most, and its cost grows with every pixel. */
const PIXELS = { phone: 720_000, computer: 1_500_000 }
const NARROW = 760
const LAST_POINT = 10

export interface Dive {
  pause(on: boolean): void
  /** Turns the sound on or off, and says which it is now. */
  sound(): Promise<boolean>
  stop(): void
}

export interface DiveParts {
  /** The whole page: its sections have `data-at`, and what swings has `data-swing`. */
  page: HTMLElement
  /** Where the canvas goes. */
  stage: HTMLElement
  poster: HTMLElement
  scene: SceneDef
}

/** How far down the page an element sits, before any swing is applied. */
function topOf(el: HTMLElement): number {
  let top = 0
  for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) top += e.offsetTop
  return top
}

/** True when the visitor asked their browser to use less data. */
const savesData = () => (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true

export function startDive({ page, stage, poster, scene: def }: DiveParts): Dive {
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const phone = Math.min(screen.width, screen.height) < NARROW
  const sections = [...page.querySelectorAll<HTMLElement>('[data-at]')]
  const panels = [...page.querySelectorAll<HTMLElement>('[data-swing]')].map(el => ({
    el, swing: el.dataset.swing!.split(',').map(Number) as unknown as Swing, top: 0, height: 0, e: NaN,
  }))
  // A new canvas each time: one whose scene was stopped can't be drawn on again.
  const canvas = document.createElement('canvas')
  stage.append(canvas)

  let stops: Stop[] = [[0, 0], [1, 0]]
  let view = innerHeight
  let narrow = false
  let scene: FrontScene | null = null
  let sound: FrontSound | null = null
  let stopped = false
  let paused = false
  let dirty = true
  let at = 0
  let speed = 0
  let clock = 12
  let last = 0
  let frame = 0
  let shown = -1
  let stillTimer = 0
  let posterTimer = 0
  poster.hidden = false

  function measure() {
    view = innerHeight
    narrow = document.documentElement.clientWidth < NARROW
    stops = stopsOf(sections.map(s => ({ top: topOf(s), height: s.offsetHeight, at: Number(s.dataset.at) })), document.documentElement.scrollHeight, view)
    for (const p of panels) {
      p.top = topOf(p.el)
      p.height = p.el.offsetHeight
    }
    scene?.size(canvas.clientWidth, canvas.clientHeight)
    dirty = true
  }

  function swing(scroll: number) {
    for (const p of panels) {
      const e = calm.matches ? 0 : swingAt(p.top - scroll, p.height, view)
      if (e === p.e) continue
      p.e = e
      Object.assign(p.el.style, swingStyle(e, p.swing, narrow))
    }
  }

  /** Someone who asked for less motion gets a still picture for each part, faded in once the page rests. */
  function still(goal: number) {
    const next = nearestStill(def.stills, goal)
    if (next === shown && !dirty) return
    dirty = false
    shown = next
    canvas.classList.remove('on')
    clearTimeout(stillTimer)
    stillTimer = window.setTimeout(() => {
      scene?.render(next, 12, { still: true })
      canvas.classList.add('on')
    }, 350)
  }

  // Draws a little smaller when this device falls behind, and sharpens again when it catches up.
  let slow = 0.016
  let frames = 0
  let share = 1
  let most = 1
  function keepUp(drawn: FrontScene, dt: number) {
    slow += (dt - slow) * 0.12
    if (++frames <= 20) return
    if (slow > 0.0215 && share > 0.5) {
      most = Math.max(0.5, share - 0.04)
      share = Math.max(0.5, share - 0.07)
      frames = 12
      drawn.quality(share)
    } else if (slow < 0.0178 && share < most) {
      share = Math.min(most, share + 0.02)
      frames = 8
      drawn.quality(share)
    }
    most = Math.min(1, most + 0.0004)
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick)
    const dt = Math.min(0.1, (now - last) / 1000 || 0)
    last = now
    const goal = sceneAt(stops, scrollY)
    swing(scrollY)
    sound?.at(scene && !calm.matches ? at : goal)
    if (!scene) {
      poster.style.opacity = String(clamp(1 - goal * 1.2))
      return
    }
    if (calm.matches) return still(goal)
    const moving = Math.abs(goal - at) > 0.0005 || Math.abs(speed) > 0.001 || scene.busy
    if (paused && !moving && !dirty) return
    dirty = false
    // A spring pulls the scene to where the page is, so a jump in the scroll is still one smooth move.
    const step = Math.min(dt, 0.05)
    speed = clamp(speed + ((goal - at) * 64 - speed * 16) * step, -5, 5)
    at = clamp(at + speed * step, 0, LAST_POINT)
    if (!paused) clock += dt
    scene.render(at, clock)
    keepUp(scene, dt)
  }

  function show(ready: FrontScene) {
    if (scene || stopped) return
    scene = ready
    last = performance.now()
    canvas.classList.add('on')
    // Once the scene has faded in, the poster under it is only more to draw.
    posterTimer = window.setTimeout(() => { poster.hidden = true }, 2500)
    canvas.addEventListener('webglcontextlost', () => {
      scene = null
      clearTimeout(posterTimer)
      poster.hidden = false
      canvas.classList.remove('on')
    }, { once: true })
  }

  let stopScene = () => {}
  async function load() {
    const create = await def.load()
    if (stopped) return
    let built: FrontScene | null = null
    const made = await create(canvas, {
      phone,
      onReady: part => {
        dirty = true
        if (part === def.first && built) show(built)
      },
    })
    if (stopped) return made.stop()
    built = made
    made.size(canvas.clientWidth, canvas.clientHeight, phone ? PIXELS.phone : PIXELS.computer)
    if (made.ready[def.first]) show(made)
    stopScene = made.stop
    await made.all
  }
  const onCalm = () => {
    shown = -1
    dirty = true
    if (scene) canvas.classList.add('on')
  }
  calm.addEventListener('change', onCalm)
  addEventListener('resize', measure)
  // Fonts and pictures that arrive late change where everything sits.
  const resized = new ResizeObserver(measure)
  resized.observe(page)
  measure()
  at = sceneAt(stops, scrollY)
  frame = requestAnimationFrame(tick)
  if (!savesData()) load().catch((e: Error) => console.warn('The 3D scene did not load:', e.message))

  return {
    pause(on) {
      paused = on
    },
    async sound() {
      if (!sound) {
        const create = await def.loadSound()
        if (stopped) return false
        sound ??= create()
        sound.at(at)
      }
      return sound.toggle()
    },
    stop() {
      stopped = true
      cancelAnimationFrame(frame)
      clearTimeout(stillTimer)
      clearTimeout(posterTimer)
      calm.removeEventListener('change', onCalm)
      removeEventListener('resize', measure)
      resized.disconnect()
      scene = null
      stopScene()
      sound?.stop()
      canvas.remove()
    },
  }
}
