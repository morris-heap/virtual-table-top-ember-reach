// The dice colours this device keeps (VTTER-79), for the tray and for the dice on a Game's stage (VTTER-234).
import { defaultSettings, sanitizeSettings, type StyleSettings } from '../engine/diceStyle'
import { storageKey } from '../product.ts'

export const STYLE_KEY = storageKey('dice.style')

export function loadStyles(): StyleSettings {
  try {
    return sanitizeSettings(JSON.parse(localStorage.getItem(STYLE_KEY) ?? 'null'))
  } catch {
    return defaultSettings()
  }
}
