/** Text that may hold a rule or formula. The patterns know nothing about any one game. */
export type Flag = 'dice' | 'modifier' | 'arithmetic'

const PATTERNS: Record<Flag, RegExp[]> = {
  // d20, 2d6, 4dF, d%
  dice: [/(?<![A-Za-z])\d*[dD](?:\d+|F(?![A-Za-z])|%)/],
  // +1, -2, +1BC. Not the hyphen in "level-1" or in a date.
  modifier: [/(?<![\w.])[+\-−]\d+/],
  arithmetic: [
    /\b[A-Za-z]\w*\s*[+*×÷]\s*\d/, // level+1
    /\d\s*[+*×÷]\s*[A-Za-z]/, // 8 + level
    /\d\s*\/\s*[A-Za-z]{2,}/, // 3/level
    /\b[A-Za-z]\w*\s+\+\s+[A-Za-z]\w*/, // Grace + armor
    /\b[A-Z]{2,5}[+\-*/](?:[A-Z]{2,5}\b|\d)/, // STR+DEX, STR-1
  ],
}

/** The kinds of formula the text seems to hold. The text itself is never changed. */
export function flagsFor(text: string): Flag[] {
  return (Object.keys(PATTERNS) as Flag[]).filter((flag) => PATTERNS[flag].some((p) => p.test(text)))
}
