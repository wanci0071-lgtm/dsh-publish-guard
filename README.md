# dsh-publish-guard

把 [publish-guard](https://github.com/wanci0071-lgtm/dsh-tools) 的扫描能力包成 DSH 工具：
对话里直接做"提交前检查"，不用切终端。

> 中文说明见本文件；English summary at the bottom.

## 它给你什么

新增一个工具 `publish_guard_scan`：

- 扫目录 / 只扫 git 暂存区 / 连历史一起扫
- 命中两类东西：**凭据**（API key、私钥、token —— 由 gitleaks 负责）和**身份**（用户目录路径、内网 IP、邮箱、身份证/手机号形状、你配置的姓名或主机名）
- 输出**打码**，不会把密钥原样打印出来

## 安装（本地）

```bash
# 1) 把本目录链接进 DSH profile
cd %USERPROFILE%\.dsh\profiles\desktop
pnpm add file: E:/path/to/dsh-publish-guard

# 2) 在 profile 的 package.json 里把 bundle 名加进 dsh.profile.bundles
#    "dsh-publish-guard"

# 3) 在 profile 的 cordis.patch.yml 里指向 CLI 入口
#    - id: publish-guard
#      name: 'dsh-publish-guard'
#      config:
#        cliPath: E:\path\to\dsh-tools\bin\publish-guard.mjs

# 4) 重启 DSH
```

## 配置

| 键 | 含义 |
|---|---|
| `cliPath` | publish-guard CLI 入口（`bin/publish-guard.mjs`）；也可用环境变量 `DSH_PUBLISH_GUARD_CLI` |
| `timeoutMs` | 单次扫描超时，默认 120000 |

## 设计

插件本身**不含扫描逻辑**：它调用本机的 `publish-guard scan --json`，规则和配置只有一份实现。
这样 CLI 能独立用、能进 CI，插件只是宿主里的一层薄壳。

## 依赖

- Node 18+
- 本机有 `publish-guard` CLI（[dsh-tools](https://github.com/wanci0071-lgtm/dsh-tools)）
- 可选：`gitleaks`（`winget install Gitleaks.Gitleaks`），没有时只跑身份规则

## License

MIT

---

**English**: a thin DSH plugin that registers `publish_guard_scan`. It shells out to the
local `publish-guard` CLI (`scan --json`), so scanning logic and rules live in exactly one
place. Output is masked. Configure `cliPath` (or `DSH_PUBLISH_GUARD_CLI`) to point at the CLI.
