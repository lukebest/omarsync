import { mkdirSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname } from "node:path";

import { fetchDotfilesForApply, previewDotfilesDiff, restoreSignedSnapshot } from "./dotfiles-sync";
import { openInEditor } from "./editor";
import { capture, exists, isDir, isFile, isLink, mktempDir, realpath, resolveTool, rmrf } from "./exec";
import { gitCapture, gitOut } from "./git";
import { listHooks, refreshUserServices, runHooks } from "./hooks";
import { die, log, readTextFile } from "./log";
import { BACKUP_KEEP, omarchy, omarchyShell, rsync } from "./omarchy";
import { installMissingPackages } from "./packages";
import { paths } from "./paths";
import { installMissingPlugins } from "./plugins";
import { readScope } from "./scope";
import { appliedStampFile, isFullSha } from "./trust";

// apply 编排:备份 → 签名校验下的文件恢复 → 主题/壁纸 → 包/插件/hooks。

const HOME = homedir();

export function pruneBackups(): void {
    const root = paths.backupDir;

    if (!isDir(root)) {
        return;
    }

    const names = readdirSync(root).sort();

    for (const name of names.slice(0, Math.max(0, names.length - BACKUP_KEEP))) {
        rmrf(`${root}/${name}`);
    }
}

/** 按 scope 备份 $HOME 的现有文件(在覆盖之前)。任一 rsync 失败则立刻中止,不改活文件。 */
export function backupTree(): string {
    const now = new Date();
    const pad = (n: number): string => String(n).padStart(2, "0");
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const dest = `${paths.backupDir}/${stamp}`;
    const failed: string[] = [];

    for (const entry of readScope(paths.scopeFile)) {
        const src = `${HOME}/${entry.rel}`;

        if (exists(src) || isLink(src)) {
            const parent = `${dest}/home/${dirname(entry.rel)}`;

            mkdirSync(parent, { recursive: true });

            if (!rsync(["-a", src, `${parent}/`])) {
                failed.push(entry.rel);
            }
        }
    }

    if (failed.length > 0) {
        die(`备份失败,未修改任何现有文件: ${failed.join(", ")}`);
    }

    const state = `${HOME}/.local/state/omarchy/current`;

    if (isDir(state)) {
        mkdirSync(`${dest}/current`, { recursive: true });

        const theme = readTextFile(`${state}/theme.name`);

        if (theme) {
            writeFileSync(`${dest}/current/theme.name`, theme);
        }

        const bg = `${state}/background`;

        if (isLink(bg) || exists(bg)) {
            const target = realpath(bg);

            if (target) {
                writeFileSync(`${dest}/current/background.path`, `${target}\n`);
            }
        }
    }

    return dest;
}

export function applyCurrent(mirror: string, withExec: boolean): boolean {
    const theme = (readTextFile(`${mirror}/current/theme.name`) ?? "").replaceAll(/\s+/g, "");
    const background = (readTextFile(`${mirror}/current/background`) ?? "").replaceAll(/\s+/g, "");

    if (!withExec) {
        if (theme !== "" || background !== "") {
            log.info("已跳过主题切换;可执行内容恢复需要可信签名");
        }

        return true;
    }

    const state = `${HOME}/.local/state/omarchy/current`;
    let target = "";

    if (background.startsWith("rel:")) {
        target = `${HOME}/.config/omarchy/backgrounds/${background.slice(4)}`;
    } else if (background.startsWith("abs:")) {
        target = background.slice(4);
    }

    if (process.env["OMARSYNC_SKIP_LIVE"] === "1") {
        mkdirSync(state, { recursive: true });

        if (theme !== "") {
            writeFileSync(`${state}/theme.name`, `${theme}\n`);
        }

        if (target !== "" && exists(target)) {
            rmrf(`${state}/background`);
            symlinkSync(target, `${state}/background`);
        }

        return true;
    }

    let failed = false;

    if (theme !== "") {
        log.info(`设置主题 ${theme}`);

        if (!omarchy(["theme", "set", theme])) {
            log.warn(`设置主题 ${theme} 失败`);
            failed = true;
        }
    }

    if (target !== "") {
        if (exists(target)) {
            log.info(`设置壁纸 ${target}`);

            if (!omarchy(["theme", "bg", "set", target])) {
                log.warn("设置壁纸失败");
                failed = true;
            }
        } else {
            log.warn(`壁纸文件不存在: ${target}`);
            failed = true;
        }
    }

    return !failed;
}

function hyprInstanceSignature(): string | undefined {
    const runtime = process.env["XDG_RUNTIME_DIR"] ?? "";

    if (!/^\/run\/user\/\d+/.test(runtime) || !isDir(`${runtime}/hypr`)) {
        return undefined;
    }

    const found: string[] = [];

    for (const name of readdirSync(`${runtime}/hypr`)) {
        if (
            /^[0-9a-f]+_[0-9]+_[0-9]+$/.test(name) &&
            isDir(`${runtime}/hypr/${name}`) &&
            isFile(`${runtime}/hypr/${name}/hyprland.lock`)
        ) {
            found.push(name);
        }
    }

    return found.length === 1 ? found[0] : undefined;
}

export function reloadDesktop(): void {
    if (process.env["OMARSYNC_SKIP_LIVE"] === "1") {
        return;
    }

    if (resolveTool("omarchy-shell")) {
        if (!omarchyShell(["shell", "reloadConfig"])) {
            log.warn("shell reload 失败");
        }
    }

    const hyprctl = resolveTool("hyprctl");

    if (!hyprctl) {
        return;
    }

    const sig = hyprInstanceSignature();

    if (!sig) {
        log.warn("跳过 hyprctl reload;这个用户没有唯一的 Hyprland 会话");

        return;
    }

    const result = capture(hyprctl, ["reload"], [
        `XDG_RUNTIME_DIR=${process.env["XDG_RUNTIME_DIR"] ?? ""}`,
        `HYPRLAND_INSTANCE_SIGNATURE=${sig}`,
    ]);

    if (result.code !== 0) {
        log.warn("hyprctl reload 失败");
    }
}

export function assertPinned(mirror: string, sha: string): void {
    if (!isFullSha(sha)) {
        die("拒绝激活未钉住的版本");
    }

    const head = gitOut(["-C", mirror, "rev-parse", "--verify", "HEAD"]);

    if (head !== sha) {
        die(`镜像 HEAD ${head ?? "?"} 不是审阅过的 commit ${sha}`);
    }

    if (gitCapture(["-C", mirror, "symbolic-ref", "-q", "HEAD"]).ok) {
        die("镜像挂在分支上,拒绝应用");
    }
}

const HOOKS_REL = ".config/omarchy/hooks";

function stashOmarchyHooks(): { tmp: string; existed: boolean } {
    const src = `${HOME}/${HOOKS_REL}`;
    const existed = exists(src) || isLink(src);
    const tmp = mktempDir();

    if (existed && !rsync(["-a", src, `${tmp}/`])) {
        die("无法在不可信的 apply 之前保留 ~/.config/omarchy/hooks");
    }

    return { tmp, existed };
}

function restoreOmarchyHooks(stash: { tmp: string; existed: boolean }): void {
    const dst = `${HOME}/${HOOKS_REL}`;

    rmrf(dst);

    if (stash.existed && stash.tmp !== "") {
        const saved = `${stash.tmp}/hooks`;

        if (exists(saved) || isLink(saved)) {
            mkdirSync(`${HOME}/.config/omarchy`, { recursive: true });
            rsync(["-a", saved, `${HOME}/.config/omarchy/`]);
        }
    }

    if (stash.tmp !== "") {
        rmrf(stash.tmp);
    }

    log.info("已跳过 Omarchy hooks,保留本机原样");
}

export function prepareDotfiles(): boolean {
    return fetchDotfilesForApply(undefined);
}

/** 签名提交记录的文件树哈希(不是分支尖端) */
export function signedMiseHead(mirror: string): string | undefined {
    const raw = readTextFile(`${mirror}/omarsync.json`);

    if (!raw) {
        return undefined;
    }

    try {
        const data = JSON.parse(raw) as { miseHead?: unknown };
        const head = typeof data.miseHead === "string" ? data.miseHead : undefined;

        return isFullSha(head) ? head : undefined;
    } catch {
        return undefined;
    }
}

export function syncDotfiles(mirror: string, withExec = true): boolean {
    const snapshot = signedMiseHead(mirror);

    if (!fetchDotfilesForApply(snapshot)) {
        if (!snapshot) {
            log.warn("签名提交没有 miseHead;拒绝应用可变的 dotfiles 分支");
        }

        return false;
    }

    return restoreSignedSnapshot(snapshot, withExec);
}

export interface ApplyResult {
    readonly filesOk: boolean;
    readonly allOk: boolean;
    readonly warnings: readonly string[];
}

export function applyMirror(mirror: string, withPackages: boolean, sha: string, withExec: boolean): ApplyResult {
    assertPinned(mirror, sha);
    log.info(`激活 commit ${sha}`);

    const backup = backupTree();

    log.info(`已备份现有文件到 ${backup}`);

    const warnings: string[] = [];
    const hooksStash = withExec ? undefined : stashOmarchyHooks();
    const filesOk = syncDotfiles(mirror, withExec);

    if (!filesOk) {
        warnings.push("配置文件未能恢复到签名记录的 miseHead");
    }

    if (hooksStash) {
        restoreOmarchyHooks(hooksStash);
    }

    if (filesOk) {
        if (!applyCurrent(mirror, withExec)) {
            warnings.push("主题或壁纸应用出现警告");
        }
    } else {
        log.info("已跳过主题切换;文件没有对上签名的 miseHead");
    }

    if (withExec) {
        reloadDesktop();
    } else {
        log.info("已跳过桌面重载;可执行内容恢复需要可信签名");
        warnings.push("未恢复可执行桌面配置和编辑器/shell 启动代码,也未重载桌面");
    }

    if (withPackages) {
        if (!installMissingPackages(mirror)) {
            warnings.push("部分软件包安装失败");
        }
    } else {
        log.info("跳过官方包安装");
    }

    if (!installMissingPlugins(mirror, withExec)) {
        warnings.push("部分插件安装失败");
    }

    if (withExec) {
        if (!refreshUserServices()) {
            warnings.push("部分用户服务重启失败");
        }
    } else {
        log.info("已跳过用户服务启动");
    }

    if (!runHooks(mirror, withExec)) {
        warnings.push("部分 post-apply hook 执行失败");
    }

    assertPinned(mirror, sha);
    pruneBackups();

    return { filesOk, allOk: filesOk && warnings.length === 0, warnings };
}

/** 合并前审查:收集自上次应用以来的元数据 diff 与文件 diff */
export function showChanges(mirror: string, sha: string): string {
    const applied = (readTextFile(appliedStampFile()) ?? "").trim();

    if (!isFullSha(applied)) {
        log.info("没有应用过的 commit;这份快照将整体应用");

        return "";
    }

    if (applied === sha) {
        log.info("这台机器已经应用过这个 commit");

        return "";
    }

    if (!gitCapture(["-C", mirror, "cat-file", "-e", `${applied}^{commit}`]).ok) {
        log.info(`上次应用的 commit ${applied} 不在镜像里;无法 diff`);

        return "";
    }

    log.info(`自上次应用的 commit ${applied.slice(0, 12)} 以来的更改:`);

    const logOut = gitOut(["-C", mirror, "log", "--oneline", "--no-decorate", `${applied}..${sha}`]);

    if (logOut && /\S/.test(logOut)) {
        for (const line of logOut.split("\n")) {
            log.info(`  commit ${line}`);
        }
    }

    const stat = gitOut(["-C", mirror, "diff", "--stat", applied, sha]);

    if (stat && /\S/.test(stat)) {
        for (const line of stat.split("\n")) {
            log.info(`  ${line}`);
        }
    } else {
        log.info("  (元数据无变化)");
    }

    let review = "";

    for (const file of ["plugins.json", "packages/pacman.txt", "packages/flatpak.txt", "current/theme.name", "current/background"]) {
        const d = gitOut(["-C", mirror, "diff", "--color=never", applied, sha, "--", file]);

        if (d && /\S/.test(d)) {
            process.stdout.write(`${d}\n`);
            review += `${d}\n`;
        }
    }

    return review;
}

export function previewApply(mirror: string, sha: string, withExec: boolean, metaReview = ""): void {
    log.info(`commit ${sha}`);
    log.info("文件(mise dot 跟踪):");

    for (const entry of readScope(paths.scopeFile)) {
        log.info(`  ${entry.rel}`);
    }

    const snapshot = signedMiseHead(mirror);
    let fileReview = "";

    if (snapshot) {
        const { summary, patch } = previewDotfilesDiff(snapshot);

        log.info(`文件将恢复到签名的 miseHead ${snapshot}`);

        if (/\S/.test(summary)) {
            for (const line of summary.split("\n")) {
                log.info(`  ${line}`);
            }
        } else {
            log.info("  (未能生成预览摘要,写入前会按签名树校验)");
        }

        if (/\S/.test(patch)) {
            fileReview = patch;
        }
    } else {
        log.info("没有签名的 miseHead;不会应用 dotfiles 分支");
    }

    let combined = "";

    if (/\S/.test(metaReview)) {
        combined += `===== 元数据 diff =====\n${metaReview}\n`;
    }

    if (/\S/.test(fileReview)) {
        combined += `===== 文件 diff(dotfiles) =====\n${fileReview}\n`;
    }

    if (combined !== "") {
        mkdirSync(paths.stateDir, { recursive: true });

        const reviewFile = `${paths.stateDir}/pending-apply.diff`;

        writeFileSync(reviewFile, combined);
        log.info(`完整 diff 已写入 ${reviewFile}`);
        openInEditor([reviewFile]);
    }

    const pac = readTextFile(`${mirror}/packages/pacman.txt`);

    if (pac) {
        const n = pac.split("\n").filter((line) => line.trim() !== "").length;

        log.info(`官方包清单: ${n} 个`);
    }

    const fp = readTextFile(`${mirror}/packages/flatpak.txt`);

    if (fp) {
        log.info("flatpak:");

        for (const line of fp.split("\n")) {
            const app = /^([^\t]+)/.exec(line)?.[1];

            if (app && app !== "") {
                log.info(`  ${app}`);
            }
        }
    }

    const pj = readTextFile(`${mirror}/plugins.json`);

    if (pj) {
        try {
            const data = JSON.parse(pj) as Record<string, unknown>[];

            if (Array.isArray(data)) {
                log.info("插件:");

                for (const row of data) {
                    const note =
                        row["local"] === true ? "(本地快照)" : typeof row["commit"] === "string" ? row["commit"] : "";

                    log.info(`  ${String(row["id"])} ${note}`);
                }
            }
        } catch {
            // 预览阶段不致命
        }
    }

    for (const name of listHooks(mirror)) {
        log.info(`hook ${name}`);
    }

    if (!withExec) {
        log.info("只恢复已知惰性数据,不重载桌面");
        log.info("插件、hooks、主题切换、可执行桌面配置和编辑器/shell 启动代码会被跳过");
    }
}
