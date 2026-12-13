import { gitCapture } from "../lib/git";
import { isDir, isFile, resolveTool } from "../lib/exec";
import { ghInstalled, ghLoggedIn, githubUser } from "../lib/gh";
import { log, readTextFile } from "../lib/log";
import * as mise from "../lib/mise";
import { dotBranch, dotOriginUrl } from "../lib/omarchy";
import { configGet, paths } from "../lib/paths";
import { dedicatedSigningKey, privateKeyPub, trustedKeyCount } from "../lib/trust";

// doctor:全面依赖与同步健康体检,每项异常均给出可执行修复指令。

export function executeDoctor(): number {
    let issues = 0;

    log.section("基础工具链");

    for (const tool of ["git", "rsync", "node", "mise", "ssh-keygen"]) {
        if (resolveTool(tool)) {
            log.ok(`tool ${tool}`);
        } else {
            log.warn(`missing ${tool}${tool === "mise" ? " → 运行: omarchy pkg add mise" : ""}`);
            issues++;
        }
    }

    if (ghInstalled()) {
        if (ghLoggedIn()) {
            log.ok(`gh (${githubUser() ?? "?"})`);
        } else {
            log.warn("gh 已安装但未登录 → 运行: omarsync login");
            issues++;
        }
    } else {
        log.warn("missing gh → 运行: omarchy pkg add github-cli");
        issues++;
    }

    log.section("签名与信任链");

    const configuredKey = configGet("SIGNING_KEY", readTextFile);
    const home = process.env["HOME"] ?? "";
    const candidateKey = configuredKey ?? (privateKeyPub(`${home}/.ssh/id_ed25519`) ? `${home}/.ssh/id_ed25519` : dedicatedSigningKey());

    if (privateKeyPub(candidateKey)) {
        log.ok(`签名私钥可用 (${candidateKey})`);
    } else {
        log.warn("本机尚未准备免密签名私钥(首次 push 时会自动生成 ~/.config/omarsync/signing_key)");
    }

    const keys = trustedKeyCount();

    if (keys > 0) {
        log.ok(`trusted-keys 已登记 ${keys} 把公钥 (${paths.trustedKeysFile})`);
    } else {
        log.warn("trusted-keys 为空(新机首次 apply 时会自动提示信任签名者)");
    }

    log.section("仓库与 mise dot");

    if (isFile(paths.scopeFile)) {
        log.ok(`scope 文件存在 (${paths.scopeFile})`);
    } else {
        log.warn("scope 文件缺失 → 运行: omarsync scope-path");
        issues++;
    }

    if (mise.available()) {
        const st = mise.status();

        if (st) {
            log.ok("mise dot 工作正常");
        } else {
            log.warn("mise dot 不工作 → 检查 `mise dot status`");
            issues++;
        }

        if (mise.originConnected(st)) {
            const url = mise.originUrl(st);
            const branch = mise.originBranch(st) || dotBranch();

            log.ok(`mise dot origin 已连接 (${url} @ ${branch})`);

            const remoteOk = gitCapture(["ls-remote", "--exit-code", "--heads", dotOriginUrl() || url, branch]).ok;

            if (remoteOk) {
                log.ok(`远端 ${branch} 分支存在`);
            } else {
                log.warn(`远端尚未创建 ${branch} 分支 → 首次 omarsync push 会自动创建`);
            }
        } else {
            log.warn("mise dot origin 未连接 → 运行: omarsync init");
            issues++;
        }

        const conflicts = mise.conflictPaths(st);

        if (conflicts.length > 0) {
            log.warn(`检测到 ${conflicts.length} 个未解决冲突: ${conflicts.join(", ")} → 运行: omarsync conflicts`);
            issues++;
        } else {
            log.ok("无 mise 同步冲突");
        }
    }

    if (isDir(`${paths.mirrorDir}/.git`)) {
        const repo = configGet("REPO", readTextFile) ?? "";
        const branch = configGet("BRANCH", readTextFile) ?? "main";

        log.ok(`镜像就绪 ${paths.mirrorDir} (${repo} ${branch})`);
    } else {
        log.warn("镜像未初始化 → 运行: omarsync init");
        issues++;
    }

    return issues > 0 ? 1 : 0;
}
