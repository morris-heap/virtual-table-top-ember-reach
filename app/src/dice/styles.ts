// The dice colours this device keeps (VTTER-79), for the tray and for the dice on a Game's stage (VTTER-234).
import { defaultSettings, sanitizeSettings, type StyleSettings } from '../engine/diceStyle'
import { storageKey } from '../product.ts'

const MUTE_KEY = storageKey('dice.muted')

export function loadMuted(): boolean {
  try { return localStorage.getItem(MUTE_KEY) === '1' } catch { return false }
}

export const saveMuted = (muted: boolean) => save(MUTE_KEY, muted ? '1' : '0')
export const saveStyles = (settings: StyleSettings) => save(STYLE_KEY, JSON.stringify(settings))

function save(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* private mode: the choice just isn't remembered */ }
}

const STYLE_KEY = storageKey('dice.style')

export function loadStyles(): StyleSettings {
  try {
    return sanitizeSettings(JSON.parse(localStorage.getItem(STYLE_KEY) ?? 'null'))
  } catch {
    return defaultSettings()
  }
}
