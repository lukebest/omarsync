import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { ensureDotfilesConnected } from "../lib/dotfiles-sync";
import { isDir } from "../lib/exec";
import { gh, ghCapture, ghInstalled, ghLoggedIn, githubUser } from "../lib/gh";
import { git, gitOut } from "../lib/git";
import { die, log, readTextFile } from "../lib/log";
import * as mise from "../lib/mise";
import { dotBranch, dotOriginUrl, ensureIdentity } from "../lib/omarchy";
import { paths } from "../lib/paths";
import { ensureLocalScope, readScope, reconcile } from "../lib/scope";
import { checkoutPinnedCommit } from "../lib/trust";
import { configSet } from "../lib/util";
import { executeStatus } from "./status";

// init:创建/连接元数据仓库与 dotfiles 仓库,钉住已有提交。
// 注意:连接 dotfiles 分支时只做 fetch,绝不未审阅/未备份就 pull 覆盖本机活配置!

function validRepoName(name: string): boolean {
    return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(name);
}

/** 把 mise 连到元数据仓库的 dotfiles 分支(幂等,只抓取不写活文件) */
export function ensureDotfilesRepo(): void {
    if (!mise.available()) {
        log.warn("mise 未安装;跳过 dotfiles 分支。运行: omarchy pkg add mise");

        return;
    }

    const url = dotOriginUrl();
    const branch = dotBranch();

    if (url === "") {
        log.warn("元数据仓库未配置;跳过 dotfiles 分支");

        return;
    }

    if (mise.originMatches(url, branch)) {
        return;
    }

    let connected = ensureDotfilesConnected();

    if (!connected.ok && connected.out.includes("has no branch")) {
        const history = join(homedir(), ".local/state/mise/history/repo.git");

        if (isDir(history) && gitOut(["--git-dir", history, "rev-parse", "--verify", "--quiet", "HEAD"])) {
            log.info(`从本机 mise 历史创建分支 ${branch}`);

            if (git(["--git-dir", history, "push", url, `HEAD:refs/heads/${branch}`])) {
                connected = mise.originSet(url, branch);
            }
        }
    }

    if (!connected.ok) {
        log.warn(`无法连接 mise dot origin ${url}`);

        if (connected.out.trim() !== "") {
            log.warn(connected.out);
        }

        return;
    }

    log.ok(`已连接 mise dot origin ${url} 分支 ${branch}`);

    const st = mise.status();

    if (mise.incomingPending(st)) {
        log.info("检测到远端 dotfiles 已有历史;运行 `omarsync apply` 审阅后再恢复文件");
    } else if ((st?.history?.tracked_entries ?? 0) === 0) {
        // 仅第一台空白机器从 scope 建立跟踪
        reconcile(readScope(paths.scopeFile));
    }
}

export async function executeInit(repoArg: string | undefined): Promise<void> {
    let repo = repoArg ?? "";

    const user = githubUser();

    if (!process.env["OMARSYNC_ORIGIN"]) {
        if (!ghInstalled()) {
            die("GitHub CLI 未安装。运行: omarchy pkg add github-cli");
        }

        if (!ghLoggedIn()) {
            die("未登录 GitHub。运行: omarsync login");
        }

        if (!user) {
            die("读取不到 GitHub 用户");
        }

        if (repo === "") {
            repo = `${user}/omarchy-config`;
        }

        if (!validRepoName(repo)) {
            die(`仓库名必须形如 owner/name: ${repo}`);
        }

        if (!ghCapture(["repo", "view", repo]).ok) {
            const [owner, name] = repo.split("/");

            if (owner !== user) {
                die(`仓库 ${repo} 不存在,也不属于 ${user}`);
            }

            log.info(`创建私有仓库 ${repo}`);
            gh(["repo", "create", name!, "--private", "--description", "Omarchy configuration synced by omarsync"]);
        }
    } else {
        if (repo === "") {
            repo = "local/omarchy-config";
        }

        if (!validRepoName(repo)) {
            die(`仓库名必须形如 owner/name: ${repo}`);
        }
    }

    const branch = "main";
    const url = process.env["OMARSYNC_ORIGIN"] || `https://github.com/${repo}.git`;
    const mirror = paths.mirrorDir;

    mkdirSync(paths.stateDir, { recursive: true });

    if (isDir(`${mirror}/.git`)) {
        if (gitOut(["-C", mirror, "remote", "get-url", "origin"])) {
            git(["-C", mirror, "remote", "set-url", "origin", url]);
        } else {
            git(["-C", mirror, "remote", "add", "origin", url]);
        }
    } else {
        mkdirSync(mirror, { recursive: true });
        git(["-C", mirror, "init", "-b", branch]);
        git(["-C", mirror, "remote", "add", "origin", url]);

        if (
            git(["-C", mirror, "fetch", "--quiet", "--no-tags", "origin", branch]) &&
            gitOut(["-C", mirror, "rev-parse", "--verify", "--quiet", `refs/remotes/origin/${branch}^{commit}`])
        ) {
            const sha = gitOut(["-C", mirror, "rev-parse", "--verify", `refs/remotes/origin/${branch}^{commit}`])!;

            checkoutPinnedCommit(mirror, sha);
            log.info(`已钉住 ${sha}`);
        } else {
            log.info(`远程分支 ${branch} 是空的`);
        }
    }

    ensureLocalScope(new URL("../..", import.meta.url).pathname);
    ensureIdentity(mirror);
    configSet("REPO", repo);
    configSet("BRANCH", branch);
    log.ok(`已初始化 ${repo} 于 ${mirror}`);

    ensureDotfilesRepo();
    await executeStatus({ json: false, localOnly: true });
}
