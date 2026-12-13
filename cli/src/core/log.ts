import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { bold, cyan, green, red, yellow } from "@visulima/colorize";

import { paths } from "../lib/paths";

// 基于 @visulima/colorize 的结构化中文日志 + last.log 自动滚动截断(上限 512 KiB)。

const LOG_MAX_BYTES = 512 * 1024;
const LOG_KEEP_BYTES = 256 * 1024;

function timeStamp(): string {
    return new Date().toTimeString().slice(0, 8);
}

/** 写入 last.log 并控制体积;失败静默忽略以免阻塞主流程 */
function appendLog(level: string, message: string): void {
    try {
        mkdirSync(dirname(paths.lastLog), { recursive: true });

        try {
            const st = statSync(paths.lastLog);

            if (st.size > LOG_MAX_BYTES) {
                const buf = readFileSync(paths.lastLog);
                const slice = buf.subarray(Math.max(0, buf.length - LOG_KEEP_BYTES));
                const firstNl = slice.indexOf(0x0a);
                const trimmed = firstNl >= 0 ? slice.subarray(firstNl + 1) : slice;
                const tmp = `${paths.lastLog}.tmp.${process.pid}`;

                writeFileSync(tmp, trimmed);
                renameSync(tmp, paths.lastLog);
            }
        } catch {
            // 文件不存在时直接追加
        }

        appendFileSync(paths.lastLog, `${new Date().toISOString()} omarsync[${level}]: ${message}\n`);
    } catch {
        // 日志失败不影响主流程
    }
}

export function die(message: string): never {
    appendLog("error", message);
    process.stderr.write(`${timeStamp()} ${red("error")}     omarsync: ${message}\n`);
    process.exit(1);
}

export const log = {
    info(message: string): void {
        appendLog("info", message);
        process.stdout.write(`${timeStamp()} ${cyan("info")}      omarsync: ${message}\n`);
    },
    ok(message: string): void {
        appendLog("ok", message);
        process.stdout.write(`${timeStamp()} ${green("ok")}        omarsync: ${message}\n`);
    },
    warn(message: string): void {
        appendLog("warn", message);
        process.stderr.write(`${timeStamp()} ${yellow("warning")}   omarsync: ${message}\n`);
    },
    section(title: string): void {
        appendLog("info", `== ${title} ==`);
        process.stdout.write(`\n${bold(cyan(`▸ ${title}`))}\n`);
    },
    die,
};

export function readTextFile(path: string): string | undefined {
    try {
        return readFileSync(path, "utf8");
    } catch {
        return undefined;
    }
}
