// One playing card, face up or face down (VTTER-263), drawn from the GameSet's ranks, suits and inks. It is a picture only:
// whatever holds it says its name.
import type { CSSProperties } from 'react'
import { faceOf, type CardLabels } from './engine/cardFace.ts'

/** Keeps a suit's mark a plain letter on phones that would swap it for an emoji. */
const plain = (mark: string) => `${mark}\uFE0E`

export function CardFace({ labels, card, mini = false }: { labels: CardLabels; card: string | null; mini?: boolean }) {
  if (card === null) return <span className={`card back${mini ? ' mini' : ''}`} aria-hidden="true" />
  const f = faceOf(labels, card)
  const corner = <><b className={f.rank.length > 2 ? 'long' : undefined}>{f.rank}</b>{f.mark && <span>{plain(f.mark)}</span>}</>
  return (
    <span className={`card${mini ? ' mini' : ''}${f.joker ? ' joker' : ''}`} style={{ '--ink': f.ink } as CSSProperties} aria-hidden="true">
      <span className="card-corner">{corner}</span>
      {!mini && (
        <>
          {f.pips.length > 0
            ? (
              <span className="card-pips">
                {f.pips.map(([x, y], i) => (
                  <span key={i} style={{ left: `${x * 100}%`, top: `${y * 100}%`, rotate: y > 0.5 ? '180deg' : undefined }}>{plain(f.mark)}</span>
                ))}
              </span>
            )
            : <span className="card-court"><b className={f.rank.length > 2 ? 'long' : undefined}>{f.rank}</b><span>{f.joker ? f.name : plain(f.mark)}</span></span>}
          <span className="card-corner end">{corner}</span>
        </>
      )}
    </span>
  )
}
