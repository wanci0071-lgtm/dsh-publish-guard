/**
 * Vendors the scanner core from the publish-guard CLI repo into this plugin.
 *
 * The plugin must install in one shot from npm — no PATH, no second package —
 * so the core is copied rather than depended on. Run this after changing
 * ../dsh-tools/src, and commit the result.
 *
 *   node scripts/sync-core.mjs [path-to-dsh-tools/src]
 */
import { copyFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const source = resolve(process.argv[2] ?? join(here, '..', '..', 'dsh-tools', 'src'))
const dest = join(here, '..', 'vendor', 'core')
const FILES = ['config.mjs', 'gitleaks.mjs', 'report.mjs', 'rules.mjs', 'scan.mjs', 'walk.mjs']

if (!existsSync(source)) {
  console.error(`source not found: ${source}`)
  process.exit(2)
}

mkdirSync(dest, { recursive: true })
for (const file of FILES) {
  copyFileSync(join(source, file), join(dest, file))
  console.log(`vendored ${file}`)
}
console.log(`\ncore synced from ${source}`)
