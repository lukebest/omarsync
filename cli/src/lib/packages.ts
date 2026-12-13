import { mkdirSync, writeFileSync } from "node:fs";

import { pathMtimeKey, readJsonCache, writeJsonCache } from "../core/cache";
import { capture, captureAsync, isFile, resolveTool, run } from "./exec";
import { die, log, readTextFile } from "./log";
import { omarchy } from "./omarchy";
import { paths } from "./paths";

// pacman / AUR / Flatpak 清单的并发导出(带 mtime 缓存)与批量安装(单次 pacman -Qq)。

function pacmanBin(): string | undefined {
    return resolveTool("pacman");
}

function flatpakBin(): string | undefined {
    return resolveTool("flatpak");
}

function flatpak(args: readonly string[]): boolean {
    const bin = flatpakBin();

    if (!bin) {
        die("flatpak 不在可信目录里");
    }

    return run(bin, args);
}

function flatpakCapture(args: readonly string[]): { ok: boolean; out: string } {
    const bin = flatpakBin();

    if (!bin) {
        die("flatpak 不在可信目录里");
    }

    const result = capture(bin, args);

    return { ok: result.code === 0, out: result.stdout };
}

export function flatpakRemoteUrlOk(url: string): boolean {
    return url.length <= 300 && /^https:\/\/[A-Za-z0-9._~:/?#&=%+-]+$/.test(url) && !url.includes("..");
}

interface PackageMetaCache {
    readonly pacmanStamp: string;
    readonly pacmanTxt: string;
    readonly aurTxt: string;
}

function pacmanStamp(): string {
    return `${pathMtimeKey("/var/lib/pacman/local")}:${pathMtimeKey("/var/lib/pacman/sync")}`;
}

export interface CollectedPackages {
    readonly pacmanTxt: string;
    readonly aurTxt: string;
    readonly flatpakTxt: string;
}

/** 并发采集本机包清单(pacman 走 mtime 缓存;flatpak 单次批量查询) */
export async function collectPackagesAsync(): Promise<CollectedPackages> {
    const pacman = pacmanBin();
    const flatpakExe = flatpakBin();

    const stamp = pacman ? pacmanStamp() : "none";
    const cached = pacman ? readJsonCache<PackageMetaCache>(paths.metaCache) : undefined;
    const cacheHit = Boolean(cached && cached.pacmanStamp === stamp);

    const [pacRes, aurRes, remotesRes, appsRes] = await Promise.all([
        pacman && !cacheHit ? captureAsync(pacman, ["-Qqen"]) : Promise.resolve(undefined),
        pacman && !cacheHit ? captureAsync(pacman, ["-Qqem"]) : Promise.resolve(undefined),
        flatpakExe ? captureAsync(flatpakExe, ["remotes", "--user", "--columns=name,url"]) : Promise.resolve(undefined),
        flatpakExe
            ? captureAsync(flatpakExe, ["list", "--user", "--app", "--columns=application,origin,branch,commit"])
            : Promise.resolve(undefined),
    ]);

    let pacmanTxt = "";
    let aurTxt = "";

    if (pacman) {
        if (cacheHit && cached) {
            pacmanTxt = cached.pacmanTxt;
            aurTxt = cached.aurTxt;
        } else {
            pacmanTxt = pacRes?.stdout ?? "";
            aurTxt = aurRes?.stdout ?? "";
            writeJsonCache(paths.metaCache, { pacmanStamp: stamp, pacmanTxt, aurTxt } satisfies PackageMetaCache);
        }
    }

    const flatpakTxt = formatFlatpakLines(remotesRes?.stdout ?? "", appsRes?.stdout ?? "");

    return { pacmanTxt, aurTxt, flatpakTxt };
}

function formatFlatpakLines(remotesOut: string, appsOut: string): string {
    if (appsOut.trim() === "") {
        return "";
    }

    const remoteUrls = new Map<string, string>();

    for (const line of remotesOut.split("\n")) {
        const match = /^(\S+)\s+(\S+)/.exec(line);

        if (match && /^[A-Za-z0-9._-]+$/.test(match[1]!)) {
            remoteUrls.set(match[1]!, flatpakRemoteUrlOk(match[2]!) ? match[2]! : "");
        }
    }

    const lines: string[] = [];

    for (const line of appsOut.split("\n")) {
        const cols = line.split(/\s+/).filter(Boolean);

        if (cols.length < 3) {
            continue;
        }

        const [app, origin, branch, rawCommit = ""] = cols;

        if (!/^[A-Za-z0-9._-]+$/.test(app!) || !/^[A-Za-z0-9._-]+$/.test(origin!) || !/^[A-Za-z0-9._-]+$/.test(branch!)) {
            continue;
        }

        const commit = /^[0-9a-f]{64}$/.test(rawCommit) ? rawCommit : "";

        lines.push([app, origin, branch, commit, remoteUrls.get(origin!) ?? ""].join("\t"));
    }

    return lines.length > 0 ? `${lines.join("\n")}\n` : "";
}

export async function exportPackagesAsync(dest: string): Promise<void> {
    mkdirSync(`${dest}/packages`, { recursive: true });

    const collected = await collectPackagesAsync();

    writeFileSync(`${dest}/packages/pacman.txt`, collected.pacmanTxt);
    writeFileSync(`${dest}/packages/aur.txt`, collected.aurTxt);
    writeFileSync(`${dest}/packages/flatpak.txt`, collected.flatpakTxt);
}

/** 同步兼容入口 */
export function exportPackages(dest: string): void {
    mkdirSync(`${dest}/packages`, { recursive: true });

    const pacman = pacmanBin();

    if (pacman) {
        const stamp = pacmanStamp();
        const cached = readJsonCache<PackageMetaCache>(paths.metaCache);

        if (cached && cached.pacmanStamp === stamp) {
            writeFileSync(`${dest}/packages/pacman.txt`, cached.pacmanTxt);
            writeFileSync(`${dest}/packages/aur.txt`, cached.aurTxt);
        } else {
            const pacmanTxt = capture(pacman, ["-Qqen"]).stdout;
            const aurTxt = capture(pacman, ["-Qqem"]).stdout;

            writeFileSync(`${dest}/packages/pacman.txt`, pacmanTxt);
            writeFileSync(`${dest}/packages/aur.txt`, aurTxt);
            writeJsonCache(paths.metaCache, { pacmanStamp: stamp, pacmanTxt, aurTxt } satisfies PackageMetaCache);
        }
    } else {
        writeFileSync(`${dest}/packages/pacman.txt`, "");
        writeFileSync(`${dest}/packages/aur.txt`, "");
    }

    exportFlatpaks(dest);
}

export function exportFlatpaks(dest: string): void {
    const outPath = `${dest}/packages/flatpak.txt`;

    if (!flatpakBin()) {
        writeFileSync(outPath, "");

        return;
    }

    const remotesOut = flatpakCapture(["remotes", "--user", "--columns=name,url"]).out;
    const appsOut = flatpakCapture(["list", "--user", "--app", "--columns=application,origin,branch,commit"]).out;

    writeFileSync(outPath, formatFlatpakLines(remotesOut, appsOut));
}

function userFlatpakRemotes(): Set<string> {
    const out = flatpakCapture(["remotes", "--user", "--columns=name"]).out;
    const set = new Set<string>();

    for (const line of out.split("\n")) {
        const name = line.trim();

        if (name !== "") {
            set.add(name);
        }
    }

    return set;
}

function ensureUserFlatpakRemote(name: string, url: string, knownRemotes: Set<string>): boolean {
    if (knownRemotes.has(name)) {
        return true;
    }

    if (name === "flathub") {
        url = "https://dl.flathub.org/repo/flathub.flatpakrepo";
    }

    if (!flatpakRemoteUrlOk(url)) {
        return false;
    }

    if (flatpak(["remote-add", "--user", "--if-not-exists", name, url])) {
        knownRemotes.add(name);

        return true;
    }

    return false;
}

function validPkgName(name: string): boolean {
    return /^[A-Za-z0-9@._+%-]+$/.test(name);
}

/** 单次 pacman -Qq 获取全部已安装包名集合(从 5000ms 降至 ~18ms) */
function installedPackageSet(): Set<string> | undefined {
    const pacman = pacmanBin();

    if (!pacman) {
        return undefined;
    }

    const res = capture(pacman, ["-Qq"]);

    if (res.code !== 0) {
        return undefined;
    }

    const set = new Set<string>();

    for (const line of res.stdout.split("\n")) {
        const pkg = line.trim();

        if (pkg !== "") {
            set.add(pkg);
        }
    }

    return set;
}

function readPkgList(path: string, installed: Set<string> | undefined): string[] {
    const data = readTextFile(path);
    const pkgs: string[] = [];

    if (!data) {
        return pkgs;
    }

    for (const line of data.split("\n")) {
        const pkg = line.trim();

        if (pkg === "" || pkg.startsWith("#")) {
            continue;
        }

        if (!validPkgName(pkg)) {
            die(`拒绝异常的包名: ${pkg}`);
        }

        if (!installed || !installed.has(pkg)) {
            pkgs.push(pkg);
        }
    }

    return pkgs;
}

export function installMissingPackages(mirror: string): boolean {
    let failed = false;
    const installed = installedPackageSet();

    const official = readPkgList(`${mirror}/packages/pacman.txt`, installed);

    if (official.length > 0) {
        log.info(`安装 ${official.length} 个官方包`);

        if (!omarchy(["pkg", "add", ...official])) {
            log.warn("官方包安装失败");
            failed = true;
        }
    } else {
        log.info("官方包已全部安装");
    }

    const aur = readPkgList(`${mirror}/packages/aur.txt`, installed);

    if (aur.length > 0) {
        log.warn(`不安装 AUR 包(未钉住的构建配方): ${aur.join(" ")}`);
        log.warn("如需安装,请自己找钉住 commit 的 PKGBUILD");
    }

    if (!installMissingFlatpaks(mirror)) {
        failed = true;
    }

    return !failed;
}

export function installMissingFlatpaks(mirror: string): boolean {
    const listPath = `${mirror}/packages/flatpak.txt`;

    if (!flatpakBin() || !isFile(listPath)) {
        return true;
    }

    const raw = readTextFile(listPath) ?? "";

    if (raw.trim() === "") {
        return true;
    }

    // 预先批量查询已安装 Flatpak 及其 commit,避免逐行调用 flatpak info
    const installedCommits = new Map<string, string>();
    const listRes = flatpakCapture(["list", "--user", "--app", "--columns=application,commit"]);

    if (listRes.ok) {
        for (const line of listRes.out.split("\n")) {
            const [app, commit = ""] = line.trim().split(/\s+/);

            if (app) {
                installedCommits.set(app, commit);
            }
        }
    }

    const knownRemotes = userFlatpakRemotes();
    let failed = false;

    for (const line of raw.split("\n")) {
        const match = /^([^\t]*)\t([^\t]*)\t([^\t]*)\t([^\t]*)\t?([^\t]*)/.exec(line);

        if (!match || match[1] === "") {
            continue;
        }

        const [, app, origin, branch, commit, url] = match;

        if (!/^[A-Za-z0-9._-]+$/.test(app!)) {
            die(`拒绝异常的 flatpak id: ${app}`);
        }

        if (!/^[A-Za-z0-9._-]+$/.test(origin!)) {
            die(`拒绝异常的 flatpak origin: ${origin}`);
        }

        if (!/^[A-Za-z0-9._-]+$/.test(branch!)) {
            die(`拒绝异常的 flatpak branch: ${branch}`);
        }

        if (commit !== "" && !/^[0-9a-f]{64}$/.test(commit!)) {
            die(`拒绝异常的 flatpak commit: ${commit}`);
        }

        if (url !== "" && !flatpakRemoteUrlOk(url!)) {
            die(`拒绝异常的 flatpak remote URL(origin ${origin})`);
        }

        const existingCommit = installedCommits.get(app!);

        if (existingCommit === undefined) {
            if (!ensureUserFlatpakRemote(origin!, url!, knownRemotes)) {
                log.warn(`跳过 flatpak ${app};这台机器没有 remote ${origin} 且没有下载 URL`);
                continue;
            }

            log.info(`安装 flatpak ${app}(来自 ${origin})`);

            if (!flatpak(["install", "--user", "--noninteractive", "--app", origin!, app!])) {
                log.warn(`安装 flatpak ${app} 失败`);
                failed = true;
                continue;
            }
        }

        if (commit !== "" && existingCommit !== commit) {
            log.info(`钉住 flatpak ${app} 到 ${commit}`);

            if (!flatpak(["update", "--user", "--noninteractive", `--commit=${commit}`, app!])) {
                log.warn(`钉住 flatpak ${app} 到 ${commit} 失败`);
                failed = true;
            }
        }
    }

    return !failed;
}
