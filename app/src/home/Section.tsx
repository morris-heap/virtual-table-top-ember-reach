// One part of Home (VTTER-320): a heading with its links beside it.
import type { ReactNode } from 'react'
import { initials } from '../engine/pieces.ts'

export default function Section({ id, title, links, small = false, children }: { id: string; title: string; links?: ReactNode; small?: boolean; children: ReactNode }) {
  return (
    <section className={small ? 'home-section small' : 'home-section'} aria-labelledby={id}>
      <div className="home-head">
        <h2 id={id}>{title}</h2>
        {links && <div className="home-links">{links}</div>}
      </div>
      {children}
    </section>
  )
}

/** A round picture, or initials. The name is always beside it. */
export function Face({ name, src }: { name: string; src?: string }) {
  return src ? <img className="home-face" src={src} alt="" /> : <span className="home-face" aria-hidden="true">{initials(name)}</span>
}
