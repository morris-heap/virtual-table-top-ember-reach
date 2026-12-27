// The rules consistency checker: it passes the repo as it is, and catches a mistake seeded in any fact it checks.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { check, checkedGameSets, plain, repo, tablesIn } from './rules-check.mjs'

const files = repo()
const ids = checkedGameSets(files)
const configOf = (id) => JSON.parse(files.text(`data/gamesets/${id}/consistency.json`))

/** The problems left after a file is changed, as "fact file". */
const seeded = (id, file, text) => check(id, repo(undefined, { [file]: text })).map((p) => `${p.fact} | ${p.file}`)

it('has a GameSet to check', () => assert.ok(ids.length > 0))

for (const id of ids) {
  const config = configOf(id)
  describe(id, () => {
    it('agrees with its documents', () => assert.deepEqual(check(id, files), []))

    // Change the first number (or word) each fact reads, in every document that must say it.
    for (const fact of config.facts) {
      it(`catches a wrong value: ${fact.id}`, () => {
        for (const file of fact.in) {
          const text = files.text(file)
          let start, end
          if (fact.says) {
            const match = new RegExp(fact.says, 'dgm').exec(text)
            const group = Object.keys(fact.is).find((g) => match.indices.groups[g])
            ;[start, end] = match.indices.groups[group]
          } else {
            const lines = text.split('\n')
            const heads = [fact.key, ...Object.keys(fact.columns)].map(plain)
            const table = tablesIn(text).find((t) => heads.every((h) => t.head.includes(h)))
            const line = table.rows[0].line - 1
            const before = lines[line].split('|').slice(0, table.head.indexOf(heads[1]) + 1).join('|').length + 1
            start = lines.slice(0, line).join('\n').length + 1 + before
            end = start + lines[line].slice(before).indexOf('|')
          }
          const wrong = `${text.slice(0, start)}${/^\d+\.\d+$/.test(text.slice(start, end)) ? '9.99' : '99'}${text.slice(end)}`
          assert.ok(seeded(id, file, wrong).includes(`${fact.id} | ${file}`), `${file} with a wrong value`)
        }
      })
    }

    it('catches every retired word, in a document and in a data file', () => {
      const document = config.docs.find((d) => d.endsWith('.md'))
      for (const word of Object.keys(config.retired?.words ?? {})) {
        assert.deepEqual(seeded(id, document, `${files.text(document)}\nNow with ${word}.\n`), [`retired | ${document}`], word)
      }
    })
  })
}

describe('the format', () => {
  const game = (config, more = {}) => check('other', repo(undefined, {
    'data/gamesets/other/consistency.json': JSON.stringify({ docs: ['book.md'], facts: [], ...config }),
    'data/gamesets/other/rules.json': JSON.stringify({
      dice: 4, points: './rules.json#dice',
      ranks: [{ name: 'Scout', cost: 1, gear: ['rope', 'lamp'] }, { name: 'Guard', cost: 2, gear: ['shield'] }],
    }),
    'book.md': '# Other (v1.2)\n\nRoll 4 dice.\n\n| Rank | Cost | Gear |\n|---|---|---|\n| **Scout**, who runs | 1 | lamp, rope |\n| Guard | 2 | shield |\n',
    ...more,
  })).map((p) => `${p.file}:${p.line} ${p.text}`)
  const dice = { id: 'Dice', says: 'Roll (?<dice>\\d+) dice', is: { dice: './rules.json#points' }, in: ['book.md'] }
  const ranks = { id: 'Ranks', rows: './rules.json#ranks', key: 'Rank', columns: { Cost: 'cost', Gear: 'gear' }, in: ['book.md'] }
  const book = (table) => ({ 'book.md': `| Rank | Cost | Gear |\n|---|---|---|\n${table}\n` })

  it('works for any GameSet, follows pointers, and takes a list in any order', () => assert.deepEqual(game({ facts: [dice, ranks] }), []))

  it('says when a document stops saying a fact, so a check never dies quietly', () => {
    assert.match(game({ facts: [dice] }, { 'book.md': 'Throw 4 dice.' })[0], /nothing here says it any more/)
  })

  it('checks every place that says it, and says the line', () => {
    assert.deepEqual(game({ facts: [dice] }, { 'book.md': 'Roll 4 dice.\nRoll 5 dice.' }), ['book.md:2 dice: says "5", the data says "4"'])
  })

  it('finds a wrong cell, a row the data lacks, and one the table lacks', () => {
    assert.deepEqual(game({ facts: [ranks] }, book('| Scout | 3 | rope, lamp |\n| Cook | 1 | pot |')), [
      'book.md:3 Scout, Cost: says "3", the data says "1"',
      'book.md:4 "cook" isn\'t in ./rules.json#ranks',
      'book.md:0 the table has no row for Guard',
    ])
  })

  it('reads a version from a title', () => {
    const version = { id: 'Version', says: 'for v(?<v>[\\d.]+\\d)', is: { v: 'version:book.md' }, in: ['page.md'] }
    assert.deepEqual(game({ docs: ['book.md', 'page.md'], facts: [version] }, { 'page.md': 'Written for v1.1.' }), ['page.md:1 v: says "1.1", its title says "1.2"'])
  })

  it('refuses a pointer that names nothing', () => {
    assert.throws(() => game({ facts: [{ ...dice, is: { dice: './rules.json#gone' } }] }), /names nothing/)
  })

  const retired = (text, more = {}) => game({ retired: { words: { Mage: 'Scholar', luck: 'fate' }, ...more } }, { 'book.md': text })

  it('matches a retired word whole, in the plural and across a line, and a capitalised one only with its capital', () => {
    assert.deepEqual(retired('Mages have Luck.\nAn image of a mage. Plucky.'), [
      'book.md:1 "Mages" is retired: it is now Scholar', 'book.md:1 "Luck" is retired: it is now fate',
    ])
  })

  it('allows a word on the line named, and says when that line is gone', () => {
    const allow = [{ file: 'book.md', word: 'Mage', line: 'v1.0', why: 'history' }]
    assert.deepEqual(retired('v1.0 had a Mage.', { allow }), [])
    assert.equal(retired('v1.0 had a Mage.\nSo does this: Mage.', { allow }).length, 1)
    assert.match(retired('Nothing.', { allow })[0], /Remove the entry/)
  })
})
