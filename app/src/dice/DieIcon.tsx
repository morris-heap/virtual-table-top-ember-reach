// A flat drawing of a die, plain or showing a number.
import { shade, type DiceStyle } from '../engine/diceStyle'
import type { DieKind } from '../engine/polyhedra'

const SHAPES: Record<DieKind, string> = {
  d4: '22,5 40,37 4,37',
  d6: '8,8 36,8 36,36 8,36',
  d8: '22,3 39,22 22,41 5,22',
  d10: '22,3 39,16 33,40 11,40 5,16',
  d12: '22,3 38,14 33,36 11,36 6,14',
  d20: '22,3 40,12 40,32 22,41 4,32 4,12',
  d100: '14,5 29,11 27,30 11,31 6,15',
}

export default function DieIcon({ kind, style, face, size = 40 }: { kind: DieKind; style: DiceStyle; face?: number; size?: number }) {
  return (
    <svg viewBox="0 0 44 44" width={size} height={size} aria-hidden="true">
      <polygon points={SHAPES[kind]} fill={style.body} stroke={shade(style.body, 0.55)} strokeWidth="2" strokeLinejoin="round" />
      {kind === 'd100' && <polygon points="33,15 41,25 36,40 24,36 26,22" fill={shade(style.body, 0.8)} stroke={shade(style.body, 0.55)} strokeWidth="2" strokeLinejoin="round" />}
      {face !== undefined && (
        <text x="22" y={kind === 'd4' ? 28 : 22} dy=".36em" textAnchor="middle" fontSize={kind === 'd4' ? 15 : 18} fontWeight="700" fill={style.number}>{face}</text>
      )}
    </svg>
  )
}
