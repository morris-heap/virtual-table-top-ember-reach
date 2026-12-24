// Your own player ID, with a button that copies it.
import { useState } from 'react'

export default function PlayerId({ playerId }: { playerId: string }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(playerId)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard blocked: the ID is selectable on screen.
    }
  }
  return (
    <div className="id-row">
      <code className="player-id">{playerId}</code>
      <button type="button" className="account-btn" aria-label="Copy your player ID" onClick={() => void copy()}><span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span></button>
    </div>
  )
}
