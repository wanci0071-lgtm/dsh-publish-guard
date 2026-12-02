// 离线自测：用假的 ctx 跑一遍 apply + execute，确认插件壳能正确调用 CLI。
// 用法：node scripts/selftest.mjs <cliPath>
import { apply } from '../lib/index.js'

const cli = process.argv[2]
if (!cli) {
  console.error('usage: node scripts/selftest.mjs <path/to/publish-guard.mjs>')
  process.exit(2)
}

const registered = []
const ctx = {
  tools: { register: (def) => { registered.push(def); return () => {} } },
  on: () => {},
}

apply(ctx, { cliPath: cli })

if (registered.length !== 1) {
  console.error(`expected 1 tool, got ${registered.length}`)
  process.exit(1)
}
const tool = registered[0]
console.log(`tool: ${tool.name}`)
console.log(`params: ${Object.keys(tool.parameters.properties).join(', ')}`)

const exec = { agent: { session: { header: { cwd: process.argv[3] || process.cwd() } } } }

const clean = await tool.execute({ path: process.argv[3] || process.cwd() }, exec)
console.log('\n--- clean target ---')
console.log(JSON.stringify({ ok: clean.ok, scanned: clean.scanned, counts: clean.counts }, null, 2))
console.log(tool.output.render({}, clean)[0].text)

const withLeak = await tool.execute({ path: process.argv[3] || process.cwd(), configPath: undefined }, exec)
console.log('\n--- render smoke ---')
console.log(tool.output.render({}, { ...withLeak, findings: [{ file: 'a.txt', line: 3, severity: 'high', rule: 'local-literal' }], counts: { high: 1, medium: 0, low: 0 }, ok: false })[0].text)
