// The dice of a Game's rolls, drawn over the stage (VTTER-234). It is loaded on the first roll, so three.js and cannon-es
// stay out of the Game page. The canvas is clear but for the dice and their shadows, so whatever is staged shows through.
// How a throw goes is landing.ts's; this file plays it back.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { DiceStyle } from '../engine/diceStyle'
import { solidFor } from '../engine/polyhedra'
import type { StageDie } from '../engine/sharedDice'
import { landDice, type Area, type Landing } from './landing'
import { createLook } from './look'
import { STEP } from './physics'

export interface StageScene {
  /** Throws the dice in place of any there, and says when they have all landed on their faces. */
  throwDice(dice: readonly StageDie[], styleOf: (die: StageDie) => DiceStyle, onLanded: () => void): void
  clear(): void
  dispose(): void
}

/** Dice are about this many units across. */
const DIE_SIZE = 3
/** The table floor each die needs, in square units, so that a big throw doesn't pile up. */
const ROOM = 22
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

/** Throws when WebGL is unavailable: the caller then shows the faces alone. */
export function createStageScene(canvas: HTMLCanvasElement): StageScene {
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
  let meshes: THREE.Mesh[] = []
  let raf = 0

  const draw = () => renderer.render(scene, camera)

  function fit() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_RENDER_PIXELS / (w * h))))
    renderer.setSize(w, h, false)
    const top = topOf(h)
    camera.aspect = w / (h - top)
    // Far enough back that the whole table is in view, and nearly from above, so the face on top is plain to see.
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const far = Math.max(area.hz, area.hx / camera.aspect) / half * 1.06
    camera.position.set(0, far, far * 0.06)
    camera.lookAt(0, 0, 0)
    // The table fills the stage below that strip, and the picture goes on above it.
    camera.setViewOffset(w, h - top, 0, -top, w, h)
    Object.assign(sun.shadow.camera, { left: -area.hx - 3, right: area.hx + 3, top: area.hz + 6, bottom: -area.hz - 6, near: 1, far: 90 })
    sun.shadow.camera.updateProjectionMatrix()
    draw()
  }
  const observer = new ResizeObserver(fit)
  observer.observe(canvas)

  function clear() {
    cancelAnimationFrame(raf)
    for (const m of meshes) scene.remove(m)
    meshes = []
    draw()
  }

  function play(landing: Landing, turns: THREE.Quaternion[], onLanded: () => void) {
    let start: number | null = null
    const frame = (now: number) => {
      start ??= now
      const step = Math.floor((now - start) / 1000 / STEP)
      landing.paths.forEach((path, i) => {
        const mesh = meshes[i]
        const steps = path.at.length / 7
        mesh.visible = step >= path.from
        const o = Math.min(steps - 1, Math.max(0, step - path.from)) * 7
        const [x, y, z, qx, qy, qz, qw] = path.at.slice(o, o + 7)
        mesh.position.set(x, y, z)
        mesh.quaternion.set(qx, qy, qz, qw).multiply(turns[i])
      })
      draw()
      if (step >= landing.steps) onLanded()
      else raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
  }

  return {
    throwDice(dice, styleOf, onLanded) {
      clear()
      const { clientWidth: w, clientHeight: h } = canvas
      if (!dice.length || !w || !h) return onLanded()
      area = areaFor(w, h - topOf(h), dice.length)
      fit()
      const work = landDice(dice, area, Math.random)
      const think = () => {
        const until = performance.now() + BUDGET_MS
        let next = work.next()
        while (!next.done && performance.now() < until) next = work.next()
        if (!next.done) { raf = requestAnimationFrame(think); return }
        meshes = dice.map(d => {
          const mesh = new THREE.Mesh(look.geometry(solidFor(d.solid)), look.material(d.solid, d.role === 'tens' ? 'tens' : 'plain', styleOf(d)))
          mesh.castShadow = true
          mesh.visible = false
          scene.add(mesh)
          return mesh
        })
        play(next.value, next.value.paths.map(p => new THREE.Quaternion(...p.turn)), onLanded)
      }
      raf = requestAnimationFrame(think)
    },
    clear,
    dispose() {
      cancelAnimationFrame(raf)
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
