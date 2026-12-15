import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname } from "node:path";

import { isDir, resolveTool } from "./exec";
import { gitCapture, gitOut } from "./git";
import { log, readTextFile } from "./log";
import * as mise from "./mise";
import { dotBranch, dotOriginUrl } from "./omarchy";
import { paths } from "./paths";
import { readScope, scopeAllowsRel, type ScopeEntry } from "./scope";
import { isFullSha } from "./trust";

// 跨机 dotfiles 同步引擎:
//   - push 侧:用户确认之后才创建缺失的远端 dotfiles 分支 → mise.sync → 硬校验冲突与远端包含 miseHead
//   - apply 侧:预览只抓取,绝不推送;签名者未受信任时只写已知惰性数据

/**
 * 未受信任时可以写回的数据目录(默认 scope 里解析后不会当代码执行的部分)。
 * 不在这张表上的路径一律不写,避免靠不断加长的黑名单漏掉新的启动脚本。
 */
const INERT_DATA_ROOTS = [
    ".config/alacritty",
    ".config/ghostty",
    ".config/kitty",
    ".config/foot",
    ".config/btop",
    ".config/lazygit",
    ".config/qingjian",
    ".config/fcitx5",
    ".local/share/flatpak/overrides",
    ".local/share/icons",
    ".config/omarchy",
] as const;

/**
 * 编辑器或 shell 在下次启动时会解释执行的目录,以及桌面会话会直接跑起来的配置。
 * 这些路径即使落在某个惰性父目录下也不写。
 */
const STARTUP_CODE_ROOTS = [
    ".config/nvim",
    ".config/vim",
    ".vim",
    ".config/emacs",
    ".emacs.d",
    ".emacs",
    ".config/kak",
    ".config/fish",
    ".config/nushell",
    ".config/elvish",
    ".config/xonsh",
    ".config/hypr",
    ".config/autostart",
    ".config/systemd",
    ".local/bin",
    ".local/share/applications",
    ".config/omarchy/hooks",
    ".config/omarchy/bin",
] as const;

/** 文件名本身就会被 shell 或编辑器在启动时 source / 执行。 */
const STARTUP_CODE_BASENAMES = new Set([
    ".bashrc",
    ".bash_profile",
    ".bash_login",
    ".bash_logout",
    ".profile",
    ".zshrc",
    ".zprofile",
    ".zlogin",
    ".zshenv",
    ".zlogout",
    ".kshrc",
    ".mkshrc",
    ".cshrc",
    ".tcshrc",
    ".vimrc",
    ".gvimrc",
    ".exrc",
    ".emacs",
    "init.lua",
    "init.vim",
    "init.el",
    "config.fish",
    "config.nu",
    "env.nu",
    "profile.ps1",
    "hyprland.conf",
    "hyprpaper.conf",
    "hyprlock.conf",
    "hypridle.conf",
    "lazy-lock.json",
]);

/** 解释器会执行的扩展名。惰性目录里夹带的这类文件也不写。 */
const STARTUP_CODE_EXTENSIONS = [
    ".lua",
    ".vim",
    ".el",
    ".elc",
    ".sh",
    ".bash",
    ".zsh",
    ".fish",
    ".nu",
    ".py",
    ".pyw",
    ".js",
    ".mjs",
    ".cjs",
    ".ts",
    ".tsx",
    ".jsx",
    ".rb",
    ".pl",
    ".php",
    ".kak",
    ".ps1",
    ".ksh",
] as const;

const DESKTOP_UNIT_SUFFIXES = [".desktop", ".service", ".socket", ".timer", ".path", ".target", ".mount"] as const;

function pathIsUnder(rel: string, root: string): boolean {
    return rel === root || rel.startsWith(`${root}/`);
}

/**
 * 未受信任 / --no-exec / --force / [c] 时能否写入。
 * 只允许已知惰性数据:普通 100644 文件,位于白名单目录,且不是编辑器、shell 或桌面会在启动时解释的代码。
 */
export function isInertRestoreRel(rel: string, mode?: string): boolean {
    if (mode !== undefined && mode !== "100644") {
        return false;
    }

    if (STARTUP_CODE_ROOTS.some((root) => pathIsUnder(rel, root))) {
        return false;
    }

    const base = rel.split("/").pop() ?? "";
    const lower = base.toLowerCase();

    if (STARTUP_CODE_BASENAMES.has(base) || STARTUP_CODE_BASENAMES.has(lower)) {
        return false;
    }

    if (STARTUP_CODE_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
        return false;
    }

    if (DESKTOP_UNIT_SUFFIXES.some((suffix) => lower.endsWith(suffix))) {
        return false;
    }

    return INERT_DATA_ROOTS.some((root) => pathIsUnder(rel, root));
}

const HOME = homedir();

function resolveGitBin(): string | undefined {
    return resolveTool("git");
}

function repoRemoteHasBranch(url: string, branch: string): boolean {
    return gitCapture(["ls-remote", "--exit-code", "--heads", url, branch]).ok;
}

export interface DotfilesConnectOptions {
    /** 仅在用户已经确认 push 之后才允许向远端创建缺失的 dotfiles 分支 */
    readonly createRemoteBranch?: boolean;
}

/**
 * 连接 mise dot origin。
 * 远端还没有 dotfiles 分支时,预览/抓取直接返回,不会推送本机历史。
 * 只有 createRemoteBranch(确认后的 push)才会用本机 HEAD 创建该分支。
 */
export function ensureDotfilesConnected(options: DotfilesConnectOptions = {}): { ok: boolean; out: string } {
    if (!mise.available()) {
        return { ok: false, out: "mise is not installed" };
    }

    const url = dotOriginUrl();
    const branch = dotBranch();

    if (url === "") {
        return { ok: false, out: "metadata repository is not configured" };
    }

    if (mise.originMatches(url, branch)) {
        return { ok: true, out: "" };
    }

    if (!repoRemoteHasBranch(url, branch)) {
        if (options.createRemoteBranch !== true) {
            return {
                ok: false,
                out: `远程分支 ${branch} 不存在;预览只抓取,创建分支需要确认后的 push`,
            };
        }

        const repo = mise.historyRepo();
        const head = isDir(repo) ? gitOut(["--git-dir", repo, "rev-parse", "--verify", "--quiet", "HEAD"]) : undefined;

        if (!isFullSha(head)) {
            return { ok: false, out: `远程分支 ${branch} 不存在,且本机没有可发布的 mise 历史` };
        }

        log.info(`远程分支 ${branch} 不存在,正在从本机 mise 历史创建`);

        const pushed = gitCapture(["--git-dir", repo, "push", "--quiet", url, `HEAD:refs/heads/${branch}`]);

        if (!pushed.ok) {
            return { ok: false, out: pushed.err || pushed.out || `failed to create ${branch}` };
        }
    }

    return mise.originSet(url, branch);
}

/** 在 mise.save() 之前采集 push 审阅用的真实文件 diff(包含未保存编辑 + 本地已保存未推提交) */
export function readPushFileDiff(): string {
    if (!mise.available()) {
        return "";
    }

    const parts: string[] = [];
    const unsavedPatch = mise.historyDiffPatch();

    if (/\S/.test(unsavedPatch)) {
        parts.push(unsavedPatch.trimEnd());
    }

    const repo = mise.historyRepo();

    if (isDir(repo)) {
        const head = gitOut(["--git-dir", repo, "rev-parse", "--verify", "--quiet", "HEAD"]);
        const remote = gitOut(["--git-dir", repo, "rev-parse", "--verify", "--quiet", "refs/remotes/origin/setup"]);

        if (isFullSha(head) && isFullSha(remote) && head !== remote) {
            const unpushed = gitCapture(["--git-dir", repo, "diff", "--color=never", remote, head, "--", "home"]).out;

            if (/\S/.test(unpushed)) {
                parts.push(unpushed.trimEnd());
            }
        }
    }

    return parts.join("\n\n");
}

export interface PublishDotfilesResult {
    readonly ok: boolean;
    readonly out: string;
    readonly conflicts: readonly string[];
}

/** 发布 dotfiles 历史并在推 main 前硬核验:无冲突 + 远端 setup 引用确实已包含 miseHead */
export function publishDotfiles(localCommit: string | undefined, miseHead: string | undefined): PublishDotfilesResult {
    const conn = ensureDotfilesConnected({ createRemoteBranch: true });

    if (!conn.ok) {
        return { ok: false, out: conn.out, conflicts: [] };
    }

    const res = mise.sync(false);

    if (!res.ok) {
        return { ok: false, out: res.out, conflicts: [] };
    }

    const st = mise.status();
    const conflicts = mise.conflictPaths(st);
    const syncErr = typeof st?.history?.sync?.last_error === "string" ? st.history.sync.last_error : "";

    if (conflicts.length > 0) {
        return {
            ok: false,
            out: `检测到 ${conflicts.length} 个同步冲突: ${conflicts.join(", ")}`,
            conflicts,
        };
    }

    if (syncErr !== "") {
        return { ok: false, out: syncErr, conflicts: [] };
    }

    const repo = mise.historyRepo();
    const branch = dotBranch();

    if (!isDir(repo) || !isFullSha(miseHead)) {
        return { ok: true, out: res.out, conflicts: [] };
    }

    const reached = (): boolean => {
        if (mise.originSetupTree() === miseHead) {
            return true;
        }

        if (isFullSha(localCommit) && mise.isAncestorInHistory(localCommit, "refs/remotes/origin/setup")) {
            return true;
        }

        return false;
    };

    if (!reached()) {
        // 显式 fetch 一次刷新本地远程引用后再次核验
        gitCapture(["--git-dir", repo, "fetch", "--quiet", "origin", `+refs/heads/${branch}:refs/remotes/origin/setup`]);

        if (!reached()) {
            return {
                ok: false,
                out: `远端 ${branch} 分支未收到最新快照 ${miseHead.slice(0, 12)}(可能与远端历史分叉,请先执行 omarsync conflicts 或 omarsync apply)`,
                conflicts: [],
            };
        }
    }

    return { ok: true, out: res.out, conflicts: [] };
}

/** 供 apply 使用:连上 dotfiles 并刷新远端历史,确保能查到目标 miseHead */
export function fetchDotfilesForApply(snapshot: string | undefined): boolean {
    if (!mise.available()) {
        log.warn("mise 未安装;跳过 dotfiles。运行: omarchy pkg add mise");

        return false;
    }

    const conn = ensureDotfilesConnected();

    if (!conn.ok) {
        log.warn(`无法连接 mise dot origin ${dotOriginUrl() || "(未配置)"}`);

        if (conn.out.trim() !== "") {
            log.warn(conn.out);
        }

        return false;
    }

    const fetched = mise.sync(true);

    if (!fetched.ok) {
        log.warn(`mise fetch 失败: ${fetched.out}`);

        return false;
    }

    if (snapshot && !mise.commitForSnapshot(snapshot)) {
        const repo = mise.historyRepo();
        const branch = dotBranch();

        if (isDir(repo)) {
            gitCapture(["--git-dir", repo, "fetch", "--quiet", "origin", `+refs/heads/${branch}:refs/remotes/origin/setup`]);
        }
    }

    return true;
}

/** 为 apply 预览生成真实文件差异说明与 patch(不调用必然报错的跨历史 rollback) */
export function previewDotfilesDiff(snapshot: string): { summary: string; patch: string } {
    const pinned = mise.commitForSnapshot(snapshot);

    if (!pinned) {
        return { summary: "", patch: "" };
    }

    const repo = mise.historyRepo();
    const setupTree = mise.originSetupTree();
    let summary = "";

    if (setupTree === snapshot) {
        summary = mise.pull({ dryRun: true, takeRemoteAll: true }).out;
    } else if (mise.isAncestorInHistory(pinned, "HEAD")) {
        summary = mise.rollbackTo(pinned, true).out;
    } else if (isDir(repo)) {
        summary = gitOut(["--git-dir", repo, "diff", "--stat", "HEAD", pinned, "--", "home"]) ?? "";
    }

    let patch = "";

    if (isDir(repo)) {
        const head = gitOut(["--git-dir", repo, "rev-parse", "--verify", "--quiet", "HEAD"]);

        if (isFullSha(head)) {
            patch = gitCapture(["--git-dir", repo, "diff", "--color=never", head, pinned, "--", "home"]).out;
        }
    }

    return { summary, patch };
}

/** 从已校验的 git commit 的 home/ 子树按本机 scope 原子提取文件到 $HOME */
function extractVerifiedTree(commit: string, entries: readonly ScopeEntry[], withExec: boolean): boolean {
    const repo = mise.historyRepo();
    const gitBin = resolveGitBin();

    if (!gitBin || !isDir(repo)) {
        return false;
    }

    const listed = spawnSync(gitBin, ["--git-dir", repo, "ls-tree", "-r", "-z", commit, "--", "home"], {
        encoding: "buffer",
        maxBuffer: 64 * 1024 * 1024,
    });

    if (listed.status !== 0) {
        log.warn("无法读取已校验快照的文件树");

        return false;
    }

    const records = listed.stdout.toString("utf8").split("\0").filter(Boolean);
    const realHome = realpathSync(HOME);
    let written = 0;
    let skippedExec = 0;

    for (const record of records) {
        const tab = record.indexOf("\t");

        if (tab === -1) {
            continue;
        }

        const header = record.slice(0, tab);
        const treePath = record.slice(tab + 1);
        const [mode, type, oid] = header.split(/\s+/);

        if (type !== "blob" || (mode !== "100644" && mode !== "100755") || !isFullSha(oid)) {
            // 拒绝符号链接(120000)或非 blob 对象
            continue;
        }

        if (!treePath.startsWith("home/")) {
            continue;
        }

        const rel = treePath.slice("home/".length);

        if (!scopeAllowsRel(entries, rel)) {
            continue;
        }

        if (!withExec && !isInertRestoreRel(rel, mode)) {
            skippedExec++;
            continue;
        }

        const blob = spawnSync(gitBin, ["--git-dir", repo, "cat-file", "blob", oid], {
            encoding: "buffer",
            maxBuffer: 64 * 1024 * 1024,
        });

        if (blob.status !== 0) {
            log.warn(`读取快照文件失败: ${rel}`);

            return false;
        }

        const dest = `${HOME}/${rel}`;
        const parent = dirname(dest);

        mkdirSync(parent, { recursive: true });

        const realParent = realpathSync(parent);

        if (realParent !== realHome && !realParent.startsWith(`${realHome}/`)) {
            log.warn(`跳过越界符号链接目录: ${rel}`);
            continue;
        }

        const tmp = `${dest}.omarsync-tmp.${process.pid}`;

        writeFileSync(tmp, blob.stdout);
        chmodSync(tmp, withExec && mode === "100755" ? 0o755 : 0o644);
        renameSync(tmp, dest);
        written++;
    }

    log.info(`已从已校验快照原子写入 ${written} 个配置文件`);

    if (!withExec && skippedExec > 0) {
        log.info(`已跳过 ${skippedExec} 个启动时会执行的配置;可执行内容恢复需要可信签名`);
    }

    if (withExec && mise.available()) {
        mise.save(`omarsync apply ${commit.slice(0, 7)}`);
    }

    return true;
}

/**
 * 确定性恢复签名快照里的 miseHead。
 * 绝不应用未校验的可变 dotfiles 分支尖端:
 *   1) 快路径: origin/setup^{tree} === snapshot → 保存本地保护点后 mise dot pull --take-remote-all
 *   2) 本地历史: targetCommit 在 HEAD 祖先链上 → mise dot rollback --to commit:<sha>
 *   3) 隔离精确提取: 从 targetCommit:home 按本机 scope 原子写入 + mise dot save
 */
export function restoreSignedSnapshot(snapshot: string | undefined, withExec: boolean): boolean {
    if (!snapshot || !isFullSha(snapshot)) {
        log.warn("签名提交没有 miseHead;拒绝应用可变的 dotfiles 分支");

        return false;
    }

    const targetCommit = mise.commitForSnapshot(snapshot);

    if (!targetCommit) {
        log.warn(`已抓取的历史里没有签名的 miseHead ${snapshot};拒绝应用分支尖端`);

        return false;
    }

    log.info(`按签名的 miseHead ${snapshot} 恢复文件`);

    // 签名者未受信任或 --no-exec:禁止 mise pull/rollback,它们会整树写回启动代码。
    if (!withExec) {
        log.info("只恢复已知惰性数据,不写编辑器或 shell 的启动代码,不重载桌面");

        const entries = readScope(paths.scopeFile);

        if (entries.length === 0) {
            log.warn(`本机 scope 为空(${paths.scopeFile});没有可恢复的文件`);

            return true;
        }

        return extractVerifiedTree(targetCommit, entries, false);
    }

    // 路径 1: 远端跟踪分支的树严格等于签名记录的 miseHead,直接走 mise 原生增量同步
    if (mise.originSetupTree() === snapshot) {
        const st = mise.status();
        const unsaved = mise.unsavedFiles(st);

        if (unsaved.length > 0) {
            log.info(`保存本机 ${unsaved.length} 个未保存修改为保护检查点`);

            if (mise.save("before omarsync apply") === undefined) {
                log.warn("保存本机保护检查点失败");

                return false;
            }
        }

        const pulled = mise.pull({ takeRemoteAll: true });

        if (pulled.ok) {
            return true;
        }

        log.warn(`mise pull 失败,改用隔离树校验恢复: ${pulled.out}`);
    }

    // 路径 2: 目标检查点已在本机 HEAD 历史链中
    if (mise.isAncestorInHistory(targetCommit, "HEAD")) {
        const rolled = mise.rollbackTo(targetCommit, false);

        if (rolled.ok) {
            return true;
        }

        log.warn(`mise rollback 失败,改用隔离树校验恢复: ${rolled.out}`);
    }

    // 路径 3: 远端尖端已领先/分叉或被篡改 — 只从已校验 commit 的 tree 按本机 scope 原子提取
    const entries = readScope(paths.scopeFile);

    if (entries.length === 0) {
        log.warn(`本机 scope 为空(${paths.scopeFile});没有可恢复的文件`);

        return true;
    }

    return extractVerifiedTree(targetCommit, entries, withExec);
}
