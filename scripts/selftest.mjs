// 离线自测：用假的 ctx 跑一遍 apply + execute，确认工具能正确调用内置核心。
// 用法：node scripts/selftest.mjs [targetDir]
import { apply } from '../lib/index.js'

const registered = []
const ctx = {
  tools: { register: (def) => { registered.push(def); return () => {} } },
  on: () => {},
}

apply(ctx, {})

if (registered.length !== 1) {
  console.error(`expected 1 tool, got ${registered.length}`)
  process.exit(1)
}
const tool = registered[0]
console.log(`tool: ${tool.name}`)
console.log(`params: ${Object.keys(tool.parameters.properties).join(', ')}`)

const target = process.argv[2] || process.cwd()
const exec = { agent: { session: { header: { cwd: target } } } }

const clean = await tool.execute({}, exec)
console.log('\n--- clean target ---')
console.log(JSON.stringify({ ok: clean.ok, scanned: clean.scanned, configPath: clean.configPath, gitleaks: clean.gitleaks }, null, 2))
console.log(tool.output.render({}, clean)[0].text)

console.log('\n--- render smoke (forced findings) ---')
console.log(
  tool.output.render(
    {},
    { ...clean, ok: false, counts: { high: 2, medium: 0, low: 1 }, findings: [
      { file: 'a.txt', line: 3, severity: 'high', rule: 'local-literal' },
      { file: 'a.txt', line: 9, severity: 'high', rule: 'windows-user-path' },
      { file: 'b.md', line: 1, severity: 'low', rule: 'private-ip' },
    ] },
  )[0].text,
)
