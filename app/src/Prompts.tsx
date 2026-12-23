// The adventure's own rules that matter now (VTTER-231), across the top of the table under the turn. The API sends each member
// only what the author wrote for them, and works out when each one shows. The GM has several at once and knows the
// adventure, so theirs start as titles; a player's start open, because each is news to them.
import { useId, useState } from 'react'
import type { LiveView } from './api/types.ts'

type Prompt = NonNullable<LiveView['prompts']>[number]

export default function Prompts({ prompts, gm, solo = false }: { prompts: Prompt[]; gm: boolean; solo?: boolean }) {
  // What this person tapped, by prompt. One that stops showing is forgotten, so it is news again when it comes back.
  const [tapped, setTapped] = useState<Record<string, 'open' | 'shut' | 'away'>>({})
  const id = useId()
  const gone = Object.keys(tapped).filter(k => !prompts.some(p => p.key === k))
  if (gone.length) setTapped(Object.fromEntries(Object.entries(tapped).filter(([k]) => !gone.includes(k))))
  const set = (key: string, to: 'open' | 'shut' | 'away') => setTapped(t => ({ ...t, [key]: to }))
  const shown = prompts.filter(p => tapped[p.key] !== 'away')
  if (!shown.length) return null
  const isOpen = (p: Prompt) => (tapped[p.key] ?? (gm ? 'shut' : 'open')) === 'open'
  const about = (p: Prompt) => (p.who ? `${p.who.join(', ')}: ` : '')
  return (
    <section className="prompts" aria-label="Reminders">
      <div className="prompt-titles" role="status">
        {shown.map((p, i) => (
          <button key={p.key} type="button" className={`chip${isOpen(p) ? ' active' : ''}`} aria-expanded={isOpen(p)} aria-controls={isOpen(p) ? `${id}-${i}` : undefined}
            onClick={() => set(p.key, isOpen(p) ? 'shut' : 'open')}>
            {about(p)}{p.title}
          </button>
        ))}
      </div>
      {shown.map((p, i) => isOpen(p) && (
        <div key={p.key} id={`${id}-${i}`} className="prompt" role="group" aria-label={p.title}>
          <p>{p.text}</p>
          <p className="prompt-foot">
            {p.seenBy && !solo && <span className="fine">{p.seenBy === 'everyone' ? 'Everyone sees this.' : `${p.who?.join(', ')} can read this too.`}</span>}
            <button type="button" className="account-btn" aria-label={`Put away: ${p.title}`} onClick={() => set(p.key, 'away')}>Put away</button>
          </p>
        </div>
      ))}
    </section>
  )
}
