import { applyMirror, previewApply, showChanges } from "../lib/apply";
import { fetchDotfilesForApply } from "../lib/dotfiles-sync";
import { isDir } from "../lib/exec";
import { die, log, readTextFile } from "../lib/log";
import * as mise from "../lib/mise";
import { configGet, paths } from "../lib/paths";
import {
    acceptFirstApply,
    checkoutPinnedCommit,
    commitIsTrusted,
    firstApplyAvailable,
    isFullSha,
    markApplied,
    requireTrustedCommit,
    resolveRemoteSha,
    resolveUntrustedCommitInteractive,
} from "../lib/trust";
import { confirm, stdinIsTty } from "../lib/util";
import { executeStatus } from "./status";

// apply:审阅自上次应用以来的全部更改,人工 y 确认后才写入。
// 交互式终端缺 --commit 时自动解析远端最新 commit 供审阅;非交互必须显式传 40 位 sha。

export interface ApplyOptions {
    readonly commit?: string;
    readonly noPackages?: boolean;
    readonly noExec?: boolean;
    readonly trustSigner?: boolean;
    readonly force?: boolean;
}

function requireMirror(): string {
    if (!isDir(`${paths.mirrorDir}/.git`)) {
        die("未初始化。运行: omarsync init");
    }

    return paths.mirrorDir;
}

export async function executeApply(options: ApplyOptions): Promise<void> {
    const mirror = requireMirror();
    const branch = configGet("BRANCH", readTextFile) ?? "main";
    let expected = options.commit ?? "";

    if (expected === "") {
        if (!stdinIsTty()) {
            die("apply 需要 --commit <40位sha>(你审阅过的那个 commit)");
        }

        expected = resolveRemoteSha(mirror, branch);
        log.info(`未指定 --commit,已解析 origin/${branch} 最新提交 ${expected}`);
    } else if (!isFullSha(expected)) {
        die("apply 需要 --commit <40位sha>(你审阅过的那个 commit)");
    }

    const sha = resolveRemoteSha(mirror, branch);

    if (sha !== expected) {
        die(`origin/${branch} 现在是 ${sha},不是你审阅的 ${expected}`);
    }

    let force = options.force === true;

    if (force) {
        log.warn(`强制应用 ${sha};跳过了签名检查`);
    } else {
        const first = firstApplyAvailable();

        if (!commitIsTrusted(mirror, sha)) {
            if (first) {
                acceptFirstApply(mirror, sha);
            } else {
                const resolved = await resolveUntrustedCommitInteractive(mirror, sha, options.trustSigner === true);

                if (resolved === "force") {
                    force = true;
                }
            }
        }

        if (!commitIsTrusted(mirror, sha) && !first && !force) {
            requireTrustedCommit(mirror, sha);
        }
    }

    checkoutPinnedCommit(mirror, sha);

    let withExec = false;

    if (force || options.noExec === true) {
        log.info("只恢复惰性数据,不写编辑器/shell 启动代码,不重载桌面;插件与 hooks 将被跳过");
    } else if (commitIsTrusted(mirror, sha)) {
        withExec = true;
        log.ok(`已审阅签名 commit ${sha}`);
    } else {
        log.info(`已审阅首个 commit ${sha};签名之前只恢复惰性数据,不写启动代码,不重载桌面`);
    }

    if (mise.available() && !fetchDotfilesForApply(undefined)) {
        die("mise 抓不到 dotfiles 分支,未应用任何内容");
    }

    const metaReview = showChanges(mirror, sha);

    previewApply(mirror, sha, withExec, metaReview);

    if (!(await confirm("应用这份快照?"))) {
        die("快照未应用");
    }

    const result = applyMirror(mirror, options.noPackages !== true, sha, withExec);

    if (result.filesOk) {
        markApplied(sha);
    }

    await executeStatus({ json: false, localOnly: true, assumeLockHeld: true });

    if (result.allOk) {
        log.ok(`已应用 ${sha}`);

        return;
    }

    if (result.filesOk) {
        log.warn(`配置已按 ${sha} 恢复,但有 ${result.warnings.length} 项附加步骤告警:`);

        for (const w of result.warnings) {
            log.warn(`  - ${w}`);
        }
    } else {
        log.warn(`应用 ${sha} 失败(文件未恢复);备份已保留`);
        process.exitCode = 1;
    }
}
