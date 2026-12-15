# 新电脑同步指南（v2.1.0）

把一台 Omarchy 机器的完整环境搬到另一台新电脑的详细步骤与排查方法。

## 同步内容总览

Omarsync 使用**一个私有 GitHub 仓库** `<用户名>/omarchy-config`，数据走两条分支：

| 分支 | 内容 | 通道 |
|---|---|---|
| `dotfiles` | scope 里列出的所有配置文件（hypr、nvim、终端、omarchy 主题等） | mise dot |
| `main` | 软件包清单、`plugins.json`、本地插件快照、钩子、当前主题/壁纸 | 带签名的元数据提交 |

恢复时会自动处理：

- **配置文件**：按 `~/.config/omarsync/scope` 的条目，围绕签名提交记录的 `miseHead` 确定性恢复
- **官方/AUR 软件包**：单次比对快速安装缺失的显式安装包
- **Flatpak 应用**：按钉住的 commit 安装
- **shell 插件**：按 `plugins.json` 里钉死的 commit 克隆、校验、安装、按原状态启用
- **主题与壁纸**：恢复 apply 时记录的主题和壁纸
- **post-apply 钩子**：`~/.config/omarsync-hooks/post-apply.d` 里的脚本

> 插件、钩子、可执行桌面配置（Hyprland、自启动、用户服务、`.desktop`、`~/.local/bin`）、编辑器与 shell 启动代码（Neovim、Vim、Emacs、`.bashrc` / `.zshrc` 等）和桌面重载只在**提交带可信签名**（或你在终端明确信任该签名者）时才会恢复。
> 未签名的首次 apply 和 `--no-exec` 只写已知惰性数据（终端配色、btop、lazygit、图标、输入法设置等），不重载桌面——这是安全设计，不是故障。

## 新机同步步骤

### 1. 安装插件

```sh
omarchy plugin add https://github.com/lukebest/omarsync.git --enable
```

缺少依赖（`nodejs`、`mise`、`github-cli`）可点击面板上的 **初始化配置 (setup)** 自动安装，或手动运行：

```sh
omarchy pkg add nodejs mise github-cli
```

### 2. setup（初始化）

点击面板上的云图标 → **初始化配置 (setup)**（或终端执行 `omarsync setup`）。它会：

- 安装缺失依赖并登录 GitHub（`gh auth login`）
- 连接（或创建）私有仓库 `omarchy-config`
- 钉住 `main` 最新提交并将 `mise dot` 连接到 `dotfiles` 分支（**只抓取历史，不会在未审阅前直接覆盖本机文件**）

### 3. apply（审阅并应用快照）

初始化完成后，状态栏云图标会变为红色下箭头，面板显示 **应用远程快照 (apply)**（也可在终端直接运行 `omarsync apply` 或 `omarsync sync`）：

1. 弹出浮动终端，先展示自上次应用以来的元数据 diff 与待恢复文件计划，并用编辑器打开 `pending-apply.diff`
2. 如果这是新机器第一次遇到推流机器的签名密钥（或之后遇到另一台电脑的新签名密钥），终端会显示指纹并提示：
   - `[t]` **信任该密钥并完整应用**（加入 `~/.config/omarsync/trusted-keys`）
   - `[c]` **仅应用惰性数据**（跳过编辑器/shell 启动代码、可执行桌面配置、桌面重载、插件、钩子、主题切换与用户服务）
   - `[n]` **取消**
3. **必须输入 y** 才真正写入；无终端的非交互环境一律拒绝
4. 写入前自动把现有文件备份到 `~/.local/state/omarsync/backup/<时间戳>/`（保留最近 5 份），并在有未保存本地改动时先存入 mise 保护检查点

## 日常多机双向同步

- 两台机器均可正常改配置、点 **push**、并在另一台点 **apply**（或终端运行智能向导 `omarsync sync`）。
- 新机器第一次 `push` 时，如果遇到另一台机器尚未信任这台新机器的 SSH 签名密钥，另一台机器点击 `apply` 后终端会弹出 `[t/c/n]` 选择，输入 `t` 信任一次即可。
- 两台机器同时改了同一个文件导致冲突时，`push` 会在推 `main` 前主动拦截并报错，面板会变为红色警告图标并出现 **解决同步冲突** 按钮（等价于 `omarsync conflicts`），可选择在编辑器打开、全部采用远程或全部保留本机。

## 快速排查

1. **全面健康检查**：点击面板里的 **环境体检**，或终端运行：
   ```sh
   omarsync doctor
   ```
2. **需要立刻比对远端变化**：右键点击状态栏云图标，或点击面板右上角刷新按钮。
3. **文件被覆盖错了？恢复备份**：
   ```sh
   ls ~/.local/state/omarsync/backup/
   mise dot history
   mise dot undo
   ```
