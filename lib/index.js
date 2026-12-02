/**
 * dsh-publish-guard —— 把 publish-guard 的扫描能力注册成一个 DSH 工具。
 *
 * 插件本体不含扫描逻辑：它调用本机的 publish-guard CLI（`scan --json`），
 * 这样规则、配置、CLI 行为只有一份实现，插件只是宿主里的一层壳。
 *
 * 配置（cordis.patch.yml 的 config）：
 *   cliPath    publish-guard CLI 入口路径，缺省时从 DSH_PUBLISH_GUARD_CLI 读取
 *   timeoutMs  单次扫描超时，默认 120000
 *
 * @module dsh-publish-guard
 */
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

export const name = 'publish-guard'

/** 只需要工具注册表；扫描走子进程，不依赖宿主沙箱服务。 */
export const inject = ['tools']

const DEFAULT_TIMEOUT = 120000

function currentCwd(exec) {
  return exec?.agent?.session?.header?.cwd || process.cwd()
}

function resolveCli(config) {
  const candidates = [config?.cliPath, process.env.DSH_PUBLISH_GUARD_CLI].filter(
    (value) => typeof value === 'string' && value.trim() !== '',
  )
  for (const candidate of candidates) {
    const path = resolve(candidate)
    if (existsSync(path)) return path
  }
  return null
}

function runScan(cli, cliArgs, cwd, timeoutMs) {
  return new Promise((resolvePromise) => {
    execFile(
      process.execPath,
      [cli, 'scan', '--json', ...cliArgs],
      { cwd, timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        resolvePromise({ error, stdout: stdout ?? '', stderr: stderr ?? '' })
      },
    )
  })
}

/** 把 CLI 的 JSON 输出收敛成工具返回值；解析失败时回退成可读错误。 */
function interpret({ error, stdout, stderr }, target) {
  const exitCode = typeof error?.code === 'number' ? error.code : error ? 2 : 0
  let payload = null
  const text = stdout.trim()
  if (text.startsWith('{')) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = null
    }
  }
  if (!payload) {
    return {
      ok: false,
      target,
      exitCode,
      error: (stderr || error?.message || 'publish-guard 没有返回可解析的结果').trim(),
      findings: [],
      counts: { high: 0, medium: 0, low: 0 },
    }
  }
  const findings = Array.isArray(payload.findings) ? payload.findings : []
  return {
    ok: findings.length === 0,
    target,
    exitCode,
    scanned: payload.scanned ?? 0,
    counts: payload.counts ?? { high: 0, medium: 0, low: 0 },
    gitleaks: payload.gitleaks ?? null,
    findings: findings.map((f) => ({
      file: f.file,
      line: f.line,
      severity: f.severity,
      rule: f.rule,
      match: f.masked ?? '[redacted]',
    })),
  }
}

const parameters = {
  type: 'object',
  properties: {
    path: {
      type: 'string',
      description: '要扫描的目录，默认当前工作目录。',
    },
    staged: {
      type: 'boolean',
      description: '只扫描 git 已暂存的文件（相当于提交前的检查）。',
    },
    history: {
      type: 'boolean',
      description: '连同 git 历史一起扫描，较慢但能发现旧提交里的泄漏。',
    },
    configPath: {
      type: 'string',
      description: '指定 guard.config.json 路径；缺省时用仓库根目录下的。',
    },
    noGitleaks: {
      type: 'boolean',
      description: '跳过 gitleaks，只跑身份/隐私规则。',
    },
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
      exitCode: { type: 'integer' },
      scanned: { type: 'integer' },
      counts: { type: 'object', additionalProperties: true },
      findings: { type: 'array', items: { type: 'object', additionalProperties: true } },
    },
  },
  render: (_args, value) => {
    const lines = []
    if (value.error) {
      lines.push(`publish-guard 执行失败：${value.error}`)
      return [{ type: 'text', text: lines.join('\n') }]
    }
    const gl = value.gitleaks?.available ? `gitleaks ${value.gitleaks.version}` : '未安装 gitleaks（跳过密钥扫描）'
    lines.push(`publish-guard · ${value.target} · ${value.scanned} 个文件 · ${gl}`)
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
 * 插件入口：解析配置并注册 publish_guard_scan。
 * @param ctx - 宿主上下文，至少提供 tools.register。
 * @param config - { cliPath?, timeoutMs? }
 */
export function apply(ctx, config) {
  const cfg = { timeoutMs: DEFAULT_TIMEOUT, ...(config ?? {}) }
  const timeoutMs = Number.isFinite(cfg.timeoutMs) ? Math.max(1000, cfg.timeoutMs) : DEFAULT_TIMEOUT

  const definition = {
    name: 'publish_guard_scan',
    description:
      '发布前安全检查：扫描目录或 git 暂存区，找出 API key/私钥等凭据，以及能识别出你的信息' +
      '（用户目录路径、内网 IP、邮箱、身份证/手机号形状、你配置的姓名或主机名等）。' +
      '返回按严重度排序的命中列表，输出已打码。提交或 push 前建议先跑一次。',
    parameters,
    output,
    timeoutMs,
    async execute(rawArgs, exec) {
      const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {}
      const cli = resolveCli(cfg)
      if (!cli) {
        throw new Error(
          'publish-guard CLI 没有找到。请在 profile 的 cordis.patch.yml 里给 publish-guard 行配置 cliPath，' +
            '或者设置环境变量 DSH_PUBLISH_GUARD_CLI 指向 publish-guard.mjs。',
        )
      }
      const cwd = currentCwd(exec)
      const target = args.path ? resolve(cwd, String(args.path)) : cwd
      const cliArgs = [target]
      if (args.staged === true) cliArgs.push('--staged')
      if (args.history === true) cliArgs.push('--history')
      if (args.noGitleaks === true) cliArgs.push('--no-gitleaks')
      if (typeof args.configPath === 'string' && args.configPath.trim() !== '') {
        cliArgs.push('--config', resolve(cwd, args.configPath))
      }
      const raw = await runScan(cli, cliArgs, cwd, timeoutMs)
      return interpret(raw, target)
    },
  }

  const dispose = ctx.tools.register(definition)
  if (typeof ctx.on === 'function' && typeof dispose === 'function') {
    ctx.on('dispose', dispose)
  }
}
