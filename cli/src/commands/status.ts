import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { bold, cyan, dim, green, red, yellow } from "@visulima/colorize";

import { isDir, resolveTool, run } from "../lib/exec";
import { ghAuthInfoAsync } from "../lib/gh";
import { gitCaptureAsync, gitOutAsync } from "../lib/git";
import { readTextFile } from "../lib/log";
import { mirrorDirtyDetailAsync } from "../lib/meta";
import * as mise from "../lib/mise";
import { dotBranch, dotRepoName } from "../lib/omarchy";
import { configGet, paths } from "../lib/paths";
import { commitSignatureState, firstApplyAvailable, isFullSha, trustedKeysPresent } from "../lib/trust";
import { displayTime, displayToken } from "../lib/util";

// status --json 聚合与 status.json 原子落盘:
//   - 4 路 Promise.all 并发采集(GitHub 认证 | mise 只读状态 | 远端单次 fetch+计数 | 内存脏检测)
//   - 彻底只读(不调用 mise.save 污染历史)
//   - 支持 --local 零网络极速刷新与 assumeLockHeld 修复锁自检死锁

export interface Status {
    schemaVersion: number;
    ghInstalled: boolean;
    loggedIn: boolean;
    user: string;
    repo: string;
    dotRepo: string;
    dotBranch: string;
    branch: string;
    initialized: boolean;
    dirty: boolean;
    behind: number | null;
    ahead: number | null;
    remoteCommit: string;
    pinnedCommit: string;
    remoteSigned: boolean;
    remoteSignature: string;
    signerFingerprint: string;
    hasTrustedKeys: boolean;
    firstApply: boolean;
    lastPush: { host: string; time: string; omarchyVersion: string };
    running: boolean;
    error: string;
    miseConnected: boolean;
    changedFiles: string[];
    conflicts: string[];
    unpublishedDotfiles: number;
    incomingDotfiles: number;
    dirtyReasons: string[];
}

export interface StatusOptions {
    readonly json?: boolean;
    readonly localOnly?: boolean;
    readonly assumeLockHeld?: boolean;
}

/** 单次 fetch + rev-list --left-right --count(localOnly 时零网络读取本地已有远程引用) */
async function readCountsAsync(
    mirror: string,
    branch: string,
    localOnly: boolean,
): Promise<{ behind: number; ahead: number; remoteSha: string } | undefined> {
    if (!localOnly) {
        const fetched = await gitCaptureAsync(
            ["-C", mirror, "fetch", "--no-tags", "--quiet", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`],
            30_000,
        );

        if (!fetched.ok) {
            const ls = await gitCaptureAsync(["-C", mirror, "ls-remote", "--exit-code", "--heads", "origin", branch], 15_000);

            if (ls.code === 2) {
                return { behind: 0, ahead: 0, remoteSha: "" };
            }

            return undefined;
        }
    }

    let sha = await gitOutAsync(["-C", mirror, "rev-parse", "--verify", "--quiet", `refs/remotes/origin/${branch}^{commit}`]);

    if (!isFullSha(sha)) {
        sha = undefined;
    }

    const head = await gitOutAsync(["-C", mirror, "rev-parse", "--verify", "--quiet", "HEAD"]);

    if (!head) {
        const remoteCount = sha ? Number((await gitOutAsync(["-C", mirror, "rev-list", "--count", sha])) ?? 0) : 0;

        return { behind: remoteCount, ahead: 0, remoteSha: sha ?? "" };
    }

    if (!sha) {
        return { behind: 0, ahead: 0, remoteSha: "" };
    }

    const lr = await gitOutAsync(["-C", mirror, "rev-list", "--left-right", "--count", `${head}...${sha}`]);

    if (!lr) {
        return { behind: 0, ahead: 0, remoteSha: sha };
    }

    const [aheadRaw, behindRaw] = lr.trim().split(/\s+/);

    return {
        ahead: Number(aheadRaw ?? 0) || 0,
        behind: Number(behindRaw ?? 0) || 0,
        remoteSha: sha,
    };
}

function isRunning(assumeLockHeld: boolean): boolean {
    if (assumeLockHeld) {
        return false;
    }

    const flock = resolveTool("flock");

    if (!flock) {
        return false;
    }

    mkdirSync(dirname(paths.lockFile), { recursive: true });

    return !run(flock, ["-n", paths.lockFile, "-c", "true"]);
}

export async function collectStatusAsync(options: StatusOptions = {}): Promise<Status> {
    const localOnly = options.localOnly === true;
    const assumeLockHeld = options.assumeLockHeld === true;
    const mirror = paths.mirrorDir;
    const mirrorReady = isDir(`${mirror}/.git`);
    const branch = configGet("BRANCH", readTextFile) ?? "main";
    const miseAvail = mise.available();

    const st: Status = {
        schemaVersion: 2,
        ghInstalled: false,
        loggedIn: false,
        user: "",
        repo: configGet("REPO", readTextFile) ?? "",
        dotRepo: dotRepoName(),
        dotBranch: dotBranch(),
        branch,
        initialized: mirrorReady,
        dirty: false,
        behind: null,
        ahead: null,
        remoteCommit: "",
        pinnedCommit: "",
        remoteSigned: false,
        remoteSignature: "none",
        signerFingerprint: "",
        hasTrustedKeys: false,
        firstApply: false,
        lastPush: { host: "", time: "", omarchyVersion: "" },
        running: isRunning(assumeLockHeld),
        error: "",
        miseConnected: false,
        changedFiles: [],
        conflicts: [],
        unpublishedDotfiles: 0,
        incomingDotfiles: 0,
        dirtyReasons: [],
    };

    const [authInfo, miseSt] = await Promise.all([
        ghAuthInfoAsync(),
        miseAvail ? mise.statusAsync() : Promise.resolve(undefined),
    ]);

    st.ghInstalled = authInfo.installed;
    st.loggedIn = authInfo.loggedIn;
    st.user = authInfo.user;

    if (miseAvail) {
        st.miseConnected = mise.originConnected(miseSt);
        st.conflicts = mise.conflictPaths(miseSt);
        st.incomingDotfiles = mise.pendingIncomingPaths(miseSt).length;
    }

    if (!mirrorReady) {
        return st;
    }

    const metaRaw = readTextFile(join(mirror, "omarsync.json"));

    if (metaRaw) {
        try {
            const data = JSON.parse(metaRaw) as Record<string, unknown>;

            st.lastPush.host = displayToken(data.host);
            st.lastPush.time = displayTime(data.pushedAt);
            st.lastPush.omarchyVersion = displayToken(data.omarchyVersion);
        } catch {
            // 元数据损坏不算致命
        }
    }

    if (st.running) {
        return st;
    }

    // 并发跑:镜像脏检测 | 远端提交计数 | 镜像是否 detached HEAD
    const [metaDirtyRes, counts, symRef] = await Promise.all([
        mirrorDirtyDetailAsync(mirror),
        readCountsAsync(mirror, st.branch, localOnly),
        gitCaptureAsync(["-C", mirror, "symbolic-ref", "-q", "HEAD"]),
    ]);

    const unsaved = miseAvail ? mise.unsavedFiles(miseSt) : [];
    const unpublished = miseAvail ? mise.unpublishedLocalState() : { count: 0, files: [] };

    st.unpublishedDotfiles = unpublished.count;

    const reasons = [...metaDirtyRes.reasons];
    const changedSet = new Set<string>([...unsaved, ...unpublished.files]);

    if (changedSet.size > 0 || unpublished.count > 0) {
        if (!reasons.includes("files")) {
            reasons.unshift("files");
        }
    }

    st.changedFiles = [...changedSet].slice(0, 30);
    st.dirtyReasons = reasons;
    st.dirty = metaDirtyRes.dirty || st.changedFiles.length > 0 || unpublished.count > 0;

    if (counts) {
        st.behind = counts.behind;
        st.ahead = counts.ahead;

        if (isFullSha(counts.remoteSha)) {
            st.remoteCommit = counts.remoteSha;
            st.hasTrustedKeys = trustedKeysPresent();

            const { state, fingerprint } = commitSignatureState(mirror, counts.remoteSha);

            st.remoteSignature = state;
            st.signerFingerprint = fingerprint;
            st.remoteSigned = state === "trusted";
            st.firstApply = firstApplyAvailable();
        }
    } else if (!localOnly) {
        st.error = "could not fetch origin";
    }

    if (!symRef.ok) {
        const head = await gitOutAsync(["-C", mirror, "rev-parse", "--verify", "--quiet", "HEAD"]);

        if (isFullSha(head)) {
            st.pinnedCommit = head;
        }
    }

    if (st.conflicts.length > 0 && st.error === "") {
        st.error = `${st.conflicts.length} dotfile conflict(s)`;
    }

    return st;
}

/** 原子落盘 status.json(写临时文件后 rename,避免面板 FileView 读到半截 JSON) */
function writeJson(st: Status): string {
    const text = JSON.stringify(st);

    mkdirSync(paths.stateDir, { recursive: true });

    const tmp = `${paths.statusJson}.tmp.${process.pid}`;

    writeFileSync(tmp, `${text}\n`);
    renameSync(tmp, paths.statusJson);

    return text;
}

export async function executeStatus(options: StatusOptions = {}): Promise<Status> {
    const st = await collectStatusAsync(options);
    const text = writeJson(st);

    if (options.json) {
        process.stdout.write(`${text}\n`);

        return st;
    }

    const githubState = st.loggedIn ? green(st.user || "signed in") : st.ghInstalled ? yellow("未登录") : red("未安装 gh");
    const syncText =
        st.conflicts.length > 0
            ? red(`${st.conflicts.length} 个冲突待解决`)
            : st.dirty && (st.behind ?? 0) > 0
              ? yellow("本地有改动且远程有新提交")
              : st.dirty
                ? yellow(`有本地改动 (${st.dirtyReasons.join(", ") || "files"})`)
                : (st.behind ?? 0) > 0
                  ? cyan(`落后远程 ${st.behind} 个提交`)
                  : (st.ahead ?? 0) > 0
                    ? yellow(`领先远程 ${st.ahead} 个提交`)
                    : green("已同步");

    process.stdout.write(`${bold("Omarsync 状态")}\n`);
    process.stdout.write(`  GitHub    : ${githubState}\n`);
    process.stdout.write(`  仓库      : ${st.repo === "" ? dim("<未设置>") : st.repo} (${st.branch} / ${st.dotBranch})\n`);
    process.stdout.write(`  镜像      : ${st.initialized ? green("就绪") : yellow("未初始化")}\n`);
    process.stdout.write(`  mise dot  : ${st.miseConnected ? green("已连接") : yellow("未连接")}\n`);
    process.stdout.write(`  同步状态  : ${syncText}\n`);

    if (st.changedFiles.length > 0) {
        process.stdout.write(`  改动文件  : ${st.changedFiles.slice(0, 8).join(", ")}${st.changedFiles.length > 8 ? ` (+${st.changedFiles.length - 8})` : ""}\n`);
    }

    if (st.remoteCommit !== "") {
        const sigColor = st.remoteSigned ? green(st.remoteSignature) : st.remoteSignature === "untrusted" ? yellow("untrusted") : red("none");

        process.stdout.write(`  远程提交  : ${st.remoteCommit.slice(0, 12)} (${sigColor}${st.signerFingerprint ? ` ${st.signerFingerprint}` : ""})\n`);
    }

    if (st.lastPush.time !== "") {
        process.stdout.write(`  上次推送  : ${st.lastPush.time} (${st.lastPush.host})\n`);
    }

    if (st.error !== "") {
        process.stdout.write(`  ${red("错误")}      : ${st.error}\n`);
    }

    return st;
}
