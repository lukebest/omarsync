import { readFileSync, writeFileSync } from "node:fs";
import * as readline from "node:readline";

import { paths } from "./paths";

// 小工具:主机名、时间戳、tty 确认/多选、配置写入。

export function displayToken(value: unknown): string {
    if (typeof value !== "string") {
        return "";
    }

    const cleaned = value.replaceAll(/[^A-Za-z0-9._-]/g, "");

    return cleaned.length > 64 ? cleaned.slice(0, 64) : cleaned;
}

export function displayTime(value: unknown): string {
    if (typeof value !== "string") {
        return "";
    }

    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/.test(value) ? value : "";
}

export function hostnameSafe(): string {
    let name = "";

    try {
        name = readFileSync("/etc/hostname", "utf8").split("\n")[0] ?? "";
    } catch {
        // 忽略
    }

    name = name.replaceAll(/[^A-Za-z0-9._-]/g, "");

    return name === "" ? "unknown" : name;
}

export function iso8601(): string {
    const date = new Date();
    const offset = -date.getTimezoneOffset();
    const sign = offset >= 0 ? "+" : "-";
    const abs = Math.abs(offset);
    const pad = (n: number): string => String(n).padStart(2, "0");
    const local = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;

    return `${local}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

export function stdinIsTty(): boolean {
    return process.stdin.isTTY === true && process.stdout.isTTY === true;
}

export async function confirm(prompt: string): Promise<boolean> {
    if (!stdinIsTty()) {
        return false;
    }

    const rl = readline.createInterface({ input: process.stdin, output: process.stderr });

    return new Promise((resolve) => {
        rl.question(`${prompt} [y/N] `, (answer) => {
            rl.close();
            resolve(answer === "y" || answer === "Y");
        });
    });
}

/** 交互式单字母多选;非终端直接返回 fallback */
export async function choose<T extends string>(prompt: string, options: readonly T[], fallback: T): Promise<T> {
    if (!stdinIsTty()) {
        return fallback;
    }

    const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
    const allowed = new Set<string>(options.map((o) => o.toLowerCase()));

    return new Promise((resolve) => {
        rl.question(`${prompt}: `, (answer) => {
            rl.close();
            const normalized = answer.trim().toLowerCase();

            if (allowed.has(normalized)) {
                resolve(normalized as T);
            } else {
                resolve(fallback);
            }
        });
    });
}

export function configSet(key: string, value: string): void {
    let lines: string[] = [];

    try {
        lines = readFileSync(paths.configFile, "utf8")
            .split("\n")
            .filter((line) => line !== "" && !line.startsWith(`${key}=`));
    } catch {
        // 文件不存在,从空开始
    }

    lines.push(`${key}=${value}`);
    writeFileSync(paths.configFile, `${lines.join("\n")}\n`);
}
