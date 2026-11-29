import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { run } from './run.ts'

const USAGE = `Usage: npm run catalog -- --source <id> --source-version <version> --downloaded <YYYY-MM-DD>
       --license <file> [--out <folder>] <JSON files or folders...>`

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
// npm runs scripts in the package folder, so relative paths are read from where the command was typed.
const from = (path: string) => resolve(process.env.INIT_CWD ?? process.cwd(), path)

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      source: { type: 'string' },
      'source-version': { type: 'string' },
      downloaded: { type: 'string' },
      license: { type: 'string' },
      out: { type: 'string' },
    },
  })
  const { source, downloaded, license, out } = values
  const version = values['source-version']
  if (!source || !version || !downloaded || !license || positionals.length === 0) throw new Error(USAGE)

  const { catalog, catalogPath } = run({
    // Fixed, so a run can't point at another manifest.
    manifestPath: here('../data-sources.json'),
    sourceId: source,
    sourceVersion: version,
    downloaded,
    licensePath: from(license),
    inputs: positionals.map(from),
    outDir: out ? from(out) : here('../out'),
  })
  for (const file of catalog.files) {
    console.log(`${file.file}: ${file.groups.length} groups, ${file.properties.length} paths`)
  }
  console.log(`Wrote ${catalogPath}`)
} catch (error) {
  console.error((error as Error).message)
  process.exitCode = 1
}
