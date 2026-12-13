/**
 * dsh-commit-guard —— 提交前的密钥 / 个人信息检查，注册为 DSH 工具。
 *
 * 扫描核心来自 publish-guard CLI（vendor/core，见 scripts/sync-core.mjs）。
 * 这里直接 import 而不是起子进程：不依赖 PATH、不依赖外部安装，一次装好就能用。
 *
 * @module dsh-commit-guard
 */
import { statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { scan } from '../vendor/core/scan.mjs'
import { loadConfig } from '../vendor/core/config.mjs'

export const name = 'commit-guard'

/** 只需要工具注册表。 */
export const inject = ['tools']

const DEFAULT_TIMEOUT = 120000

function currentCwd(exec) {
  return exec?.agent?.session?.header?.cwd || process.cwd()
}

function resolveConfigRoot(target, cwd) {
  try {
    return statSync(target).isDirectory() ? target : dirname(target)
  } catch {
    return cwd
  }
}

const parameters = {
  type: 'object',
  properties: {
    path: { type: 'string', description: '要扫描的目录，默认当前工作目录。' },
    staged: { type: 'boolean', description: '只扫描 git 已暂存的文件（提交前检查）。' },
    history: { type: 'boolean', description: '连同 git 历史一起扫描，较慢。' },
    configPath: { type: 'string', description: '指定 guard.config.json 路径；缺省时用被扫目录下的。' },
    noGitleaks: { type: 'boolean', description: '跳过 gitleaks，只跑身份/隐私规则。' },
  },
  additionalProperties: false,
}

const output = {
  schema: {
    type: 'object',
    additionalProperties: true,
    properties: {
      ok: { type: 'boolean' },
      target: { type: 'string' },
      scanned: { type: 'integer' },
      counts: { type: 'object', additionalProperties: true },
      findings: { type: 'array', items: { type: 'object', additionalProperties: true } },
    },
  },
  render: (_args, value) => {
    const lines = []
    const gl = value.gitleaks?.available
      ? `gitleaks ${value.gitleaks.version}`
      : '未安装 gitleaks（只跑了身份规则）'
    lines.push(`commit-guard · ${value.target} · ${value.scanned} 个文件 · ${gl}`)
    if (value.ok) {
      lines.push('✓ 未发现密钥或个人信息')
      return [{ type: 'text', text: lines.join('\n') }]
    }
    const { high = 0, medium = 0, low = 0 } = value.counts ?? {}
    lines.push(`✗ ${high} 高 / ${medium} 中 / ${low} 低`)
    for (const f of value.findings.slice(0, 40)) {
      lines.push(`  ${String(f.severity).padEnd(6)} ${f.file}:${f.line}  ${f.rule}`)
    }
    if (value.findings.length > 40) lines.push(`  …还有 ${value.findings.length - 40} 条`)
    return [{ type: 'text', text: lines.join('\n') }]
  },
}

/**
 * 插件入口：注册 commit_guard_scan。
 * @param ctx - 宿主上下文，至少提供 tools.register。
 * @param config - { timeoutMs? }
 */
export function apply(ctx, config) {
  const cfg = config ?? {}
  const timeoutMs = Number.isFinite(cfg.timeoutMs) ? Math.max(1000, cfg.timeoutMs) : DEFAULT_TIMEOUT

  const definition = {
    name: 'commit_guard_scan',
    description:
      '提交/发布前安全检查：扫描目录或 git 暂存区，找出 API key、私钥等凭据，以及能识别出你的信息' +
      '（用户目录路径、内网 IP、邮箱、证件/手机号形状、你配置的姓名或主机名）。' +
      '会自动跳过 .gitignore 里的文件；输出已打码。push 或发布前建议先跑一次。',
    parameters,
    output,
    timeoutMs,
    async execute(rawArgs, exec) {
      const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {}
      const cwd = currentCwd(exec)
      const target = args.path ? resolve(cwd, String(args.path)) : cwd
      const configRoot = resolveConfigRoot(target, cwd)
      const { config: found, path } = loadConfig([configRoot, cwd], args.configPath ? resolve(cwd, args.configPath) : null)

      const result = scan({
        cwd,
        config: found,
        target,
        staged: args.staged === true,
        history: args.history === true,
        gitleaksEnabled: args.noGitleaks !== true,
      })

      const counts = { high: 0, medium: 0, low: 0 }
      for (const f of result.findings) counts[f.severity] = (counts[f.severity] ?? 0) + 1

      return {
        ok: result.findings.length === 0,
        target,
        scanned: result.scanned,
        configPath: path,
        counts,
        gitleaks: result.gitleaks,
        findings: result.findings.map((f) => ({
          file: f.file,
          line: f.line,
          severity: f.severity,
          rule: f.rule,
          match: f.masked ?? '[redacted]',
        })),
      }
    },
  }

  const dispose = ctx.tools.register(definition)
  if (typeof ctx.on === 'function' && typeof dispose === 'function') {
    ctx.on('dispose', dispose)
  }
}
