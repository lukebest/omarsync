import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

import { capture, captureAsync, isDir, isFile, mktempDir, resolveTool, rmrf } from "./exec";
import { git, gitOut, gitOutAsync } from "./git";
import { die, log, readTextFile } from "./log";
import { MAX_FILE_SIZE, omarchy, omarchyShell, PLUGIN_ID, rsync } from "./omarchy";
import { paths } from "./paths";
import { isFullSha } from "./trust";

// 第三方 Omarchy shell 插件的导出与安装(支持异步内存哈希比对,消除 status 阶段 rsync 拷贝)。

const HOME = homedir();
const MAX_LOCAL_PLUGIN_BYTES = 50 * 1024 * 1024;

function pluginDir(id: string): string {
    return `${HOME}/.config/omarchy/plugins/${id}`;
}

function validPluginId(id: string): boolean {
    return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id) && !id.includes("..") && !id.startsWith("omarchy.");
}

function httpsPluginUrl(url: string): boolean {
    return !url.includes("..") && /^https:\/\/[A-Za-z0-9._~:/?#%+-]+$/.test(url);
}

function localPluginUrl(url: string): boolean {
    return url.startsWith("file:///") && !url.includes("..") && !url.includes("\n");
}

export function skipSet(): Set<string> {
    const set = new Set<string>();

    for (const line of (readTextFile(paths.pluginsSkipFile) ?? "").split("\n")) {
        const id = line.trim();

        if (id !== "" && !id.startsWith("#")) {
            set.add(id);
        }
    }

    return set;
}

interface PluginRow {
    id?: unknown;
    enabled?: unknown;
    firstParty?: unknown;
}

async function listPluginsAsync(): Promise<PluginRow[] | undefined> {
    const bin = resolveTool("omarchy");

    if (!bin) {
        return undefined;
    }

    const result = await captureAsync(bin, ["plugin", "list", "--json"], [], 15_000);

    if (result.code !== 0) {
        return undefined;
    }

    try {
        const data = JSON.parse(result.stdout) as unknown;

        return Array.isArray(data) ? (data as PluginRow[]) : undefined;
    } catch {
        return undefined;
    }
}

function listPlugins(): PluginRow[] | undefined {
    const bin = resolveTool("omarchy");

    if (!bin) {
        return undefined;
    }

    const result = capture(bin, ["plugin", "list", "--json"]);

    if (result.code !== 0) {
        return undefined;
    }

    try {
        const data = JSON.parse(result.stdout) as unknown;

        return Array.isArray(data) ? (data as PluginRow[]) : undefined;
    } catch {
        return undefined;
    }
}

export interface PluginRecord {
    id: string;
    url: string;
    commit: string;
    enabled: boolean;
    local: boolean;
}

/** 计算目录的确定性内容指纹(排除 .git / node_modules / __pycache__ / *.pyc / symlink / 超大文件) */
export function directoryContentHash(rootDir: string): string {
    const hash = createHash("sha256");

    if (!isDir(rootDir)) {
        return "";
    }

    function walk(current: string, relPrefix: string): void {
        const entries = readdirSync(current, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

        for (const entry of entries) {
            if (entry.name === ".git" || entry.name === "node_modules" || entry.name === "__pycache__" || entry.name.endsWith(".pyc")) {
                continue;
            }

            if (entry.isSymbolicLink()) {
                continue;
            }

            const full = join(current, entry.name);
            const rel = relPrefix === "" ? entry.name : `${relPrefix}/${entry.name}`;

            if (entry.isDirectory()) {
                hash.update(`D:${rel}\n`);
                walk(full, rel);
            } else if (entry.isFile()) {
                const st = statSync(full);

                if (st.size > MAX_LOCAL_PLUGIN_BYTES) {
                    continue;
                }

                hash.update(`F:${rel}:${st.mode & 0o777}:`);
                hash.update(readFileSync(full));
                hash.update("\n");
            }
        }
    }

    walk(rootDir, "");

    return hash.digest("hex");
}

export interface PluginsSnapshot {
    readonly known: boolean;
    readonly pluginsJson: string;
    readonly localHashes: ReadonlyMap<string, string>;
}

/** 仅在内存采集 plugins.json 内容与本地插件目录哈希(零临时拷贝,供 status/dirty 判定用) */
export async function collectPluginsSnapshotAsync(): Promise<PluginsSnapshot> {
    const listing = await listPluginsAsync();

    if (!listing) {
        return { known: false, pluginsJson: "[]\n", localHashes: new Map() };
    }

    const skip = skipSet();
    const candidates: { id: string; enabled: boolean; dir: string }[] = [];

    for (const row of listing) {
        if (row.firstParty === true || typeof row.id !== "string") {
            continue;
        }

        const id = row.id;

        if (skip.has(id) || !validPluginId(id) || id === PLUGIN_ID) {
            continue;
        }

        candidates.push({ id, enabled: row.enabled === true, dir: pluginDir(id) });
    }

    const records: PluginRecord[] = [];
    const localHashes = new Map<string, string>();

    await Promise.all(
        candidates.map(async ({ id, enabled, dir }) => {
            let url: string | undefined;
            let rev: string | undefined;

            if (isDir(`${dir}/.git`)) {
                const [u, r] = await Promise.all([
                    gitOutAsync(["-C", dir, "remote", "get-url", "origin"]),
                    gitOutAsync(["-C", dir, "rev-parse", "--verify", "HEAD"]),
                ]);

                url = u;
                rev = isFullSha(r) ? r : undefined;
            }

            if (url && httpsPluginUrl(url) && rev) {
                records.push({ id, url, commit: rev, enabled, local: false });
            } else if (isDir(dir)) {
                localHashes.set(id, directoryContentHash(dir));
                records.push({ id, url: "", commit: "", enabled, local: true });
            }
        }),
    );

    records.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

    return {
        known: true,
        pluginsJson: `${JSON.stringify(records, undefined, 2)}\n`,
        localHashes,
    };
}

export function exportPlugins(dest: string, mode: "apply" | "check"): boolean {
    const listing = listPlugins();

    if (!listing) {
        if (mode === "check") {
            return false;
        }

        if (isFile(`${dest}/plugins.json`)) {
            log.warn("插件清单不可用;保留现有 plugins.json");

            return true;
        }

        writeFileSync(`${dest}/plugins.json`, "[]\n");
        log.warn("插件清单不可用;写入了空的 plugins.json");

        return true;
    }

    if (mode === "apply") {
        rmrf(`${dest}/plugins-local`);
    }

    const skip = skipSet();
    const records: PluginRecord[] = [];

    for (const row of listing) {
        if (row.firstParty === true || typeof row.id !== "string") {
            continue;
        }

        const id = row.id;

        if (skip.has(id)) {
            log.info(`插件 ${id} 在 plugins-skip 里;不导出`);
            continue;
        }

        if (!validPluginId(id) || id === PLUGIN_ID) {
            continue;
        }

        const enabled = row.enabled === true;
        const dir = pluginDir(id);
        let url: string | undefined;
        let rev: string | undefined;

        if (isDir(`${dir}/.git`)) {
            url = gitOut(["-C", dir, "remote", "get-url", "origin"]);
            rev = gitOut(["-C", dir, "rev-parse", "--verify", "HEAD"]);

            if (!isFullSha(rev)) {
                rev = undefined;
            }
        }

        if (url && httpsPluginUrl(url) && rev) {
            records.push({ id, url, commit: rev, enabled, local: false });
        } else if (isDir(dir)) {
            copyLocalPlugin(dir, `${dest}/plugins-local/${id}`);
            records.push({ id, url: "", commit: "", enabled, local: true });
        }
    }

    records.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    writeFileSync(`${dest}/plugins.json`, `${JSON.stringify(records, undefined, 2)}\n`);

    return true;
}

export function copyLocalPlugin(src: string, dest: string): void {
    mkdirSync(dest, { recursive: true });
    rsync([
        "-a",
        "--delete",
        `--max-size=${MAX_FILE_SIZE}`,
        "--exclude",
        ".git/",
        "--exclude",
        "node_modules/",
        "--exclude",
        "__pycache__/",
        "--exclude",
        "*.pyc",
        `${src}/`,
        `${dest}/`,
    ]);

    const find = resolveTool("find");
    const out = find ? capture(find, [dest, "-type", "l", "-print"]).stdout : "";

    for (const line of out.split("\n")) {
        if (line !== "") {
            try {
                unlinkSync(line);
                log.warn(`从插件快照移除符号链接: ${line.slice(dest.length + 1)}`);
            } catch {
                // 忽略
            }
        }
    }
}

export function installMissingPlugins(mirror: string, allowExec: boolean): boolean {
    const file = `${mirror}/plugins.json`;

    if (!isFile(file)) {
        return true;
    }

    if (!allowExec) {
        log.warn("跳过插件安装;可执行内容恢复需要可信签名");

        return true;
    }

    let data: unknown;

    try {
        data = JSON.parse(readTextFile(file) ?? "[]");
    } catch {
        die("plugins.json 不是合法 JSON");
    }

    if (!Array.isArray(data)) {
        die("plugins.json 必须是数组");
    }

    const skip = skipSet();
    let failed = false;
    let installedAny = false;

    for (const row of data as Record<string, unknown>[]) {
        const id = typeof row["id"] === "string" ? row["id"] : "";
        const url = typeof row["url"] === "string" ? row["url"] : "";
        const rev = typeof row["commit"] === "string" ? row["commit"] : "";
        const enabled = row["enabled"] === true;

        if (!validPluginId(id)) {
            log.warn("跳过 id 非法的插件");
            continue;
        }

        if (id === PLUGIN_ID) {
            continue;
        }

        if (skip.has(id)) {
            log.info(`插件 ${id} 在 plugins-skip 里;不安装`);
            continue;
        }

        const dest = pluginDir(id);

        if (isDir(dest)) {
            if (rev !== "" && isDir(`${dest}/.git`)) {
                const head = gitOut(["-C", dest, "rev-parse", "--verify", "HEAD"]);

                if (head !== rev) {
                    log.warn(`插件 ${id} 当前在 ${head ?? "unknown"},快照记录 ${rev};保持不动`);
                }
            }

            continue;
        }

        const tmp = `${mktempDir()}`;
        let okToInstall = false;

        if ((httpsPluginUrl(url) || localPluginUrl(url)) && isFullSha(rev)) {
            if (!git(["clone", "--quiet", "--no-checkout", url, `${tmp}/plugin`])) {
                log.warn(`克隆插件 ${id} 失败(${url})`);
                rmrf(tmp);
                failed = true;
                continue;
            }

            if (!git(["-C", `${tmp}/plugin`, "checkout", "--quiet", "--detach", rev])) {
                log.warn(`插件 ${id} 不含 commit ${rev}`);
                rmrf(tmp);
                failed = true;
                continue;
            }

            if (gitOut(["-C", `${tmp}/plugin`, "rev-parse", "--verify", "HEAD"]) !== rev) {
                log.warn(`插件 ${id} 检出的不是 ${rev}`);
                rmrf(tmp);
                failed = true;
                continue;
            }

            okToInstall = true;
        } else if (row["local"] === true && isDir(`${mirror}/plugins-local/${id}`)) {
            mkdirSync(`${tmp}/plugin`, { recursive: true });
            rsync(["-a", `${mirror}/plugins-local/${id}/`, `${tmp}/plugin/`]);
            okToInstall = true;
        } else {
            log.warn(`不安装插件 ${id};既没有钉住的 https commit 也没有本地快照`);
            rmrf(tmp);
            continue;
        }

        if (okToInstall) {
            if (!omarchy(["plugin", "validate", `${tmp}/plugin`])) {
                log.warn(`插件 ${id} 校验失败;不安装`);
                rmrf(tmp);
                failed = true;
                continue;
            }

            mkdirSync(`${HOME}/.config/omarchy/plugins`, { recursive: true });
            rmrf(dest);

            const mv = resolveTool("mv");

            if (!mv || capture(mv, [`${tmp}/plugin`, dest]).code !== 0) {
                log.warn(`移动插件 ${id} 到 ${dest} 失败`);
                rmrf(tmp);
                failed = true;
                continue;
            }

            rmrf(tmp);
            log.info(`已安装插件 ${id}`);
            installedAny = true;

            if (enabled && process.env["OMARSYNC_SKIP_LIVE"] !== "1" && !omarchy(["plugin", "enable", id])) {
                log.warn(`启用插件 ${id} 失败`);
            }
        }
    }

    if (installedAny && process.env["OMARSYNC_SKIP_LIVE"] !== "1" && resolveTool("omarchy-shell")) {
        if (!omarchyShell(["shell", "rescanPlugins"])) {
            log.warn("shell 插件重扫失败");
        }
    }

    return !failed;
}
