# Omarsync CLI 技术栈与架构（v2.1.0）

目标：全 ESM TypeScript CLI，结合轻量 [Visulima 生态](https://visulima.com/llms.txt) 工具包与 Node.js ≥ 22 原生并发能力；文件同步内核由 **mise dot** 承担，QML 面板严格遵循 Omarchy `qs.Ui` 与 `Commons.Translations` 规范。

## 运行时与打包

| 组件 | 选型 | 说明 |
|---|---|---|
| 运行时 | `/usr/bin/node` ≥ 22 | 由 `bin/omarsync` 清洗环境变量后从系统不可写目录启动 |
| 包管理 & 开发 | `bun` | 开发与类型检查使用 `bun run dev` / `bun run typecheck` |
| 打包 | `@visulima/packem` + `esbuild` | 输出**单一 ESM 文件** `cli/dist/index.js`（~160 KiB，远低于插件市场 512 KiB 限制） |
| 命令行解析 | `@visulima/command-line-args` | 驱动自研极薄 `core/cli.ts` 命令路由器（冷启动 ~80ms） |
| 终端着色 | `@visulima/colorize` | 驱动 `core/log.ts` 分级彩色输出与 `last.log` 自动滚动截断（上限 512 KiB） |

## 架构分层（`cli/src/`）

```
cli/src/
  index.ts                 # createCli 入口（12 个子命令注册）
  core/
    cli.ts                 # 基于 @visulima/command-line-args 的 ESM 路由器
    exec.ts                # 可信目录工具缓存 + spawn/captureAsync 并发原语
    log.ts                 # @visulima/colorize 日志 + last.log 滚动截断
    cache.ts               # mtime-keyed 原子 JSON 缓存（pacman 清单缓存）
  lib/
    dotfiles-sync.ts       # 跨机同步引擎（首推建分支、发布硬核验、三路径安全恢复）
    mise.ts                # mise dot 只读状态/历史/同步封装
    trust.ts               # SSH 签名链、node:crypto 指纹、多机交互信任
    meta.ts                # 内存级元数据脏检查（零 mktemp/rsync/diff 外部进程）
    packages.ts            # pacman mtime 缓存并发导出 + 单次 pacman -Qq 批量安装检测
    plugins.ts             # 插件导出、目录确定性哈希校验与克隆安装
    scope.ts               # scope 解析、安全路径校验、隔离树匹配过滤
    apply.ts               # apply 编排与审阅预览
    gh.ts / git.ts / hooks.ts / omarchy.ts / paths.ts / proxy.ts / editor.ts / util.ts
  commands/                # status / sync / push / apply / pull / init / setup / conflicts / doctor / login / migrate
```

## 性能优化机制

1. **包体积与冷启动瘦身**：移除 `@visulima/cerebro`、`@visulima/pail`、`@visulima/tabular`、`@visulima/fs` 等重型依赖后，打包体积从 858 KiB（5 个文件）降至 ~160 KiB 单文件，冷启动从 ~166ms 降至 ~80ms。
2. **异步并发与网络 RTT 合并**：
   - `status` 4 路 `Promise.all` 并发：`gh auth status` 本地用户名解析（消除远程 `gh api user` RTT）、`mise dot status -J`、单次 `git fetch --no-tags` + `--left-right --count`、内存级 `mirrorDirtyDetailAsync`。
   - 新增 `omarsync status --local --json` 零网络秒级模式（~220ms），供面板展开时即时刷新本地改动。
3. **缓存与批量查询**：
   - `/var/lib/pacman/local` + `sync` 的 `mtimeNs` 缓存（命中时跳过 `pacman -Qqen`/`-Qqem` 约 700ms 开销）；
   - `apply` 包存在性检查从逐包 `pacman -Q`（~5s）改为单次 `pacman -Qq`（~18ms）；
   - Flatpak 列表单次 `--columns=application,origin,branch,commit` 消除 N 次 `flatpak info`；
   - SSH 公钥指纹改为 Node `node:crypto` 直接计算（消除 `mktemp` + `ssh-keygen -lf`）。
