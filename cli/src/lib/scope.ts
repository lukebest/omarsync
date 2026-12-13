import { chmodSync, copyFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

import { isFile } from "./exec";
import { die, log, readTextFile } from "./log";
import * as mise from "./mise";
import { paths } from "./paths";

// scope 解析、安全校验、以及 scope → mise dot 跟踪条目的幂等对齐(reconcile)。
// scope(~/.config/omarsync/scope)是唯一事实来源,且只信本机这份;同步仓库里的同名文件永远被丢弃。

export interface ScopeEntry {
    readonly rel: string;
    readonly excludes: string[];
}

const BANNED_PATHS = [
    ".ssh",
    ".config/gh",
    ".config/git",
    ".config/omarsync",
    ".gnupg",
    ".aws",
    ".kube",
    ".docker",
    ".netrc",
    ".npmrc",
    ".config/npm",
    ".password-store",
    ".local/share/keyrings",
    ".local/state/omarsync",
    ".config/doubao-murmur",
    ".var",
    ".config/mise",
    ".local/share/mise",
    ".local/state/mise",
] as const;

const PLUGINS_REL = ".config/omarchy/plugins";

function bannedBasename(base: string): boolean {
    return (
        base.startsWith("id_rsa") ||
        base.startsWith("id_ecdsa") ||
        base.startsWith("id_ed25519") ||
        base === "credentials" ||
        base === "credentials.json" ||
        base.endsWith(".pem") ||
        base.endsWith(".key")
    );
}

/** 仅返回 boolean 的安全判定(供隔离树提取逐路径过滤使用) */
export function isSafeHomeRel(rel: string): boolean {
    if (rel === "" || rel === "." || rel === ".." || rel.startsWith("/") || rel.includes("..") || rel.includes("\n") || rel.includes("\0")) {
        return false;
    }

    const parts = rel.split("/");

    if (parts.some((p) => p === "" || p === "." || p === ".." || p === ".git" || p === "node_modules")) {
        return false;
    }

    if (rel === PLUGINS_REL || rel.startsWith(`${PLUGINS_REL}/`)) {
        return false;
    }

    for (const banned of BANNED_PATHS) {
        if (rel === banned || rel.startsWith(`${banned}/`)) {
            return false;
        }
    }

    const base = parts[parts.length - 1] ?? "";

    if (base === ".env" || base.startsWith(".env.") || base.includes("-bak.") || bannedBasename(base)) {
        return false;
    }

    return true;
}

export function assertSafeRel(rel: string): void {
    if (rel === "" || rel === "." || rel === "..") {
        die(`非法 scope 路径: '${rel}'`);
    }

    if (rel.startsWith("/")) {
        die(`scope 路径必须相对于 $HOME: '${rel}'`);
    }

    if (rel.includes("..")) {
        die(`scope 路径不允许包含 '..': '${rel}'`);
    }

    if (rel.includes("\n")) {
        die("scope 路径不允许包含换行");
    }

    if (rel.includes("*") || rel.includes("?")) {
        die(`scope 路径不允许包含通配符: '${rel}'`);
    }

    if (rel === PLUGINS_REL || rel.startsWith(`${PLUGINS_REL}/`)) {
        die(`scope 路径 '${rel}' 指向插件目录;插件只通过签名快照同步`);
    }

    for (const banned of BANNED_PATHS) {
        if (rel === banned || rel.startsWith(`${banned}/`) || banned.startsWith(`${rel}/`)) {
            die(`scope 路径 '${rel}' 涉及秘密位置 ${banned}`);
        }
    }

    const base = rel.split("/").pop() ?? "";

    if (bannedBasename(base)) {
        die(`scope 路径 '${rel}' 指向凭证文件`);
    }
}

export function ensureLocalScope(root: string): void {
    if (isFile(paths.scopeFile)) {
        return;
    }

    mkdirSync(dirname(paths.scopeFile), { recursive: true });
    copyFileSync(`${root}/omarsync.scope.example`, paths.scopeFile);
    chmodSync(paths.scopeFile, 0o644);
}

export function readScope(file: string): ScopeEntry[] {
    const data = readTextFile(file);

    if (data === undefined) {
        return [];
    }

    const entries: ScopeEntry[] = [];

    for (const raw of data.split("\n")) {
        const line = raw.trim();

        if (line === "" || line.startsWith("#")) {
            continue;
        }

        const pipe = line.indexOf("|");
        const rel = (pipe === -1 ? line : line.slice(0, pipe)).trim();
        const csv = pipe === -1 ? "" : line.slice(pipe + 1);

        assertSafeRel(rel);

        const excludes = csv
            .split(",")
            .map((part) => part.trim())
            .filter((part) => part !== "");

        entries.push({ rel, excludes });
    }

    return entries;
}

function globToRegExp(glob: string): RegExp {
    let regex = "^";

    for (let i = 0; i < glob.length; i++) {
        const ch = glob[i]!;

        if (ch === "*") {
            if (glob[i + 1] === "*") {
                regex += ".*";
                i++;
            } else {
                regex += "[^/]*";
            }
        } else if (ch === "?") {
            regex += "[^/]";
        } else if ("\\.^$+{}()|[]".includes(ch)) {
            regex += `\\${ch}`;
        } else {
            regex += ch;
        }
    }

    return new RegExp(`${regex}$`);
}

/** 判定某个相对于 $HOME 的文件路径是否被本机 scope 覆盖且不被排除规则挡住 */
export function scopeAllowsRel(entries: readonly ScopeEntry[], rel: string): boolean {
    if (!isSafeHomeRel(rel)) {
        return false;
    }

    for (const entry of entries) {
        if (rel !== entry.rel && !rel.startsWith(`${entry.rel}/`)) {
            continue;
        }

        const sub = rel === entry.rel ? "" : rel.slice(entry.rel.length + 1);
        let excluded = false;

        for (const pattern of entry.excludes) {
            if (pattern.endsWith("/")) {
                const dir = pattern.slice(0, -1);

                if (sub === dir || sub.startsWith(`${dir}/`) || (!dir.includes("/") && sub.split("/").slice(0, -1).includes(dir))) {
                    excluded = true;
                    break;
                }
            } else if (pattern.includes("/")) {
                if (globToRegExp(pattern).test(sub)) {
                    excluded = true;
                    break;
                }
            } else {
                const base = rel.split("/").pop() ?? "";

                if (globToRegExp(pattern).test(base) || globToRegExp(pattern).test(sub)) {
                    excluded = true;
                    break;
                }
            }
        }

        if (!excluded) {
            return true;
        }
    }

    return false;
}

// ===== reconcile:scope → mise dot 跟踪条目 =====

const CONST_EXCLUDES = [
    "**/.git/**",
    "**/.git",
    "**/node_modules/**",
    "**/node_modules",
    "**/.env",
    "**/.env.*",
    "~/.config/omarsync/**",
    "~/.config/omarsync",
    "~/.config/omarchy/plugins/**",
    "~/.config/omarchy/plugins",
    "**/*-bak.*",
] as const;

function patternToGlobs(root: string, pattern: string): string[] {
    const globs: string[] = [];
    const base = `~/${root}`;

    if (pattern.endsWith("/")) {
        const dir = pattern.slice(0, -1);

        globs.push(`${base}/${dir}/**`, `${base}/${dir}`);

        if (!dir.includes("/")) {
            globs.push(`${base}/**/${dir}/**`, `${base}/**/${dir}`);
        }
    } else if (pattern.includes("/")) {
        globs.push(`${base}/${pattern}`);
    } else {
        globs.push(`${base}/${pattern}`, `${base}/**/${pattern}`);
    }

    return globs;
}

export function desiredExcludes(entries: readonly ScopeEntry[]): Set<string> {
    const set = new Set<string>(CONST_EXCLUDES);

    for (const entry of entries) {
        for (const pattern of entry.excludes) {
            for (const glob of patternToGlobs(entry.rel, pattern)) {
                set.add(glob);
            }
        }
    }

    return set;
}

/** 幂等对齐(只调 1 次 pathsSnapshot 替代旧版 4 次子进程) */
export function reconcile(entries: readonly ScopeEntry[]): void {
    if (!mise.available()) {
        die("mise 未安装。运行: omarchy pkg add mise");
    }

    if (!mise.featureOk()) {
        die("mise dot 在这台机器上不工作;检查 `mise dot status`");
    }

    const desired = desiredExcludes(entries);
    const { tracked: trackedNow, excludes: have } = mise.pathsSnapshot();

    for (const glob of desired) {
        if (!have.has(glob) && !mise.excludeAdd(glob)) {
            log.warn(`添加排除规则失败 ${glob}`);
        }
    }

    const wanted = new Set(entries.map((entry) => entry.rel));

    for (const rel of wanted) {
        if (!trackedNow.has(rel)) {
            if (mise.track(rel)) {
                log.info(`tracking ${rel}`);
            } else {
                log.warn(`track 失败 ${rel}`);
            }
        }
    }

    for (const rel of trackedNow) {
        if (!wanted.has(rel)) {
            if (mise.untrack(rel)) {
                log.info(`untracked ${rel}(不在 scope 里)`);
            } else {
                log.warn(`untrack 失败 ${rel}`);
            }
        }
    }

    for (const glob of have) {
        if (!desired.has(glob) && !mise.excludeDel(glob)) {
            log.warn(`移除排除规则失败 ${glob}`);
        }
    }
}
