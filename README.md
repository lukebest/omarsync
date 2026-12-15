# Omarsync (v2.1.2)

把一台 [Omarchy](https://omarchy.org) 机器的整体环境同步到私有 GitHub 仓库,并在另一台机器上安全可靠地恢复。状态栏图标可以 push 和 apply;同样的功能在终端里都有对应命令——**面板按钮的名字就是 CLI 子命令**(`setup` / `push` / `apply` / `conflicts` / `doctor` / `sync`)。

文件同步由 **[mise dot](https://mise.jdx.dev)** 负责:Omarsync 用 `mise dot track` 跟踪配置目录(文件留在原地,不做符号链接),保存历史检查点,并发布到同一个私有仓库的 `dotfiles` 分支。mise 做不了的事——软件包清单、钉住 commit 的 Flatpak、shell 插件、post-apply 钩子、信任/签名门槛——都放在该仓库 `main` 分支的签名提交里。

只用一个私有仓库 `<github用户名>/omarchy-config`:

- `main` — 签名元数据:软件包清单、`plugins.json`、本地插件快照、钩子、当前主题/壁纸,以及 `omarsync.json`(记录 push 时的 mise 历史树哈希 `miseHead`)。
- `dotfiles` — mise 自己的文件历史。这条分支不和 `main` 合并。

Omarsync 会记录:

- `~/.config/omarsync/scope` 里列出的目录(默认包括 `~/.config/omarchy`、`~/.config/hypr`,以及存在的终端/Neovim/btop/lazygit 配置),由 mise 原地跟踪
- 当前主题名和壁纸
- 显式安装的官方/AUR 软件包,以及钉住安装时 commit 的用户 Flatpak 应用。没有下载地址的 remote 会被记录并跳过
- 第三方 shell 插件。有 https 远端的插件按 commit 记录、恢复时按该 commit 克隆;没有远端的插件整体复制进快照。Omarsync 自己不复制。插件永远不经 mise 跟踪——可执行代码只走签名元数据通道
- `~/.config/omarsync-hooks/post-apply.d` 里的 post-apply 钩子

## v2.1.2

未受信任的 apply(以及 `--no-exec` / `--force` / `[c]`)只写已知惰性数据。Neovim、Vim、Emacs、Kakoune 和 shell 启动文件(`.bashrc`、`.zshrc`、fish、nushell 等)不会被写入,白名单目录里的 `.lua` / `.vim` / `.sh` 等脚本扩展名同样跳过。可信签名仍恢复完整文件树。

## v2.1.1

插件市场安全复查的三处修复:签名者未受信任或 `--no-exec` 时只恢复非可执行数据且不重载桌面;apply 预览只抓取 `dotfiles`,创建分支留到确认后的 push;任一 scope 文件的 rsync 备份失败则在改动活文件之前中止。

## v2.1.0 核心改进

- **跨机 `push` → `apply` 事务可靠性修复**:
  - `push` 先把当前改动保存并推送到 `dotfiles` 分支(空仓库首次推送自动创建 `dotfiles` 分支),核验远端无冲突且确已收到 `miseHead` 后,再签名提交并推送 `main`——彻底杜绝远端缺少 `miseHead` 的幽灵提交。
  - `apply` 按签名提交的 `miseHead` 走三路径安全恢复:远端树匹配时自动保存本地保护检查点后执行 `mise dot pull --take-remote-all`;已在本地历史链上时走 `mise dot rollback`;远端被后续提交领先或篡改时从已校验树按本机 `scope` 隔离原子提取,绝不应用未校验的可变 `dotfiles` 尖端。
  - `status` 完全只读,不再触发 `mise dot save` 污染检查点或使红箭头状态丢失;修复同进程持锁刷新导致 `status.json` 写出 `running: true` 的问题。
  - 交互终端遇到另一台机器新密钥签名时,支持 `[t] 信任并完整应用 / [c] 仅非可执行数据 / [n] 取消`,不再把第二台机器卡死。
- **性能提升 2× ~ 6×**:
  - CLI 精简为单个 ESM 产物(`cli/dist/index.js`,~160 KiB),冷启动耗时减半;
  - `status` 4 路并发(`gh auth status` 本地解析、`mise status -J`、单次 `git fetch` + `--left-right --count`、内存级脏检查 + `/var/lib/pacman` mtime 缓存),本地刷新 `status --local --json` ~220ms;
  - `apply` 包检查改为单次 `pacman -Qq` 内存求差(225 个包检查从 ~5s 降至 ~18ms)。
- **原生风格面板 GUI 升级**:
  - `PanelHero` + 状态摘要卡 + 异常/冲突告警条 + 情景主动作 + 内联改动文件可点击预览 + 2×3 诊断与工具网格;
  - 打开面板即自动执行秒级 `status --local --json` 刷新本地改动;接入标准 `i18n/{en,zh}.json` 跟随系统语言热切换并支持面板语言覆盖。

## 安装

```sh
omarchy plugin add https://github.com/lukebest/omarsync.git --enable
```

Omarchy 插件系统不会把插件的 `bin/` 加入 PATH,所以 CLI 会自己装一个 shim:wrapper 第一次运行时创建 `~/.local/bin/omarsync`,该目录在 Omarchy 里本就在 PATH 上。已存在且不是 Omarsync 创建的同名文件不会被覆盖。

依赖:`git`、`rsync`、系统的 `node`(≥22)和 `mise`(`/usr/bin/node`、`/usr/bin/mise`),以及 `/usr/bin/gh`。只装在用户目录里的副本会被忽略。CLI 是 TypeScript 编写并打包为单个 ESM 文件(`cli/dist/index.js`),安装即用,无需本地构建。缺依赖可运行:

```sh
omarchy pkg add nodejs mise github-cli
```

## 第一次同步

1. 点状态栏云图标,点 **初始化配置 (setup)**(对应 `omarsync setup`)。它会装缺失的依赖、登录 GitHub、创建私有仓库 `omarchy-config`,并连接 `omarchy-config` 的 `main` 与 `dotfiles` 双分支。
2. 点 **推送本地改动 (push)**(对应 `omarsync push`)。会弹出浮动终端:展示这次要发布的元数据 diff 与真实文件 diff(`mise dot history diff` + 未推送提交),**按 y 确认才上传**。先确保 `dotfiles` 分支落盘成功,再签名提交并推送 `main`。自动 push 定时器使用 `push --yes`,不弹终端也不弹编辑器。

命令结束后状态栏立即自动刷新,不需要手动再次扫描。打开面板时会秒级扫描本地改动(不阻塞网络)。

在另一台机器上:装插件 → 点 **setup**(`init` 仅连接与抓取历史,远端没有 `dotfiles` 分支时也不会推送创建)→ 点 **apply**。apply 会先展示自上次应用以来的元数据 diff 与待恢复文件计划、询问后才写入。带可信签名的提交可恢复主题、安装缺失软件包与插件、恢复可执行桌面配置并重载、恢复 `~/.config/omarchy/hooks`、启动用户服务并执行 post-apply 钩子;多机新密钥首次交互确认 `[t]` 即可加入信任。未签名的首次 apply、`--no-exec` 和 `[c]` 只恢复已知惰性数据(不写 Neovim 等编辑器启动代码、shell rc,也不重载桌面)。

apply 覆盖任何文件之前,会把现有文件复制到 `~/.local/state/omarsync/backup/<时间戳>/`,保留最近 5 份。任一 scope 路径的 rsync 备份失败都会停在写入之前。此外 `mise dot pull` 也会留保护检查点,支持撤销。

新机器的详细步骤与排查方法见 [docs/NEW_MACHINE.md](docs/NEW_MACHINE.md)。

## 签名与 trust-key

push 时用哪把密钥签名,取决于本机情况:

- `~/.ssh/id_ed25519` 存在且无密码 → 用它,公钥是 `~/.ssh/id_ed25519.pub`
- 否则 → 自动创建 `~/.config/omarsync/signing_key`,公钥是 `~/.config/omarsync/signing_key.pub`

push 时终端会打印使用的密钥路径。新机器首次或遇到新机器密钥 apply 时,终端会展示密钥指纹并询问是否信任 (`[t/c/n]`)。如需手动预信任,把 `.pub` 文件拷到新机器后运行:

```sh
omarsync trust-key --pubkey ~/.config/omarsync/signing_key.pub
```

## 状态栏与面板

- 左键打开面板(自动触发毫秒级本地改动扫描)。
- 中键 push(弹终端,看完 diff 按 y 确认)。
- 右键立即联网检查远程更新。

| 图标 | 含义 |
| --- | --- |
| 变暗的云 | 还没登录,或还没有仓库。先点 **setup**。 |
| 普通的云 | 一切已同步。 |
| 红色上箭头 | 这台机器有改动,需要 push。 |
| 红色下箭头 | 远程有新提交(或新机首次快照就绪),需要 apply。 |
| 红色叹号 | 上次命令失败或存在同步冲突,**环境体检** / **同步冲突** 可直接定位修复。 |
| 转动 | 正在扫描或推送。 |

## 命令行

```sh
omarsync sync               # 智能同步向导(自动识别 setup / 冲突 / apply / push,保留确认门)
omarsync status [--json] [--local]
omarsync doctor             # 依赖、签名密钥、trusted-keys、dotfiles 分支与冲突体检
omarsync setup              # 一键引导:依赖、登录、init
omarsync init [--repo owner/name]
omarsync login
omarsync push [--yes] [--notify]
omarsync pull               # 只抓取并钉住可信远程提交,不写活文件
omarsync apply [--commit <40位sha>] [--no-packages] [--no-exec] [--force] [--trust-signer]
omarsync conflicts          # 列出冲突并提供交互解决(编辑器打开 / 采用远程 / 保留本机)
omarsync trust-key --pubkey <公钥> [--privkey <私钥>]
omarsync migrate
omarsync scope-path
```

桌面通知由 `OMARSYNC_NOTIFY=1` 或 `--notify` 开启,面板上的通知开关控制这个行为。

## 同步哪些文件

上传哪些文件只由本机的 `~/.config/omarsync/scope` 决定,可从面板直接打开编辑。同步仓库里的同名 scope 文件会被忽略(包括 `git pull` 之后),push 时会把它从快照里移除。每台机器各管各的 scope;远程改动无法让本机开始上传新路径。

```
.config/omarchy | plugins/,*.bak.*,*-bak.*,*.mp4,*.mkv,*.webm,*.mov,*.avi,*.m4v
.config/hypr | *.bak.*,*-bak.*,monitors.lua,input.lua,envs.lua
.config/nvim
.config/btop
.config/lazygit
.config/autostart
.config/qingjian
.config/fcitx5
.local/bin | agent,cursor,cursor-agent
.local/share/applications | mimeinfo.cache
.local/share/icons/hicolor | icon-theme.cache
```

路径相对于 `$HOME`。`|` 后面是逗号分隔的排除模式,会转换为 mise 的排除 glob。`~/.config/omarchy/plugins` 永远不由 mise 跟踪,插件只通过签名快照同步;任何 scope 路径下的 `.env`、`.ssh`、`.config/gh`、`.config/mise`、密钥文件与 omarsync 信任目录均被拒绝。

**因机器而异的插件**:把插件 id 一行一个写进本机的 `~/.config/omarsync/plugins-skip`(`#` 为注释,文件永不上传)——名单里的插件既不导出,也不安装。

## 权限

本插件在 Omarchy shell 里以你的用户身份非沙箱运行。自动状态和自动 push 用清空的环境和固定 PATH 启动 CLI。会话代理只在名字是 `http_proxy`、`https_proxy`、`all_proxy` 或 `no_proxy`(或对应的大写形式),且值是普通的 `http`、`https`、`socks5`、`socks5h` 或 `socks4` URL 时才会保留,只传给 `git`、`gh`、`mise` 和 post-apply 钩子。CLI 是 TypeScript([Visulima](https://visulima.com) 生态)编写的 ESM 包,打包成单一 `cli/dist/index.js`,由系统 `/usr/bin/node`(≥22)运行。

`OMARSYNC_ORIGIN` 和 `OMARSYNC_DOT_ORIGIN` 可以把 git 和 mise 指向非 GitHub 远端,供本地开发和测试使用。

## 卸载

```sh
omarchy plugin remove io.github.lukebest.omarsync
```

卸载插件不会删除 `~/.local/state/omarsync`、mise 跟踪配置或 GitHub 仓库。

## 开发

```sh
scripts/dev-install.sh   # 打包 CLI,复制到插件目录并重载 shell
omarchy plugin enable io.github.lukebest.omarsync
scripts/self-test.sh     # 27 项端到端、签名安全门与性能回归测试
```

CLI 开发:`cd cli && bun install` 后,`bun run dev -- <args>` 直接跑源码,`bun run typecheck` 做类型检查,`bun run build` 打包并校验单文件大小上限(< 512 KiB)。技术栈与同步流程见 [docs/TECH_STACK.md](docs/TECH_STACK.md) 与 [docs/SYNC_FLOW.md](docs/SYNC_FLOW.md)。
