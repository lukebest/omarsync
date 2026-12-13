import { spawnSync } from "node:child_process";

import { die, log } from "../lib/log";
import * as mise from "../lib/mise";
import { choose, stdinIsTty } from "../lib/util";
import { executeStatus } from "./status";

// conflicts:列出 mise dot 同步冲突,支持编辑器打开、全部采用远程或保留本地。

export async function executeConflicts(): Promise<void> {
    if (!mise.available()) {
        die("mise 未安装。运行: omarchy pkg add mise");
    }

    const st = mise.status();
    const list = mise.conflictPaths(st);
    const { out } = mise.conflicts();

    if (list.length === 0 && !/\S/.test(out)) {
        log.ok("没有同步冲突");

        return;
    }

    log.warn(`发现 ${list.length > 0 ? list.length : "若干"} 个同步冲突:`);

    if (/\S/.test(out)) {
        for (const line of out.split("\n")) {
            if (line.trim() !== "") {
                log.info(`  ${line}`);
            }
        }
    } else {
        for (const p of list) {
            log.info(`  ${p}`);
        }
    }

    if (!stdinIsTty()) {
        log.info("解决方式: 审阅后运行 `mise dot pull --take-remote-all` 或 `mise dot pull --keep-local-all`");

        return;
    }

    const choice = await choose(
        "选择解决方式 [e=编辑器打开 / r=全部采用远程 / l=全部保留本机 / q=暂不处理]",
        ["e", "r", "l", "q"],
        "q",
    );

    if (choice === "r") {
        const res = mise.pull({ takeRemoteAll: true });

        if (!res.ok) {
            die(`采用远程版本失败: ${res.out}`);
        }

        log.ok("已全部采用远程版本");
        await executeStatus({ json: false, localOnly: true });

        return;
    }

    if (choice === "l") {
        const res = mise.pull({ keepLocalAll: true });

        if (!res.ok) {
            die(`保留本机版本失败: ${res.out}`);
        }

        log.ok("已全部保留本机版本");
        await executeStatus({ json: false, localOnly: true });

        return;
    }

    if (choice === "e") {
        const editor = process.env["OMARSYNC_EDITOR"] ?? process.env["VISUAL"] ?? process.env["EDITOR"] ?? "omarchy-launch-editor";
        const home = process.env["HOME"] ?? "";
        const files = list.length > 0
            ? list.map((p) => `${home}/${p}`)
            : out
                  .split("\n")
                  .map((line) => line.trim())
                  .filter((line) => line.startsWith("~/") || line.startsWith(`${home}/`))
                  .map((f) => (f.startsWith("~/") ? `${home}/${f.slice(2)}` : f));

        if (files.length === 0) {
            log.info("未解析到可编辑路径,请运行 `mise dot conflicts` 查看详情");

            return;
        }

        const quoted = files.map((f) => `'${f.replaceAll("'", "'\\''")}'`).join(" ");

        spawnSync(`${editor} ${quoted}`, { shell: true, stdio: "inherit" });
        log.info("编辑完成后运行 `mise dot save` 并重新 `omarsync push` 或 `omarsync apply`");
    }
}
