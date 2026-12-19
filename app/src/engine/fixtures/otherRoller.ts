// A made-up GameSet's roller, unlike any shipped one: a d12, one input, no modifier dice and no pool. Shared code must
// roll and draw it with no change (VTTER-251).
export const otherRoller = (check: object = {}, more: object = {}) => ({
  check: {
    name: 'Trial',
    summary: 'd12 + Hull vs Threat.',
    die: 12,
    inputs: [{ id: 'hull', label: 'Hull', min: 0, max: 9, start: 4 }],
    targetLabel: 'Threat',
    targetsLabel: 'How bad',
    targets: [{ name: 'Mild', dc: 6 }, { name: 'Grim', dc: 9 }],
    startTarget: 'Grim',
    degrees: [
      { id: 'hit', label: 'It holds', hint: 'You stay afloat.', tone: 'success', beatBy: 0 },
      { id: 'miss', label: 'It breaks', hint: 'Water comes in.', tone: 'failure' },
    ],
    ...check,
  },
  tray: 'Any dice you like.',
  ...more,
})
