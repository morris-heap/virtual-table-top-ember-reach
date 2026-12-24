/** How a result is coloured. The styles ship with the app (index.css); a GameSet picks one for each degree. */
export const TONES = ['triumph', 'strong', 'success', 'cost', 'failure', 'fumble'] as const
export type Tone = (typeof TONES)[number]
