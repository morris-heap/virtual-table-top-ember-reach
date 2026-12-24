// Remembers which game an account is looking at (VTTER-343): on the account, so it is the same on every device, with a
// copy on this one so the next visit opens on it at once. Asks the API nothing while there is only one game to pick.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { profileApi } from './api/client.ts'
import { offeredGameSets } from './engine/about.ts'
import { chosenGameSet } from './engine/gameChoice.ts'
import { showToast } from './engine/toast.ts'
import { GameContext } from './gameContext.ts'
import { storageKey } from './product.ts'

const keyOf = (account: string) => storageKey(`game.${account}`)

function read(account: string): string | null {
  try { return localStorage.getItem(keyOf(account)) } catch { return null }
}
function keep(account: string, gameSet: string) {
  try { localStorage.setItem(keyOf(account), gameSet) } catch { /* The account still remembers it. */ }
}

/** `account` is who is signed in. Give this a key of it, so another account starts afresh. */
export default function GameProvider({ account, children }: { account: string; children: ReactNode }) {
  const offered = useMemo(() => offeredGameSets(), [])
  const canSwitch = offered.length > 1
  const [picked, setPicked] = useState(() => read(account))
  const [ready, setReady] = useState(!canSwitch || picked !== null)
  // A pick made here is newer than an answer still on its way.
  const pickedHere = useRef(false)

  useEffect(() => {
    if (!canSwitch) return
    let live = true
    profileApi.get().then(({ gameSet }) => {
      if (!live || pickedHere.current) return
      const known = chosenGameSet(gameSet, offered)
      setPicked(known)
      keep(account, known)
    }, () => { /* The copy on this device, or the default, will do. */ }).finally(() => { if (live) setReady(true) })
    return () => { live = false }
  }, [account, canSwitch, offered])

  const pick = useCallback((gameSet: string) => {
    pickedHere.current = true
    setPicked(gameSet)
    setReady(true)
    keep(account, gameSet)
    profileApi.update({ gameSet }).catch(() => {
      showToast({ kind: 'error', title: "Your pick wasn't saved to your account", body: 'It works here for now. Pick the game again to save it.' })
    })
  }, [account])

  const value = useMemo(() => ({ current: chosenGameSet(picked, offered), offered, ready, pick }), [picked, offered, ready, pick])
  return <GameContext value={value}>{children}</GameContext>
}
