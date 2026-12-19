/**
 * npm run rules -- convert [source] | sample | merge <folder> | validate | report | verify | review | coverage | areas <game> | actions <game>
 * See README.md, "Rule labels" and "Coverage test".
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { type Conversion, converted, writeConverted } from '../convert.ts'
import { approvedSource, parseManifest } from '../manifest.ts'
import { applyIgnore, areaCoverage, areaReport, draft, findAreas, fold, type Game } from './areas.ts'
import { checkRule } from './check.ts'
import { checkCoverage, coverageReport, type CoverageFile } from './coverage.ts'
import { availableActions, buildCharacter, describeActions, type Tables } from './character.ts'
import { checkSet, dataProblems, economyOf, escapesReport, gameActions, rollWarnings, sharedCounts, type GameSetFile, type LabelFile, type RollTypes,
  type RuleRecord, type SharedFile } from './records.ts'
import { report, reviewSheet, verify } from './report.ts'
import { anchoredEntries, jsonEntries, markdownBlocks, pick, strayTitles, type From, type Picked, type Sampling, type Skip } from './sample.ts'

type Judgment = { key: string } & Partial<Pick<RuleRecord, 'coverage' | 'gaps' | 'note' | 'rule' | 'draft' | 'reviewed' | 'review'>>

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const at = (...parts: string[]) => join(root, ...parts)
const text = (path: string) => readFileSync(path, 'utf8').replace(/^﻿/, '')
const json = <T>(path: string) => JSON.parse(text(path)) as T
const write = (path: string, content: string) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}
const folder = <T>(path: string) =>
  existsSync(path) ? readdirSync(path).filter((f) => f.endsWith('.json')).sort().map((f) => json<T>(join(path, f))) : []

const manifest = parseManifest(text(at('data-sources.json')))
const sampling = () => json<Sampling>(at('labels', 'sampling.json'))
const labels = () => folder<LabelFile>(at('labels', 'records'))
const rollTypes = () => folder<RollTypes>(at('labels', 'rolltypes'))
const gameSets = () => folder<GameSetFile>(at('labels', 'gamesets'))
const shared = () => folder<SharedFile>(at('labels', 'shared'))
/** A file in the repository's /data, for the pointers in our own games' shared definitions. */
const data = (name: string) => json<unknown>(join(root, '..', '..', 'data', name))
const records = () => labels().flatMap((file) => file.records)

function candidates(from: From) {
  if (from.kind === 'json') return jsonEntries(from.file, json(at(from.file)), from.path, from.fields)
  if (from.kind === 'anchored') return anchoredEntries(from.file, text(at(from.file)), from)
  const sections = new RegExp(from.sections)
  return from.files.flatMap((file) => markdownBlocks(file, text(at(file)), sections))
}

/** Reads the sources again, so it needs the downloads in sources/. */
function sample(): Picked[] {
  const plan = sampling()
  const skips = json<Skip[]>(at('labels', 'skips.json'))
  return plan.sources.flatMap(({ sourceId, categories }) => {
    approvedSource(manifest, sourceId)
    return categories.flatMap((category) => {
      const found = candidates(category.from)
      const picked = pick(plan.seed, sourceId, category, found, skips)
      console.log(`${sourceId} ${category.id}: ${picked.length} of ${found.length} candidates`)
      for (const p of picked) {
        const titles = strayTitles(p.text)
        if (titles.length) console.warn(`  ${p.id} may hold more than one entry: ${titles.join(', ')}`)
      }
      return picked
    })
  })
}

const fail = (problems: string[]) => {
  for (const problem of problems) console.error(problem)
  if (problems.length) process.exitCode = 1
  console.log(`${problems.length} problems`)
}

const [command, argument] = process.argv.slice(2)
switch (command) {
  case 'sample': {
    const picked = sample()
    for (const sourceId of new Set(picked.map((p) => p.sourceId))) {
      const own = picked.filter((p) => p.sourceId === sourceId)
      write(at('out', 'sample', `${sourceId}.md`),
        own.map((p) => `## ${p.id}\n${p.locator}\n\n${p.text}\n`).join('\n'))
    }
    console.log(`${picked.length} rules. Their text is in out/sample/`)
    break
  }
  case 'merge': {
    // Joins judgments to the sampled rules and stamps each record. A judgment holds the fields of `Judgment`, with
    // `key` the last part of the record's id. Fields it leaves out keep their value in an existing record.
    if (!argument) throw new Error('merge needs the folder of judgment files')
    const judged = new Map<string, Judgment>()
    for (const j of folder<Judgment[]>(argument).flat()) judged.set(j.key, { ...judged.get(j.key), ...j })
    const picked = sample()
    const old = new Map(records().map((r) => [r.id, r]))
    for (const sourceId of new Set(picked.map((p) => p.sourceId))) {
      const source = approvedSource(manifest, sourceId)
      const merged = picked.filter((p) => p.sourceId === sourceId).flatMap((p) => {
        const update = judged.get(p.id.split(':').pop()!)
        if (!update && !old.has(p.id)) return []
        const { coverage, gaps = [], note, rule = null, draft, reviewed = false, review }: Partial<RuleRecord> =
          { ...old.get(p.id), ...update }
        return [{
          id: p.id, sourceId, license: source.license, attribution: source.attribution!, category: p.category,
          locator: p.locator, sha256: p.sha256, coverage: coverage!, gaps, ...(note ? { note } : {}), rule: rule ?? null,
          ...(draft ? { draft } : {}), labeledBy: 'agent', reviewed, ...(review ? { review } : {}),
        } satisfies RuleRecord]
      })
      if (merged.length) {
        write(at('labels', 'records', `${sourceId}.json`),
          `{ "records": [\n${merged.map((r) => JSON.stringify(r)).join(',\n')}\n] }\n`)
      }
    }
    for (const key of judged.keys()) {
      if (!picked.some((p) => p.id.endsWith(`:${key}`))) console.warn(`${key}: not in the sample`)
    }
    console.log(`${records().length} of ${picked.length} rules labeled`)
    break
  }
  case 'validate':
    console.log(`${records().length} records, ${rollTypes().length} roll type files`)
    // Loops are allowed when a handler's "when" stops them. They are listed so a person can check each one.
    for (const r of records()) for (const loop of r.rule ? checkRule(r.rule, { checks: ['x'] }).loops : []) console.log(`loop ${r.id}: ${loop}`)
    for (const warning of rollWarnings(labels(), rollTypes())) console.log(`warning ${warning}`)
    // Across each whole game: names nothing defines, effects nothing starts and Properties nothing reads are errors.
    fail([...checkSet(labels(), manifest, rollTypes(), gameSets(), shared()), ...shared().flatMap((file) => dataProblems(file, data))])
    break
  case 'report': {
    console.log(report(records()))
    // Shared definitions are labeled like records, but kept out of the sample's numbers above.
    console.log('\n## Shared definitions\n\n| Game | Definitions | readBy | Has none of |\n|---|---|---|---|')
    for (const file of shared()) {
      const { kinds, readBy, none } = sharedCounts(file)
      console.log(`| ${file.sourceId} | ${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(', ')} | ${readBy} | ${none.join(', ') || '—'} |`)
    }
    console.log(`\n${escapesReport(shared(), records())}`)
    break
  }
  case 'verify':
    fail(verify(records(), sample()))
    break
  case 'review': {
    // Each round draws records no person has checked yet. The first round's sheet is out/review.md.
    const round = Math.max(0, ...records().map((r) => r.review?.round ?? 0)) + 1
    const name = round === 1 ? 'review.md' : `review-${round}.md`
    write(at('out', name), reviewSheet(sampling().seed, records(), sample(), round))
    console.log(`Wrote out/${name}, round ${round}`)
    break
  }
  case 'coverage':
    for (const gameSet of readdirSync(at('coverage')).sort()) {
      const files = folder<CoverageFile>(at('coverage', gameSet))
      console.log(`${gameSet}\n\n${coverageReport(files)}`)
      fail(checkCoverage(files))
    }
    break
  case 'convert': {
    // npm run rules -- convert [source]: rebuilds the text the labels were drawn from, out of the downloads.
    const steps = json<Conversion[]>(at('labels', 'conversions.json')).filter((s) => !argument || s.sourceId === argument)
    if (!steps.length) throw new Error(`No conversion for "${argument}"`)
    for (const step of steps) {
      approvedSource(manifest, step.sourceId)
      if (step.kind === 'none') {
        console.log(`${step.sourceId}: nothing to convert. ${step.note}`)
        continue
      }
      const files = converted(step, root)
      writeConverted(files, root)
      console.log(`${step.sourceId}: wrote ${files.size} file(s) under ${step.to}`)
    }
    break
  }
  case 'actions': {
    // npm run rules -- actions <game> [kind=name ...]: builds a character and lists the actions it can take.
    if (!argument || !/^[a-z0-9][a-z0-9.-]*$/.test(argument)) throw new Error('actions needs a game: the id of a file in labels/gamesets/')
    const file = json<GameSetFile>(at('labels', 'gamesets', `${argument}.json`))
    const own = folder<CoverageFile>(at('coverage', argument)).flatMap((f) => f.items)
    const tables: Tables = Object.assign({}, ...own.map((item) => (item.rule?.tables ?? {}) as Tables), file.tables ?? {})
    const given: Record<string, string[]> = {}
    for (const pair of process.argv.slice(4)) {
      const [kind, name] = pair.split('=')
      if (!kind || !name) throw new Error(`"${pair}" should look like kind=name`)
      ;(given[kind] ??= []).push(name)
    }
    // An action lives in the record of the rule that grants it, so the records' actions join the game set file's.
    file.actions = gameActions(file, records())
    const built = buildCharacter(file, tables, given)
    console.log(describeActions(built.chosen, availableActions(file, built.chosen, economyOf(file)?.offTurn ?? [])))
    fail(built.problems)
    break
  }
  case 'areas': {
    // The areas come from the game's own files, listed in games/<game>.json.
    if (!argument || !/^[a-z0-9][a-z0-9.-]*$/.test(argument)) throw new Error('areas needs the name of a file in games/')
    const game = json<Game>(at('games', `${argument}.json`))
    approvedSource(manifest, game.sourceId)
    const docs = game.files.map((file) => ({ name: file.split('/').pop()!.replace(/\.json$/, ''), data: json<unknown>(at(file)) }))
    const { areas: kept, stale } = applyIgnore(findAreas(docs), game.ignore)
    const areas = fold(kept)
    const found = areaCoverage(areas, folder<CoverageFile>(at('coverage', argument)))
    console.log(areaReport(found))
    // The draft holds the source's own content, so it goes to the ignored out/ folder.
    write(at('out', 'areas', `${argument}.json`), JSON.stringify(draft(areas), null, 2) + '\n')
    write(at('out', 'areas', `${argument}-missing.md`),
      found.filter((f) => f.missing.length).map((f) => `## ${f.area}\n${f.missing.map((m) => `- ${m}`).join('\n')}\n`).join('\n'))
    console.log(`${areas.length} areas. Tables are drafted in out/areas/${argument}.json`)
    fail(stale.map((area) => `ignore "${area}" matches nothing`))
    break
  }
  default:
    console.error('Use: convert [source] | sample | merge <folder> | validate | report | verify | review | coverage | areas <game> | actions <game> [kind=name ...]')
    process.exitCode = 1
}
