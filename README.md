# dsh-commit-guard

提交/发布前的安全检查，做成 DSH 工具：对话里直接扫，不用切终端。

> 与 npm 上的 `dsh-publish-guard` 不同：那个检查的是 **npm 包里带了什么**（source map、调试残留）。
> 这个检查的是 **这次提交里有没有你这个人**——真实姓名、主机名、用户目录路径、内网 IP、邮箱、证件号形状，
> 以及 API key / 私钥。两者互补，不冲突。

## 它做什么

新增工具 `commit_guard_scan`：

| 参数 | 作用 |
|---|---|
| `path` | 扫哪个目录，默认当前工作目录 |
| `staged` | 只扫 `git add` 过的（等于"这次提交会不会漏"） |
| `history` | 连 git 历史一起扫（找旧提交里的泄漏） |
| `configPath` | 指定 `guard.config.json` |
| `noGitleaks` | 只跑身份规则，跳过密钥扫描 |

两个来源：

1. **凭据**：交给 [gitleaks](https://github.com/gitleaks/gitleaks)（本机没装也能跑，只是少这一类）
2. **身份**：用户目录路径、内网 IP、邮箱、中国身份证/手机号形状、以及你在 `guard.config.json` 里列出的字符串（姓名、主机名、机场域名…）

输出**打码**，不会把密钥原样打印。会自动跳过 `.gitignore` 里的文件——构建产物不是"即将发布的东西"。

## 安装

```bash
# 装进 profile
cd %USERPROFILE%\.dsh\profiles\desktop
pnpm add @wanci0071-lgtm/dsh-commit-guard

# 然后在 profile 的 package.json 里把包名加进 dsh.profile.bundles
# 重启 DSH
```

也可以在 DSH 的插件市场里一键装。

## 配置（可选）

项目根目录放 `guard.config.json`（**记得 gitignore**）：

```json
{
  "literalTerms": ["your-real-name", "your-hostname", "your-proxy-domain"],
  "allow": ["test/fixtures/**"],
  "respectGitignore": true,
  "gitleaks": { "enabled": true },
  "failOn": "any"
}
```

| 字段 | 含义 |
|---|---|
| `literalTerms` | 绝对不能公开的字符串（姓名、主机名、家庭 IP、订阅域名） |
| `allow` | 豁免规则的 glob 路径（测试样例、文档示例） |
| `respectGitignore` | 跳过 gitignore 的文件，默认 `true` |
| `gitleaks.enabled` | 设 `false` 只跑身份规则 |
| `failOn` | `any`（默认）或 `high` |

## 扫描核心从哪来

`vendor/core` 是 [dsh-tools](https://github.com/wanci0071-lgtm/dsh-tools) 里 publish-guard 的扫描核心，
由 `scripts/sync-core.mjs` 同步过来。这样插件单包安装、不依赖 PATH、不需要第二个 npm 包；
规则只有一份实现。

```bash
node scripts/sync-core.mjs ../dsh-tools/src   # 改完核心后同步并提交
```

## License

MIT
