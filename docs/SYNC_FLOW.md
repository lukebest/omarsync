# 同步流程（v2.1.0 事务与安全设计）

核心思想：**用 track 模式做点对点配置同步；推之前先看真实 diff 再存并先验发 `dotfiles`；拉之后先审阅再按签名 `miseHead` 确定性恢复；本机永远保留决定权。**

```
                ┌─────────────────────────────┐
                │  私有 GitHub（一个仓库）       │
                │  omarchy-config  main 分支     │  包清单/插件快照/hooks/主题/miseHead
                │  同一仓库的 dotfiles 分支      │  文件本体(track 模式,原地跟踪)
                └───────┬─────────────┬───────┘
                        │             │
              ┌─────────┴──┐     ┌────┴─────────┐
              │  电脑 A     │     │   电脑 B      │
              │ scope 本机  │     │  scope 本机   │  ← 各管各的,互不可改
              │ skip 本机   │     │  skip 本机    │
              └────────────┘     └──────────────┘
```

## 推（push）——先审阅 diff，再先发 `dotfiles` 后签推 `main`

```
本机文件/系统改动
   │
   ▼
omarsync push [--yes]
   ├─ 1. reconcile：track 集合对齐【本机 scope】（只调 1 次 pathsSnapshot）
   ├─ 2. 采集真实 diff（在 mise dot save 之前！）：
   │        a. mise dot history diff --patch（未保存修改）
   │        b. git diff origin/setup..HEAD -- home（已保存未推送改动）
   │        c. 预采集元数据 diff（包清单/插件/主题/hooks）
   ├─ 3. 手动 push 打开编辑器审阅并按 y 确认（--yes 自动推送不弹编辑器）
   ├─ 4. mise dot save → 获得 localCommit 与 tree.snapshot (miseHead)
   ├─ 5. ★ 先发布 dotfiles 分支并硬校验：
   │        ├─ 若远端尚无 dotfiles 分支 → 自动从本地历史 push 创建并连接
   │        ├─ mise dot sync（处理 allow-plaintext-history）
   │        ├─ 核验 mise dot status -J 无 conflicts 且无 last_error
   │        └─ 核验 refs/remotes/origin/setup 确实包含 localCommit / miseHead
   │           （分叉或失败 → 立刻中止，绝不往 main 写幽灵 miseHead！）
   ├─ 6. 写入 omarsync.json(miseHead) → 提交元数据 → fetch origin/main
   │     → 验签 requireTrustedRemoteTip → 必要时 rebase & discardRemoteScope
   │     → signReviewedTip → git push origin main
   └─ 7. assumeLockHeld=true 刷新 status.json（避免锁自检误报 running: true）
```

## 拉（pull）与 应用（apply）——按签名 `miseHead` 确定性恢复

```
omarsync pull            ← 只抓取,一个字节都不写进活配置
   ├─ fetch 元数据仓库
   ├─ 远程提交不是可信签名 → 拒绝检出(和 push 同一道门)
   └─ 可信才 detach 钉住,并 mise dot sync --fetch-only

omarsync apply [--commit <40位sha>]
   ├─ 1. 签名校验（trusted-keys）
   │       ├─ 可信签名 → 全量恢复（含主题/包/插件/hooks/用户服务）
   │       ├─ 首次未登记任何密钥 → 已签名则 TOFU 信任并完整应用;未签名只恢复惰性数据
   │       ├─ 另一台机器新密钥签名（交互终端）→ [t] 信任并完整应用 / [c] 仅惰性数据 / [n] 取消
   │       └─ 非交互未信任或未签名 → 拒绝（或 --force / --no-exec 只写惰性数据,不写编辑器/shell 启动代码,且不重载桌面）
   ├─ 2. ★ 审阅（必须看到更改）
   │       a. 自上次应用以来的元数据 log + diff（写入 pending-apply.diff）
   │       b. 基于 signedMiseHead 的真实文件差异预览（写入 pending-apply.diff 并打开编辑器）
   ├─ 3. ★ 本机决定：手动输 y 才继续；非终端一律拒绝
   ├─ 4. 备份现有文件（任一 rsync 失败则立刻中止,不改活文件）→ 按 signedMiseHead 恢复（绝不应用未校验尖端）：
   │       签名者未受信任或 --no-exec 时不走 mise pull/rollback,只按白名单写入惰性数据(排除 nvim/vim/emacs 与 shell rc),且不重载桌面。
   │       预览阶段只 fetch;远端没有 dotfiles 分支时不推送,创建分支只发生在确认后的 push。
   │       ├─ 路径 A（快路径）：origin/setup^{tree} === signedMiseHead
   │       │     → 先把本地 unsaved 存为保护检查点，再 mise dot pull --take-remote-all
   │       ├─ 路径 B（本地历史）：targetCommit 在 HEAD 祖先链上
   │       │     → mise dot rollback --to commit:<targetCommit> --all -y
   │       └─ 路径 C（隔离精确提取）：远端已领先或被篡改导致树不匹配
   │             → 直接从已校验 git tree 按本机 scope + 路径安全门（含 realpath 越界检查）
   │                原子提取写入 $HOME，再 mise dot save 同步本地历史基线
   ├─ 5. 可信签名才做主题/壁纸、桌面重载、插件、用户服务与 hooks;缺失包仍按 --no-packages 开关处理
   └─ 6. 核心文件恢复成功即写 applied 印章 + assumeLockHeld=true 刷新 status.json
```

## 只读 `status` 与冲突解决

- `omarsync status [--json] [--local]` **彻底只读**：不再执行 `mise.save()`，直接读取 `mise dot status -J`（`unsaved` / `conflicts` / `pending_applications`）与本地历史未推计数，并严格过滤 `.mise-history/`。
- 两台机器改了同一文件导致分叉时，`omarsync conflicts` 列出冲突文件并提供交互选择（编辑器打开 / `--take-remote-all` / `--keep-local-all`）。
