#!/usr/bin/env node
import { createCli } from "./core/cli";
import { die } from "./core/log";
import { executeApply } from "./commands/apply";
import { executeConflicts } from "./commands/conflicts";
import { executeDoctor } from "./commands/doctor";
import { executeInit } from "./commands/init";
import { executeLogin } from "./commands/login";
import { executeMigrate } from "./commands/migrate";
import { executePull } from "./commands/pull";
import { executePush } from "./commands/push";
import { executeSetup } from "./commands/setup";
import { executeStatus } from "./commands/status";
import { executeSync } from "./commands/sync";
import { paths } from "./lib/paths";
import { ensureLocalScope } from "./lib/scope";
import { cmdTrustKey } from "./lib/trust";

// omarsync CLI v2.1.2 (全 ESM + Visulima 轻量组件 + 并发异步引擎)
// 核心思想:track 模式点对点配置同步;推之前先审阅确认;拉之后先审阅再应用;本机保留决定权。

const cli = createCli("omarsync", "2.1.2", "Omarchy 多机配置点对点同步工具(推前存检查点,拉后先审阅再应用)");

cli.addCommand({
    name: "status",
    description: "显示同步状态(支持 --json 与 --local 秒级本地扫描)",
    options: [
        {
            name: "json",
            type: Boolean,
            description: "以 JSON 输出(供状态栏面板读取)",
        },
        {
            name: "local",
            type: Boolean,
            description: "仅检测本机状态(不联网拉取远端,毫秒级返回)",
        },
    ],
    execute: async ({ options }) => {
        await executeStatus({
            json: options["json"] === true,
            localOnly: options["local"] === true,
        });
    },
});

cli.addCommand({
    name: "sync",
    description: "智能同步向导(自动识别 setup / 冲突 / apply / push 并保留审阅确认)",
    execute: async () => {
        await executeSync();
    },
});

cli.addCommand({
    name: "doctor",
    description: "环境体检(依赖、签名密钥、trusted-keys、dotfiles 分支与冲突)",
    execute: () => {
        process.exitCode = executeDoctor();
    },
});

cli.addCommand({
    name: "pull",
    description: "只抓取远程快照;可信签名的提交才钉住,不写任何活文件(下一步用 apply 审阅)",
    execute: () => {
        executePull();
    },
});

cli.addCommand({
    name: "push",
    description: "先展示元数据与文件 diff,确认后先发布 dotfiles 再签名推送 main",
    options: [
        {
            name: "yes",
            type: Boolean,
            description: "跳过发布确认(供面板自动推送使用,不弹编辑器)",
        },
        {
            name: "notify",
            type: Boolean,
            description: "推送完成后弹出桌面通知",
        },
    ],
    execute: async ({ options }) => {
        if (options["notify"] === true) {
            process.env["OMARSYNC_NOTIFY"] = "1";
        }

        await executePush(options["yes"] === true);
    },
});

cli.addCommand({
    name: "login",
    description: "登录 GitHub(浏览器流程)",
    execute: () => {
        executeLogin();
    },
});

cli.addCommand({
    name: "init",
    description: "初始化:创建/连接元数据仓库,并把 mise 连到同一仓库的 dotfiles 分支",
    options: [
        {
            name: "repo",
            type: String,
            description: "仓库名,形如 owner/name(默认 <你>/omarchy-config)",
        },
    ],
    execute: async ({ options }) => {
        await executeInit(typeof options["repo"] === "string" ? options["repo"] : undefined);
    },
});

cli.addCommand({
    name: "setup",
    description: "一键装机引导:装依赖、登录 GitHub、初始化仓库",
    execute: async () => {
        await executeSetup();
    },
});

cli.addCommand({
    name: "migrate",
    description: "老格式迁移:当前提交须已可信签名,确认剩余文件后才删除 home/ 并签名推送",
    execute: async () => {
        await executeMigrate();
    },
});

cli.addCommand({
    name: "apply",
    description: "审阅自上次应用以来的全部更改,确认后才写入(终端可省略 --commit 自动选最新)。签名者未受信任或 --no-exec 时只恢复惰性数据,不写编辑器/shell 启动代码,且不重载桌面",
    options: [
        {
            name: "commit",
            type: String,
            description: "你审阅过的 40 位 commit sha(非交互必填)",
        },
        {
            name: "no-packages",
            type: Boolean,
            description: "跳过官方包安装",
        },
        {
            name: "no-exec",
            type: Boolean,
            description: "只恢复惰性数据,不写编辑器/shell 启动代码,不重载桌面,不装插件、不跑钩子",
        },
        {
            name: "trust-signer",
            type: Boolean,
            description: "信任这个 commit 的签名者(免确认)",
        },
        {
            name: "force",
            type: Boolean,
            description: "跳过签名检查,只应用配置(插件与 hooks 关闭)",
        },
    ],
    execute: async ({ options }) => {
        await executeApply({
            commit: typeof options["commit"] === "string" ? options["commit"] : undefined,
            noPackages: options["no-packages"] === true,
            noExec: options["no-exec"] === true,
            trustSigner: options["trust-signer"] === true,
            force: options["force"] === true,
        });
    },
});

cli.addCommand({
    name: "conflicts",
    description: "列出 mise dot 同步冲突并提供交互解决(编辑器打开/采用远程/保留本机)",
    execute: async () => {
        await executeConflicts();
    },
});

cli.addCommand({
    name: "trust-key",
    description: "把一把 ssh 公钥加入信任名单(可附私钥作为签名密钥)",
    options: [
        {
            name: "pubkey",
            type: String,
            description: "ssh 公钥文件路径(必填)",
        },
        {
            name: "privkey",
            type: String,
            description: "对应私钥路径(可选)",
        },
    ],
    execute: ({ options }) => {
        cmdTrustKey(
            typeof options["pubkey"] === "string" ? options["pubkey"] : undefined,
            typeof options["privkey"] === "string" ? options["privkey"] : undefined,
        );
    },
});

cli.addCommand({
    name: "scope-path",
    description: "打印本机 scope 文件路径(不存在则从示例复制一份)",
    execute: () => {
        const root = new URL("../..", import.meta.url).pathname;

        try {
            ensureLocalScope(root);
        } catch {
            die(`scope 示例不存在: ${root}/omarsync.scope.example`);
        }

        process.stdout.write(`${paths.scopeFile}\n`);
    },
});

await cli.run();
