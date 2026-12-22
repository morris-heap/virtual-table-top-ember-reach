// How dice are drawn, shared by the tray (VTTER-79) and the stage (VTTER-234): each solid's geometry, and a material for
// each style, both made once.
import * as THREE from 'three'
import type { DiceStyle } from '../engine/diceStyle'
import { atlasLayout, faceUV, solidFor, type Solid, type SolidKind } from '../engine/polyhedra'
import { drawAtlas, type LabelMode } from './diceTexture'

export function createLook(renderer: THREE.WebGLRenderer) {
  const geometries = new Map<string, THREE.BufferGeometry>()
  const textures = new Map<string, THREE.CanvasTexture>()
  const materials = new Map<string, THREE.MeshStandardMaterial>()

  function geometry(solid: Solid): THREE.BufferGeometry {
    const hit = geometries.get(solid.kind)
    if (hit) return hit
    const layout = atlasLayout(solid)
    const pos: number[] = []
    const nor: number[] = []
    const uv: number[] = []
    solid.faces.forEach((face, fi) => {
      const pts = layout.frames[fi].points
      for (let k = 1; k < face.indices.length - 1; k++) {
        for (const idx of [0, k, k + 1]) {
          pos.push(...solid.vertices[face.indices[idx]])
          nor.push(...face.normal)
          uv.push(...faceUV(layout, fi, pts[idx]))
        }
      }
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geometries.set(solid.kind, g)
    return g
  }

  function material(kind: SolidKind, mode: LabelMode, style: DiceStyle): THREE.MeshStandardMaterial {
    const texKey = `${kind}|${mode}|${style.body}|${style.number}`
    let tex = textures.get(texKey)
    if (!tex) {
      tex = new THREE.CanvasTexture(drawAtlas(solidFor(kind), style, mode).canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy()
      textures.set(texKey, tex)
    }
    const matKey = `${texKey}|${style.finish}`
    let mat = materials.get(matKey)
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.38, metalness: 0.05 })
      if (style.finish === 'translucent') Object.assign(mat, { transparent: true, opacity: 0.8, roughness: 0.15 })
      if (style.finish === 'metallic') Object.assign(mat, { metalness: 0.8, roughness: 0.28 })
      materials.set(matKey, mat)
    }
    return mat
  }

  function clearStyles() {
    textures.forEach(t => t.dispose())
    materials.forEach(m => m.dispose())
    textures.clear()
    materials.clear()
  }

  return {
    geometry,
    material,
    clearStyles,
    dispose() {
      geometries.forEach(g => g.dispose())
      clearStyles()
    },
  }
}
