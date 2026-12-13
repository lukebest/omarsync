import { homedir } from "node:os";
import { join } from "node:path";

import { capture, captureAsync, isDir, resolveTool } from "./exec";
import { gitOut } from "./git";
import { die, log } from "./log";
import { assignments } from "./proxy";
import { isFullSha } from "./trust";

// mise dot 的封装:track/untrack/exclude/save/sync/pull/status/history。
// 提供异步只读查询与过滤逻辑,彻底避免只读 status 污染检查点历史。

export function available(): boolean {
    return resolveTool("mise") !== undefined;
}

function miseBin(): string {
    const bin = resolveTool("mise");

    if (!bin) {
        die("mise 未安装。运行: omarchy pkg add mise");
    }

    return bin;
}

export function historyRepo(): string {
    return join(homedir(), ".local", "state", "mise", "history", "repo.git");
}

function miseCapture(args: readonly string[], mergeStderr = false): { ok: boolean; out: string } {
    const result = capture(miseBin(), ["dot", ...args], assignments());

    return { ok: result.code === 0, out: mergeStderr ? result.stdout + result.stderr : result.stdout };
}

async function miseCaptureAsync(
    args: readonly string[],
    mergeStderr = false,
    timeoutMs = 60_000,
): Promise<{ ok: boolean; out: string }> {
    const result = await captureAsync(miseBin(), ["dot", ...args], assignments(), timeoutMs);

    return { ok: result.code === 0, out: mergeStderr ? result.stdout + result.stderr : result.stdout };
}

export function featureOk(): boolean {
    return miseCapture(["status", "-J"]).ok;
}

export interface MiseHistorySync {
    readonly origin?: unknown;
    readonly branch?: unknown;
    readonly pending_applications?: readonly unknown[];
    readonly conflicts?: readonly unknown[];
    readonly last_error?: unknown;
}

export interface MiseStatus {
    readonly edits?: readonly unknown[];
    readonly history?: {
        readonly enabled?: unknown;
        readonly tracked_entries?: unknown;
        readonly unsaved?: readonly unknown[];
        readonly sync?: MiseHistorySync;
    };
    readonly [key: string]: unknown;
}

export function status(): MiseStatus | undefined {
    const { ok, out } = miseCapture(["status", "-J"]);

    if (!ok) {
        return undefined;
    }

    try {
        return JSON.parse(out) as MiseStatus;
    } catch {
        return undefined;
    }
}

export async function statusAsync(): Promise<MiseStatus | undefined> {
    const bin = resolveTool("mise");

    if (!bin) {
        return undefined;
    }

    const res = await captureAsync(bin, ["dot", "status", "-J"], assignments(), 30_000);

    if (res.code !== 0) {
        return undefined;
    }

    try {
        return JSON.parse(res.stdout) as MiseStatus;
    } catch {
        return undefined;
    }
}

interface MisePaths {
    readonly entries?: readonly { readonly path?: string }[];
    readonly exclude?: readonly string[];
}

function pathsJson(): MisePaths | undefined {
    const { ok, out } = miseCapture(["paths", "-J"]);

    if (!ok) {
        return undefined;
    }

    try {
        return JSON.parse(out) as MisePaths;
    } catch {
        return undefined;
    }
}

export function pathsSnapshot(): { tracked: Set<string>; excludes: Set<string> } {
    const data = pathsJson();
    const tracked = new Set<string>();

    for (const entry of data?.entries ?? []) {
        if (typeof entry.path === "string") {
            tracked.add(entry.path.replace(/^~\//, ""));
        }
    }

    const excludes = new Set<string>(data?.exclude ?? []);

    return { tracked, excludes };
}

export function trackedRels(): Set<string> {
    return pathsSnapshot().tracked;
}

export function currentExcludes(): string[] {
    return [...pathsSnapshot().excludes];
}

export function track(rel: string): boolean {
    return miseCapture(["track", "-y", `~/${rel}`]).ok;
}

export function untrack(rel: string): boolean {
    return miseCapture(["untrack", `~/${rel}`]).ok;
}

export function excludeAdd(glob: string): boolean {
    return miseCapture(["exclude", glob]).ok;
}

export function excludeDel(glob: string): boolean {
    return miseCapture(["include", glob]).ok;
}

export function save(description?: string): boolean | undefined {
    const args = ["save"];

    if (description && description !== "") {
        args.push("-d", description);
    }

    const { ok, out } = miseCapture(args, true);

    if (!ok) {
        return undefined;
    }

    return !out.includes("nothing changed");
}

/** 最新检查点的 commit 与 tree.snapshot */
export function headCheckpoint(): { commit: string; snapshot: string } | undefined {
    const { ok, out } = miseCapture(["history", "ls", "-J", "-n", "1"]);

    if (!ok) {
        return undefined;
    }

    try {
        const data = JSON.parse(out) as { commit?: string; tree?: { snapshot?: string } }[];
        const commit = data[0]?.commit;
        const snapshot = data[0]?.tree?.snapshot;

        if (isFullSha(commit) && isFullSha(snapshot)) {
            return { commit, snapshot };
        }

        return undefined;
    } catch {
        return undefined;
    }
}

export function headSnapshot(): string | undefined {
    return headCheckpoint()?.snapshot;
}

function normOrigin(url: string): string {
    return url.replace(/\/+$/, "").replace(/\.git$/, "");
}

export function originInfoFromStatus(st: MiseStatus | undefined): { origin: string; branch: string } {
    const syncInfo = st?.history?.sync;

    return {
        origin: typeof syncInfo?.origin === "string" ? syncInfo.origin : "",
        branch: typeof syncInfo?.branch === "string" ? syncInfo.branch : "",
    };
}

export function originUrl(cachedStatus?: MiseStatus): string {
    const info = originInfoFromStatus(cachedStatus ?? status());

    if (info.origin !== "") {
        return info.origin;
    }

    if (cachedStatus?.history?.sync) {
        return "";
    }

    const { out } = miseCapture(["status"], true);
    const line = /Setup repository: ([^\n]+)/.exec(out)?.[1]?.trim();

    if (line && !line.startsWith("none")) {
        return line;
    }

    const repo = /Repository\n\s*([^\n]+)/.exec(out)?.[1]?.trim();

    return repo && !repo.startsWith("none") ? repo : "";
}

export function originBranch(cachedStatus?: MiseStatus): string {
    return originInfoFromStatus(cachedStatus ?? status()).branch;
}

export function originConnected(cachedStatus?: MiseStatus): boolean {
    return originUrl(cachedStatus) !== "";
}

export function originMatches(url: string, branch: string, cachedStatus?: MiseStatus): boolean {
    const st = cachedStatus ?? status();
    const got = normOrigin(originUrl(st));

    if (got === "" || got !== normOrigin(url)) {
        return false;
    }

    const gotBranch = originBranch(st);

    return branch === "" || gotBranch === "" || gotBranch === branch;
}

export function connect(url: string, branch: string): { ok: boolean; out: string } {
    if (url === "") {
        return { ok: false, out: "metadata repository is not configured" };
    }

    if (originMatches(url, branch)) {
        return { ok: true, out: "" };
    }

    return originSet(url, branch);
}

export function originSet(url: string, branch = "main"): { ok: boolean; out: string } {
    return miseCapture(["origin", "set", url, "--branch", branch, "--sync", "manual", "-y"], true);
}

export function sync(fetchOnly: boolean): { ok: boolean; out: string } {
    const args = ["sync"];

    if (fetchOnly) {
        args.push("--fetch-only");
    }

    const first = miseCapture(args, true);

    if (first.ok || fetchOnly || !first.out.includes("allow-plaintext-history")) {
        return first;
    }

    log.warn("mise 因某次保存看起来像密钥而拒绝发布;私有历史仍然发布");

    return miseCapture([...args, "--allow-plaintext-history"], true);
}

export async function syncAsync(fetchOnly: boolean): Promise<{ ok: boolean; out: string }> {
    const args = ["sync"];

    if (fetchOnly) {
        args.push("--fetch-only");
    }

    const first = await miseCaptureAsync(args, true, 60_000);

    if (first.ok || fetchOnly || !first.out.includes("allow-plaintext-history")) {
        return first;
    }

    return miseCaptureAsync([...args, "--allow-plaintext-history"], true, 60_000);
}

export interface PullOptions {
    readonly dryRun?: boolean;
    readonly takeRemoteAll?: boolean;
    readonly keepLocalAll?: boolean;
}

/** 签名提交里的 miseHead 是检查点的 tree。找到对应的 commit(优先本地 HEAD 链,其次远端历史)。 */
export function commitForSnapshot(snapshot: string): string | undefined {
    const repo = historyRepo();

    if (!isFullSha(snapshot) || !isDir(repo)) {
        return undefined;
    }

    const out = gitOut(["--git-dir", repo, "log", "--all", "--format=%H %T"]);

    if (!out) {
        return undefined;
    }

    for (const line of out.split("\n")) {
        const [commit, tree] = line.split(" ");

        if (tree === snapshot && isFullSha(commit)) {
            return commit;
        }
    }

    return undefined;
}

/** 本地 HEAD 是否包含目标 commit */
export function isAncestorInHistory(ancestor: string, descendant = "HEAD"): boolean {
    const repo = historyRepo();

    if (!isDir(repo) || !isFullSha(ancestor)) {
        return false;
    }

    const gitBin = resolveTool("git");

    if (!gitBin) {
        return false;
    }

    return capture(gitBin, ["--git-dir", repo, "merge-base", "--is-ancestor", ancestor, descendant]).code === 0;
}

/** 远端 setup 跟踪分支当前指向的树哈希 */
export function originSetupTree(): string | undefined {
    const repo = historyRepo();

    if (!isDir(repo)) {
        return undefined;
    }

    const tree = gitOut(["--git-dir", repo, "rev-parse", "--verify", "--quiet", "refs/remotes/origin/setup^{tree}"]);

    return isFullSha(tree) ? tree : undefined;
}

export function rollbackTo(commit: string, dryRun = false): { ok: boolean; out: string } {
    const args = ["rollback", "--to", `commit:${commit}`, "--all", "-y"];

    if (dryRun) {
        args.push("--dry-run");
    }

    return miseCapture(args, true);
}

export function pull(options: PullOptions = {}): { ok: boolean; out: string } {
    const args = ["pull", "-y"];

    if (options.takeRemoteAll) {
        args.push("--take-remote-all");
    } else if (options.keepLocalAll) {
        args.push("--keep-local-all");
    }

    if (options.dryRun) {
        args.push("--dry-run");
    }

    return miseCapture(args, true);
}

export function conflicts(): { ok: boolean; out: string } {
    return miseCapture(["conflicts"], true);
}

/** 当前未保存编辑相对于最新检查点的 patch diff(供 push 审阅用) */
export function historyDiffPatch(): string {
    return miseCapture(["history", "diff", "--patch"], false).out;
}

export function diff(): { ok: boolean; out: string } {
    return miseCapture(["diff"], true);
}

/** 剥掉 ~/ 前缀并过滤掉 mise 内部元数据文件 */
function normalizeRel(raw: unknown): string | undefined {
    if (typeof raw !== "string") {
        return undefined;
    }

    const rel = raw.replace(/^~\//, "").replace(/^home\//, "").trim();

    if (rel === "" || rel === ".mise-history" || rel.startsWith(".mise-history/")) {
        return undefined;
    }

    return rel;
}

/** 从只读 status -J 解析未保存编辑的文件列表(绝不触发 save) */
export function unsavedFiles(st: MiseStatus | undefined): string[] {
    const out: string[] = [];
    const seen = new Set<string>();

    for (const item of st?.history?.unsaved ?? []) {
        const rel = normalizeRel(item);

        if (rel && !seen.has(rel)) {
            seen.add(rel);
            out.push(rel);
        }
    }

    return out;
}

/** 从只读 status -J 解析同步冲突路径列表 */
export function conflictPaths(st: MiseStatus | undefined): string[] {
    const out: string[] = [];
    const seen = new Set<string>();

    for (const item of st?.history?.sync?.conflicts ?? []) {
        const raw = Array.isArray(item) ? item[0] : item;
        const rel = normalizeRel(raw);

        if (rel && !seen.has(rel)) {
            seen.add(rel);
            out.push(rel);
        }
    }

    return out;
}

/** 从只读 status -J 解析待应用文件列表 */
export function pendingIncomingPaths(st: MiseStatus | undefined): string[] {
    const out: string[] = [];
    const seen = new Set<string>();

    for (const item of st?.history?.sync?.pending_applications ?? []) {
        if (typeof item !== "string" || (!item.startsWith("~/") && !item.startsWith("home/"))) {
            continue;
        }

        const rel = normalizeRel(item);

        if (rel && !seen.has(rel)) {
            seen.add(rel);
            out.push(rel);
        }
    }

    return out;
}

/** 本地历史 HEAD 相对于 refs/remotes/origin/setup 尚未推送的检查点数与改动文件 */
export function unpublishedLocalState(): { count: number; files: string[] } {
    const repo = historyRepo();

    if (!isDir(repo)) {
        return { count: 0, files: [] };
    }

    const head = gitOut(["--git-dir", repo, "rev-parse", "--verify", "--quiet", "HEAD"]);

    if (!isFullSha(head)) {
        return { count: 0, files: [] };
    }

    const remote = gitOut(["--git-dir", repo, "rev-parse", "--verify", "--quiet", "refs/remotes/origin/setup"]);
    const range = isFullSha(remote) ? `${remote}..HEAD` : "HEAD";
    const countRaw = gitOut(["--git-dir", repo, "rev-list", "--count", range]) ?? "0";
    const count = Number(countRaw) || 0;

    if (count === 0) {
        return { count: 0, files: [] };
    }

    const diffRaw = isFullSha(remote)
        ? gitOut(["--git-dir", repo, "diff", "--name-only", remote, "HEAD", "--", "home"]) ?? ""
        : gitOut(["--git-dir", repo, "ls-tree", "-r", "--name-only", "HEAD", "--", "home"]) ?? "";

    const files: string[] = [];
    const seen = new Set<string>();

    for (const line of diffRaw.split("\n")) {
        const rel = normalizeRel(line);

        if (rel && !seen.has(rel)) {
            seen.add(rel);
            files.push(rel);

            if (files.length >= 30) {
                break;
            }
        }
    }

    return { count, files };
}

export function incomingPending(cachedStatus?: MiseStatus): boolean {
    if (!available()) {
        return false;
    }

    const st = cachedStatus ?? status();

    if ((st?.history?.sync?.pending_applications?.length ?? 0) > 0) {
        return true;
    }

    if (cachedStatus?.history?.sync) {
        return false;
    }

    const { out } = miseCapture(["status"], true);

    if (/incoming change\(s\) pending/.test(out)) {
        return true;
    }

    const n = /(\d+)\s+incoming/.exec(out)?.[1];

    return n !== undefined && n !== "0";
}
