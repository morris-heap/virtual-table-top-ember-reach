// The dice of a Game's rolls, drawn over the stage (VTTER-234). It is loaded on the first roll, so three.js and cannon-es
// stay out of the Game page. The canvas is clear but for the dice and their shadows, so whatever is staged shows through.
// How a throw goes is landing.ts's; this file plays it back.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { DiceStyle } from '../engine/diceStyle'
import { solidFor } from '../engine/polyhedra'
import { mouseVelocity, THROW, throwFromSamples, type MouseSample } from '../engine/diceThrow'
import { faceTurn, matchHeld, type StageDie } from '../engine/sharedDice'
import { landDice, type Area, type Landing, type Launch } from './landing'
import { createLook } from './look'
import { createWorld, STEP } from './physics'
import { DiceSound } from './sound'
import { loadMuted } from './styles'

type StyleOf = (die: StageDie) => DiceStyle

/** A pointer that already has the dice, from outside the canvas (VTTER-345). Whoever made it keeps it up to date. */
export interface Grip {
  id: number
  /** Where it last was. */
  at: PointerEvent
  /** It has let go. */
  gone: boolean
}

export interface StageScene {
  /** Throws the dice in place of any there, and says when they have all landed on their faces. */
  throwDice(dice: readonly StageDie[], styleOf: StyleOf, onLanded: () => void): void
  /**
   * Puts dice on the stage to pick up and throw by hand (VTTER-301): a mouse picks them up as it passes over, a finger as it
   * touches, and they fly the way it moves when it lets go. `onRelease` is told at that moment. They tumble until `land`
   * says what they show. With a `grip` they are in the hand from the start, and fly when that pointer lets go.
   */
  hold(dice: readonly StageDie[], styleOf: StyleOf, onRelease: () => void, grip?: Grip): void
  /** Throws the held dice without a pointer. */
  toss(): void
  /** What the dice in the air show. Dice that weren't in the hand are thrown once these lie still. */
  land(dice: readonly StageDie[], styleOf: StyleOf, onLanded: () => void): void
  clear(): void
  dispose(): void
}

/** Dice are about this many units across. */
const DIE_SIZE = 3
/** The table floor each die needs, in square units, so that a big throw doesn't pile up. */
const ROOM = 22
/** Dice thrown by hand slow down, never further than this part of the way, until what they show is known. */
const WAIT_AT = 0.6
/** How far from an edge a hand full of dice stays. */
const HAND = 3.5
/** Time spent working out a throw in one frame, in milliseconds. */
const BUDGET_MS = 9
const MAX_RENDER_PIXELS = 2_000_000

/** The strip along the top of the stage, in pixels, kept clear of dice: what was rolled is written there. */
const topOf = (height: number) => Math.min(120, height * 0.35)

/** The table for a stage of this size: dice of a readable size, and room for all of them. */
function areaFor(width: number, height: number, count: number): Area {
  const px = Math.min(84, Math.max(44, Math.min(width, height) / 7))
  const wide = (width / px) * DIE_SIZE
  const deep = (height / px) * DIE_SIZE
  const grow = Math.max(1, Math.sqrt((count * ROOM) / (wide * deep)), 9 / wide, 9 / deep)
  return { hx: (wide * grow) / 2, hz: (deep * grow) / 2 }
}

/** Throws when WebGL is unavailable: the caller then shows the faces alone. `room` is the strip along the bottom, in pixels, that dice keep out of. */
export function createStageScene(canvas: HTMLCanvasElement, room: () => number = () => 0): StageScene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.NeutralToneMapping
  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = envMap
  scene.environmentIntensity = 0.75
  const sun = new THREE.DirectionalLight(0xffffff, 2.2)
  sun.position.set(-7, 26, 9)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.02
  scene.add(sun)
  const shadow = new THREE.ShadowMaterial({ opacity: 0.4 })
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), shadow)
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)
  const camera = new THREE.PerspectiveCamera(18, 1, 0.5, 600)
  const look = createLook(renderer)

  let area: Area = { hx: 1, hz: 1 }
  /** `room` as it was when the table was laid, so that dice don't jump when it changes. */
  let bottom = 0
  let meshes: THREE.Mesh[] = []
  let raf = 0
  /** Puts down what is held or in the air. */
  let letGo = () => {}
  let tossHeld = () => {}
  let landHeld: StageScene['land'] | null = null
  const sound = new DiceSound(false)

  const draw = () => renderer.render(scene, camera)

  function fit() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_RENDER_PIXELS / (w * h))))
    renderer.setSize(w, h, false)
    const top = topOf(h)
    const table = h - top - bottom
    camera.aspect = w / table
    // Far enough back that the whole table is in view, and nearly from above, so the face on top is plain to see.
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const far = Math.max(area.hz, area.hx / camera.aspect) / half * 1.06
    camera.position.set(0, far, far * 0.06)
    camera.lookAt(0, 0, 0)
    // The table fills the stage between the two strips, and the picture goes on above and below it.
    camera.setViewOffset(w, table, 0, -top, w, h)
    Object.assign(sun.shadow.camera, { left: -area.hx - 3, right: area.hx + 3, top: area.hz + 6, bottom: -area.hz - 6, near: 1, far: 90 })
    sun.shadow.camera.updateProjectionMatrix()
    draw()
  }
  const observer = new ResizeObserver(fit)
  observer.observe(canvas)

  function clear() {
    cancelAnimationFrame(raf)
    letGo()
    for (const m of meshes) scene.remove(m)
    meshes = []
    draw()
  }

  function meshFor(d: StageDie, styleOf: StyleOf) {
    const mesh = new THREE.Mesh(look.geometry(solidFor(d.solid)), look.material(d.solid, d.role === 'tens' ? 'tens' : 'plain', styleOf(d)))
    mesh.castShadow = true
    scene.add(mesh)
    meshes.push(mesh)
    return mesh
  }

  /** Draws a die where its path has it at a step, turned to show its face. */
  function pose(mesh: THREE.Mesh, path: Landing['paths'][number], step: number, turn: THREE.Quaternion) {
    const o = Math.min(path.at.length / 7 - 1, Math.max(0, step - path.from)) * 7
    const [x, y, z, qx, qy, qz, qw] = path.at.slice(o, o + 7)
    mesh.position.set(x, y, z)
    mesh.quaternion.set(qx, qy, qz, qw).multiply(turn)
  }

  /** Works out a throw over a few frames, then plays it. */
  function throwIn(dice: readonly StageDie[], styleOf: StyleOf, onLanded: () => void, on?: { solid: StageDie['solid']; at: number[] }[]) {
    const work = landDice(dice, area, Math.random, { on })
    const think = () => {
      const until = performance.now() + BUDGET_MS
      let next = work.next()
      while (!next.done && performance.now() < until) next = work.next()
      if (!next.done) { raf = requestAnimationFrame(think); return }
      const drawn = dice.map(d => meshFor(d, styleOf))
      for (const m of drawn) m.visible = false
      play(drawn, next.value, next.value.paths.map(p => new THREE.Quaternion(...p.turn)), onLanded)
    }
    raf = requestAnimationFrame(think)
  }

  /** Lays out a clear table for this many dice. False while the stage isn't on screen. */
  function lay(count: number) {
    clear()
    const { clientWidth: w, clientHeight: h } = canvas
    if (!count || !w || !h) return false
    bottom = Math.min(room(), h * 0.35)
    area = areaFor(w, h - topOf(h) - bottom, count)
    fit()
    return true
  }

  function hold(dice: readonly StageDie[], styleOf: StyleOf, onRelease: () => void, grip?: Grip) {
    if (!lay(dice.length)) return
    sound.muted = loadMuted()
    const { world, fixed, setWalls, createBody } = createWorld()
    setWalls(area.hx, area.hz)
    const between = THREE.MathUtils.randFloat
    const held = dice.map((d, i) => {
      const body = createBody(solidFor(d.solid))
      const row = Math.max(1, Math.min(6, Math.floor((2 * area.hx - 2) / 3.1)))
      body.position.set(((i % row) - (Math.min(row, dice.length) - 1) / 2) * 3.1, 2.5 + (i % 2) * 1.5, (Math.floor(i / row) - Math.floor((dice.length - 1) / row) / 2) * 3.1)
      body.quaternion.setFromEuler(between(0, 6.28), between(0, 6.28), between(0, 6.28))
      body.angularVelocity.set(between(-4, 4), between(-4, 4), between(-4, 4))
      body.addEventListener('collide', (e: { body: typeof body; contact: { getImpactVelocityAlongNormal(): number } }) => {
        const wall = fixed.get(e.body)
        if (wall || body.id < e.body.id) sound.impact(wall ?? 'dice', Math.abs(e.contact.getImpactVelocityAlongNormal()))
      })
      world.addBody(body)
      const r = 1.25 * Math.sqrt(i + 0.6)
      return { die: d, body, mesh: meshFor(d, styleOf), offset: [Math.cos(i * 2.399) * r, 3 + (i % 3) * 1.25, Math.sin(i * 2.399) * r * 0.85] as const }
    })

    let picked = false
    let samples: MouseSample[] = []
    let speed = 0
    const cursor = { x: 0, z: 0 }
    const ray = new THREE.Raycaster()
    const table = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
    const hit = new THREE.Vector3()
    // Its length is how hard they would fly.
    const arrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 3, 0xffffff, 1, 0.7)
    arrow.visible = false
    scene.add(arrow)

    function track(e: PointerEvent) {
      const r = canvas.getBoundingClientRect()
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera)
      if (!ray.ray.intersectPlane(table, hit)) return
      const mx = Math.min(HAND, area.hx / 2)
      const mz = Math.min(HAND, area.hz / 2)
      cursor.x = THREE.MathUtils.clamp(hit.x, mx - area.hx, area.hx - mx)
      cursor.z = THREE.MathUtils.clamp(hit.z, mz - area.hz, area.hz - mz)
      // When the hand moved, not when a slow frame got around to it.
      samples = [...samples.filter(s => e.timeStamp - s.t < 300), { x: hit.x, z: hit.z, t: e.timeStamp }]
      const v = mouseVelocity(samples, e.timeStamp)
      speed = Math.hypot(v.vx, v.vz)
    }
    const drop = () => { picked = false; arrow.visible = false }
    const onMove = (e: PointerEvent) => {
      track(e)
      if (e.pointerType === 'mouse') picked = true
    }
    const onDown = (e: PointerEvent) => {
      if (!e.isPrimary || e.button > 0) return
      sound.unlock()
      canvas.setPointerCapture(e.pointerId)
      samples = []
      track(e)
      picked = true
    }
    const onUp = (e: PointerEvent) => {
      if (!e.isPrimary || !picked || !(grip || canvas.hasPointerCapture(e.pointerId))) return
      track(e)
      const { vx, vz } = throwFromSamples(samples, e.timeStamp)
      fling(vx, vz)
    }
    const onLeave = (e: PointerEvent) => { if (!canvas.hasPointerCapture(e.pointerId)) drop() }
    const gripped = (on: (e: PointerEvent) => void) => (e: PointerEvent) => { if (e.pointerId === grip?.id) on(e) }
    const target = grip ? window : canvas
    const listeners = grip ? { pointermove: gripped(track), pointerup: gripped(onUp) } : { pointermove: onMove, pointerdown: onDown, pointerup: onUp, pointerleave: onLeave, pointercancel: drop }
    for (const [name, on] of Object.entries(listeners)) target.addEventListener(name, on as EventListener)
    canvas.classList.add('held')
    if (grip) {
      sound.unlock()
      track(grip.at)
      picked = true
      for (const { body, offset } of held) body.position.set(cursor.x + offset[0], offset[1], cursor.z + offset[2])
    }

    letGo = () => {
      for (const [name, on] of Object.entries(listeners)) target.removeEventListener(name, on as EventListener)
      canvas.classList.remove('held')
      scene.remove(arrow)
      arrow.dispose()
      letGo = () => {}
      tossHeld = () => {}
    }
    tossHeld = () => {
      sound.unlock()
      const angle = Math.random() * Math.PI * 2
      fling(Math.cos(angle) * 32, Math.sin(angle) * 32)
    }

    let last = performance.now()
    function frame(now: number) {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (picked) {
        const shake = Math.min(1, speed / 18) * 9
        for (const { body, offset } of held) {
          const v = new THREE.Vector3(cursor.x + offset[0], offset[1], cursor.z + offset[2]).sub(body.position as unknown as THREE.Vector3)
            .multiplyScalar(10).clampLength(0, 55)
          body.velocity.set(v.x, v.y, v.z)
          body.angularVelocity.scale(0.92, body.angularVelocity)
          const w = body.angularVelocity
          w.set(w.x + between(-shake, shake), w.y + between(-shake, shake), w.z + between(-shake, shake))
          body.wakeUp()
        }
        const v = mouseVelocity(samples, now)
        speed = Math.hypot(v.vx, v.vz)
        arrow.visible = speed > THROW.stillSpeed
        if (arrow.visible) {
          arrow.position.set(cursor.x, 0.15, cursor.z)
          arrow.setDirection(new THREE.Vector3(v.vx / speed, 0, v.vz / speed))
          arrow.setLength(THREE.MathUtils.clamp(speed, THROW.minSpeed, THROW.maxSpeed) * 0.22, 1, 0.7)
        }
      }
      world.step(STEP, dt, 3)
      for (const { body, mesh } of held) {
        const p = body.position
        p.x = THREE.MathUtils.clamp(p.x, 1 - area.hx, area.hx - 1)
        p.z = THREE.MathUtils.clamp(p.z, 1 - area.hz, area.hz - 1)
        mesh.position.set(p.x, p.y, p.z)
        mesh.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w)
      }
      draw()
    }
    raf = requestAnimationFrame(frame)

    function fling(vx: number, vz: number) {
      cancelAnimationFrame(raf)
      letGo()
      const force = Math.hypot(vx, vz)
      const base = Math.atan2(vz, vx)
      const spin = 8 + force * 0.55
      fly(held, held.map(({ body: { position: p, quaternion: q } }): Launch => {
        const angle = base + between(-0.14, 0.14)
        const v = force * between(0.85, 1.15)
        return {
          at: [p.x, p.y, p.z, q.x, q.y, q.z, q.w],
          velocity: [Math.cos(angle) * v, between(4, 7) + force * 0.08, Math.sin(angle) * v],
          spin: [between(-spin, spin), between(-spin, spin), between(-spin, spin)],
        }
      }))
      onRelease()
    }
  }

  /**
   * Plays a throw made by hand from the moment it leaves the hand, while the rest of it is still being worked out. What it
   * shows comes from the API a moment later: the dice then turn, unseen in their tumbling, to the faces they will land on.
   */
  function fly(held: { die: StageDie; mesh: THREE.Mesh }[], launch: Launch[]) {
    const work = landDice(held.map(h => h.die), area, Math.random, { launch })
    let so = work.next()
    let turns = held.map(() => new THREE.Quaternion())
    let result: { wanted: (StageDie | undefined)[]; extra: StageDie[]; styleOf: StyleOf; onLanded: () => void } | null = null
    let turned = false
    let at = 0
    let heard = 0
    let last: number | null = null
    const gone = () => { landHeld = null; letGo = () => {} }
    letGo = gone
    landHeld = (dice, styleOf, onLanded) => { result = { ...matchHeld(held.map(h => h.die), dice), styleOf, onLanded } }
    const frame = (now: number) => {
      const dt = Math.min(0.05, last === null ? STEP : (now - last) / 1000)
      last = now
      const until = performance.now() + BUDGET_MS
      while (!so.done && performance.now() < until) so = work.next()
      const landing = so.value
      const steps = landing.paths[0].at.length / 7
      if (so.done && result && !turned) {
        turned = true
        turns = landing.paths.map((p, i) => {
          const want = result!.wanted[i]
          // A die the result doesn't have was never thrown.
          if (!want) { scene.remove(held[i].mesh); return turns[i] }
          return new THREE.Quaternion(...faceTurn(solidFor(want.solid), p.landed, want.face))
        })
      }
      const rate = turned || !so.done ? 1 : THREE.MathUtils.clamp((steps * WAIT_AT - at) / (steps * 0.25), 0, 1)
      at = Math.min(steps - 1, at + (dt / STEP) * rate)
      held.forEach((h, i) => pose(h.mesh, landing.paths[i], Math.floor(at), turns[i]))
      for (; heard < landing.hits.length && landing.hits[heard].step <= at; heard++) sound.impact(landing.hits[heard].kind, landing.hits[heard].speed)
      draw()
      if (!turned || at < steps - 1) { raf = requestAnimationFrame(frame); return }
      const { wanted, extra, styleOf, onLanded } = result!
      gone()
      if (!extra.length) return onLanded()
      throwIn(extra, styleOf, onLanded, landing.paths.flatMap((p, i) => (wanted[i] ? [{ solid: held[i].die.solid, at: p.at.slice(-7) }] : [])))
    }
    raf = requestAnimationFrame(frame)
  }

  function play(drawn: THREE.Mesh[], landing: Landing, turns: THREE.Quaternion[], onLanded: () => void) {
    let start: number | null = null
    const frame = (now: number) => {
      start ??= now
      const step = Math.floor((now - start) / 1000 / STEP)
      landing.paths.forEach((path, i) => {
        drawn[i].visible = step >= path.from
        pose(drawn[i], path, step, turns[i])
      })
      draw()
      if (step >= landing.steps) onLanded()
      else raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
  }

  const throwDice: StageScene['throwDice'] = (dice, styleOf, onLanded) => {
    if (lay(dice.length)) throwIn(dice, styleOf, onLanded)
    else onLanded()
  }

  return {
    throwDice,
    hold,
    toss: () => tossHeld(),
    land: (dice, styleOf, onLanded) => (landHeld ?? throwDice)(dice, styleOf, onLanded),
    clear,
    dispose() {
      cancelAnimationFrame(raf)
      letGo()
      sound.dispose()
      observer.disconnect()
      look.dispose()
      floor.geometry.dispose()
      shadow.dispose()
      envMap.dispose()
      pmrem.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
