import { isDir } from "../lib/exec";
import { ghInstalled, ghLoggedIn } from "../lib/gh";
import { gitOut } from "../lib/git";
import { die, log } from "../lib/log";
import * as mise from "../lib/mise";
import { omarchy } from "../lib/omarchy";
import { paths } from "../lib/paths";
import { stdinIsTty } from "../lib/util";
import { ensureDotfilesRepo, executeInit } from "./init";
import { executeLogin } from "./login";
import { executeStatus } from "./status";

// setup:一键装机引导——装依赖、登录 GitHub、初始化,最后提示 push 还是 apply。

export async function executeSetup(): Promise<void> {
    if (!stdinIsTty()) {
        die("setup 需要终端。运行: omarsync setup");
    }

    if (!mise.available()) {
        log.info("安装 mise");

        if (!omarchy(["pkg", "add", "mise"])) {
            die("安装 mise 失败");
        }
    }

    if (!ghInstalled()) {
        log.info("安装 GitHub CLI");

        if (!omarchy(["pkg", "add", "github-cli"])) {
            die("安装 github-cli 失败");
        }
    }

    if (!ghLoggedIn()) {
        executeLogin();
    }

    if (!isDir(`${paths.mirrorDir}/.git`)) {
        await executeInit(undefined);
    } else {
        ensureDotfilesRepo();
        await executeStatus({ json: false, localOnly: true });
    }

    const sha = gitOut(["-C", paths.mirrorDir, "rev-parse", "--verify", "--quiet", "refs/remotes/origin/main^{commit}"]);

    if (sha) {
        log.ok(`仓库已有 commit ${sha}`);
        log.info("下一步: 运行 omarsync apply 或在面板点 apply(先审阅再应用)");
    } else {
        log.ok("仓库已就绪(空仓库)");
        log.info("下一步: 运行 omarsync push 或在面板点 push 上传本机配置");
    }
}
