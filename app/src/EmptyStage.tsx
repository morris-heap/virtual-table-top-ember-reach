// The stage with nothing on it (VTTER-260): the GameSet's logo on its backdrop. It takes only the GameSet, so it can't
// give away that the GM is on a scene, or preparing one.
import type { CSSProperties } from 'react'
import { backdropCss, emptyStageOf } from './engine/emptyStage.ts'
import { portraitSrc } from './portraitSrc.ts'

export default function EmptyStage({ gameSet }: { gameSet: string }) {
  const { logo, backdrop } = emptyStageOf(gameSet)
  return (
    <div className="stage-logo" style={{ '--stage-light': backdropCss(backdrop.light), '--stage-dark': backdropCss(backdrop.dark) } as CSSProperties}>
      <img src={portraitSrc(logo.image)} alt={logo.alt} />
    </div>
  )
}
