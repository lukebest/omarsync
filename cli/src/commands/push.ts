import { mkdirSync, writeFileSync } from "node:fs";

import { ensureDotfilesConnected, publishDotfiles, readPushFileDiff } from "../lib/dotfiles-sync";
import { openInEditor } from "../lib/editor";
import { isDir } from "../lib/exec";
import { git, gitCapture, gitOut } from "../lib/git";
import { die, log, readTextFile } from "../lib/log";
import { collectInto } from "../lib/meta";
import * as mise from "../lib/mise";
import { discardRemoteScope, ensureIdentity, notify } from "../lib/omarchy";
import { configGet, paths } from "../lib/paths";
import { readScope, reconcile } from "../lib/scope";
import { ensurePushSigner, preparePushBranch, requireTrustedRemoteTip, signReviewedTip } from "../lib/trust";
import { confirm, hostnameSafe, iso8601 } from "../lib/util";
import { executeStatus } from "./status";

// push 事务顺序:
//   1. 对齐 scope 并先在 save() 前采集真实文件 diff + 预演元数据 diff
//   2. 人工审阅并确认 (--yes 自动推送不弹编辑器)
//   3. 保存 mise 检查点 → 先推送 dotfiles 分支并硬核验无冲突/已到达远端
//   4. 再写入 omarsync.json(miseHead)、验证远端 main 签名、签名提交并 push main
//   5. 以 assumeLockHeld=true 刷新 status.json(避免自锁假阴性)

function requireMirror(): string {
    if (!isDir(`${paths.mirrorDir}/.git`)) {
        die("未初始化。运行: omarsync init");
    }

    return paths.mirrorDir;
}

function remoteHasBranch(mirror: string, branch: string): boolean {
    return gitCapture(["-C", mirror, "ls-remote", "--exit-code", "--heads", "origin", branch]).ok;
}

function headTree(mirror: string): string | undefined {
    return gitOut(["-C", mirror, "rev-parse", "--verify", "--quiet", "HEAD^{tree}"]);
}

async function reviewMergedTree(mirror: string, reviewedCommit: string, reviewedTree: string, skipConfirm: boolean): Promise<string> {
    const finalTree = headTree(mirror);

    if (!finalTree) {
        die("无法读取合并后的树");
    }

    if (finalTree === reviewedTree) {
        return reviewedTree;
    }

    const finalDiff = gitCapture(["-C", mirror, "diff", "--color=never", reviewedTree, "HEAD"]).out;

    if (skipConfirm) {
        git(["-C", mirror, "reset", "--hard", reviewedCommit]);
        die("合并后的树和已确认的不一样,自动推送不会签名");
    }

    if (/\S/.test(finalDiff)) {
        mkdirSync(paths.stateDir, { recursive: true });

        const reviewFile = `${paths.stateDir}/pending-push.diff`;

        writeFileSync(reviewFile, `===== 合并后的最终 diff =====\n${finalDiff}\n`);
        log.info(`合并改写了已确认的树。最终 diff 已写入 ${reviewFile}`);
        openInEditor([reviewFile]);
    } else {
        log.info("合并改写了已确认的树");
    }

    if (!(await confirm("签名并发布这份合并后的树?"))) {
        git(["-C", mirror, "reset", "--hard", reviewedCommit]);
        die("已取消,未签名也未推送");
    }

    const accepted = headTree(mirror);

    if (accepted !== finalTree) {
        git(["-C", mirror, "reset", "--hard", reviewedCommit]);
        die("审阅期间树又变了,未签名也未推送");
    }

    return finalTree;
}

export async function executePush(skipConfirm = false): Promise<void> {
    const mirror = requireMirror();
    const branch = configGet("BRANCH", readTextFile) ?? "main";

    ensurePushSigner();
    ensureIdentity(mirror);
    preparePushBranch(mirror, branch);

    let fileDiffBeforeSave = "";

    if (mise.available()) {
        reconcile(readScope(paths.scopeFile));
        fileDiffBeforeSave = readPushFileDiff();
    } else {
        log.warn("mise 未安装;只推元数据。运行: omarchy pkg add mise");
    }

    // 先做元数据预采集(不写入最终 miseHead)以便展示完整元数据 diff
    const previewMiseHead = mise.available() ? mise.headSnapshot() : undefined;

    collectInto(mirror, previewMiseHead);
    git(["-C", mirror, "add", "-A"]);

    const metaStat = gitCapture(["-C", mirror, "diff", "--cached", "--stat"]).out;
    const metaDiff = gitCapture(["-C", mirror, "diff", "--cached", "--color=never"]).out;

    if (/\S/.test(metaStat)) {
        log.info("元数据变化:");

        for (const line of metaStat.split("\n")) {
            log.info(`  ${line}`);
        }
    } else {
        log.info("元数据无变化");
    }

    if (/\S/.test(fileDiffBeforeSave)) {
        const diffLines = fileDiffBeforeSave.split("\n");

        log.info(`文件差异(${diffLines.length} 行):`);

        for (const line of diffLines.slice(0, 40)) {
            log.info(`  ${line}`);
        }

        if (diffLines.length > 40) {
            log.info(`  ... (完整 diff 共 ${diffLines.length} 行,已在审阅文件里展示)`);
        }
    } else {
        log.info("文件无变化");
    }

    // 仅人工交互 push 打开编辑器审阅;--yes 自动推送绝不弹出 GUI 编辑器
    if (!skipConfirm) {
        let review = "";

        if (/\S/.test(metaDiff)) {
            review += `===== 元数据 diff(omarchy-config) =====\n${metaDiff}\n`;
        }

        if (/\S/.test(fileDiffBeforeSave)) {
            review += `===== 文件 diff(dotfiles 分支) =====\n${fileDiffBeforeSave}\n`;
        }

        if (review !== "") {
            mkdirSync(paths.stateDir, { recursive: true });

            const reviewFile = `${paths.stateDir}/pending-push.diff`;

            writeFileSync(reviewFile, review);
            log.info(`完整 diff 已写入 ${reviewFile}`);
            openInEditor([reviewFile]);
        }

        if (!(await confirm("发布这份快照到远程仓库?"))) {
            if (headTree(mirror)) {
                git(["-C", mirror, "reset", "--quiet"]);
                git(["-C", mirror, "checkout", "--quiet", "--", "."]);
            } else {
                git(["-C", mirror, "rm", "-rf", "--cached", "--quiet", "."]);
            }

            die("已取消,未推送");
        }
    }

    // 保存检查点 → 先发布 dotfiles 分支并硬校验(确保远端确实拥有 miseHead 后再写 main)
    let miseHead: string | undefined;

    if (mise.available()) {
        const saved = mise.save();

        if (saved === undefined) {
            die("mise dot save 失败");
        }

        if (saved) {
            log.ok("mise dot 检查点已保存");
        }

        const checkpoint = mise.headCheckpoint();

        miseHead = checkpoint?.snapshot;

        const conn = ensureDotfilesConnected({ createRemoteBranch: true });

        if (!conn.ok) {
            die(`无法连接 dotfiles 分支: ${conn.out}`);
        }

        const published = publishDotfiles(checkpoint?.commit, miseHead);

        if (!published.ok) {
            log.warn(`dotfiles 发布中止: ${published.out}`);

            if (published.conflicts.length > 0) {
                log.warn("运行 `omarsync conflicts` 解决冲突后再 push");
            }

            await executeStatus({ json: false, localOnly: true, assumeLockHeld: true });
            process.exitCode = 1;

            return;
        }

        log.ok("mise dot 历史已发布并通过远端核验");
    }

    // 用最终落到远端的 miseHead 重写元数据并签名提交
    collectInto(mirror, miseHead);
    git(["-C", mirror, "add", "-A"]);

    if (gitCapture(["-C", mirror, "diff", "--cached", "--quiet"]).ok) {
        log.info("没有要提交的本地元数据变化");
    } else {
        if (!git(["-C", mirror, "commit", "-S", "-m", `sync from ${hostnameSafe()} @ ${iso8601()}`])) {
            die("本地提交签名失败,未推送");
        }

        log.info("已提交本地元数据变化");
    }

    const reviewedCommit = gitOut(["-C", mirror, "rev-parse", "--verify", "--quiet", "HEAD"]);
    const reviewedTree = headTree(mirror);

    if (!reviewedCommit || !reviewedTree) {
        die("无法读取已审阅的提交");
    }

    if (remoteHasBranch(mirror, branch)) {
        if (!git(["-C", mirror, "fetch", "--quiet", "--no-tags", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`])) {
            die("fetch 失败,未合并也未签名");
        }

        const remoteTip = gitOut(["-C", mirror, "rev-parse", "--verify", "--quiet", `origin/${branch}`]);

        if (!remoteTip) {
            die("fetch 之后读不到远程提交,未合并也未签名");
        }

        requireTrustedRemoteTip(mirror, remoteTip);

        if (!git(["-C", mirror, "merge-base", "--is-ancestor", remoteTip, "HEAD"])) {
            if (!git(["-C", mirror, "rebase", "--quiet", "-X", "theirs", remoteTip])) {
                git(["-C", mirror, "rebase", "--abort"]);
                die(`rebase 到 origin/${branch} 失败,未签名`);
            }
        }
    }

    discardRemoteScope(mirror);

    if (!gitCapture(["-C", mirror, "diff", "--cached", "--quiet"]).ok) {
        if (!git(["-C", mirror, "commit", "-S", "-m", "drop untrusted remote scope file"])) {
            git(["-C", mirror, "reset", "--hard", reviewedCommit]);
            die("去掉远程 scope 的签名提交失败,未推送");
        }
    }

    const treeToSign = await reviewMergedTree(mirror, reviewedCommit, reviewedTree, skipConfirm);

    signReviewedTip(mirror, treeToSign);

    if (!git(["-C", mirror, "push", "--quiet", "-u", "origin", `HEAD:${branch}`])) {
        die("git push 失败");
    }

    log.ok(`已推送 ${branch}`);
    notify("omarsync", `已推送 ${configGet("REPO", readTextFile) ?? ""}`);

    await executeStatus({ json: false, localOnly: true, assumeLockHeld: true });
}
