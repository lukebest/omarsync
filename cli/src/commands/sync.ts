import { die, log } from "../lib/log";
import { stdinIsTty } from "../lib/util";
import { executeApply } from "./apply";
import { executeConflicts } from "./conflicts";
import { executePush } from "./push";
import { executeSetup } from "./setup";
import { collectStatusAsync } from "./status";

// sync:智能引导工作流——根据当前状态自动路由到 setup / conflicts / apply / push,
// 始终保留所有签名门与审阅确认步骤。

export async function executeSync(): Promise<void> {
    if (!stdinIsTty()) {
        die("omarsync sync 需要交互式终端。非交互请明确使用 status / push --yes。");
    }

    const st = await collectStatusAsync({ assumeLockHeld: true });

    if (!st.ghInstalled || !st.loggedIn || !st.initialized) {
        log.info("当前尚未完成初始化,引导执行 setup");
        await executeSetup();

        return;
    }

    if (st.conflicts.length > 0) {
        log.warn(`检测到 ${st.conflicts.length} 个同步冲突,先处理冲突`);
        await executeConflicts();

        return;
    }

    const needApply = st.remoteCommit !== "" && ((st.behind ?? 0) > 0 || st.firstApply);
    const needPush = st.dirty || (st.ahead ?? 0) > 0 || st.unpublishedDotfiles > 0;

    if (needApply && needPush) {
        log.info("远程有新快照且本机也有改动:先审阅并 apply 远程快照,再决定是否 push");
        await executeApply({ commit: st.remoteCommit });

        const after = await collectStatusAsync({ localOnly: true, assumeLockHeld: true });

        if (after.dirty || after.unpublishedDotfiles > 0) {
            await executePush(false);
        }

        return;
    }

    if (needApply) {
        await executeApply({ commit: st.remoteCommit });

        return;
    }

    if (needPush) {
        await executePush(false);

        return;
    }

    log.ok("本机与远程仓库已完全同步,无需操作");
}
