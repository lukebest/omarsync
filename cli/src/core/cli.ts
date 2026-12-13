import { commandLineArgs, type OptionDefinition } from "@visulima/command-line-args";
import { bold, cyan, dim } from "@visulima/colorize";

// 基于 @visulima/command-line-args 的极轻量 ESM 命令路由器。
// 替代臃肿的多模块运行时开销,保持冷启动 < 65ms 与单文件打包 < 100 KiB。

export interface CliOption {
    readonly name: string;
    readonly alias?: string;
    readonly type: BooleanConstructor | StringConstructor;
    readonly description: string;
}

export interface CliCommand {
    readonly name: string;
    readonly description: string;
    readonly options?: readonly CliOption[];
    readonly execute: (ctx: { readonly options: Record<string, unknown>; readonly argv: readonly string[] }) => void | Promise<void>;
}

export interface CliApp {
    addCommand(cmd: CliCommand): void;
    run(argv?: readonly string[]): Promise<void>;
}

export function createCli(appName: string, version: string, summary: string): CliApp {
    const commands = new Map<string, CliCommand>();

    function renderGlobalHelp(): string {
        const lines: string[] = [
            `${bold(appName)} ${dim(`v${version}`)}`,
            summary,
            "",
            bold("用法:"),
            `  ${appName} <命令> [选项]`,
            "",
            bold("命令:"),
        ];

        let maxName = 0;

        for (const cmd of commands.values()) {
            if (cmd.name.length > maxName) {
                maxName = cmd.name.length;
            }
        }

        for (const cmd of commands.values()) {
            lines.push(`  ${cyan(cmd.name.padEnd(maxName + 2))}${cmd.description}`);
        }

        lines.push("", bold("全局选项:"), "  -h, --help     显示帮助", "  -V, --version  显示版本号");

        return `${lines.join("\n")}\n`;
    }

    function renderCommandHelp(cmd: CliCommand): string {
        const lines: string[] = [`${bold(`${appName} ${cmd.name}`)}`, cmd.description, "", bold("用法:"), `  ${appName} ${cmd.name}${cmd.options?.length ? " [选项]" : ""}`];

        if (cmd.options && cmd.options.length > 0) {
            lines.push("", bold("选项:"));

            const formatted = cmd.options.map((opt) => ({
                flag: [opt.alias ? `-${opt.alias}` : "", `--${opt.name}`].filter(Boolean).join(", "),
                desc: opt.description,
            }));
            const width = Math.max(...formatted.map((item) => item.flag.length)) + 2;

            for (const item of formatted) {
                lines.push(`  ${cyan(item.flag.padEnd(width))}${item.desc}`);
            }
        }

        lines.push("", `  -h, --help  显示该命令帮助`);

        return `${lines.join("\n")}\n`;
    }

    return {
        addCommand(cmd: CliCommand): void {
            commands.set(cmd.name, cmd);
        },

        async run(argv: readonly string[] = process.argv.slice(2)): Promise<void> {
            const first = argv[0];

            if (!first || first === "-h" || first === "--help") {
                process.stdout.write(renderGlobalHelp());

                return;
            }

            if (first === "-V" || first === "--version") {
                process.stdout.write(`${appName} ${version}\n`);

                return;
            }

            if (first === "help") {
                const target = argv[1] ? commands.get(argv[1]) : undefined;

                process.stdout.write(target ? renderCommandHelp(target) : renderGlobalHelp());

                return;
            }

            const cmd = commands.get(first);

            if (!cmd) {
                process.stderr.write(`omarsync: 未知命令 '${first}'。运行 omarsync --help 查看可用命令。\n`);
                process.exitCode = 1;

                return;
            }

            const rest = argv.slice(1);

            if (rest.includes("-h") || rest.includes("--help")) {
                process.stdout.write(renderCommandHelp(cmd));

                return;
            }

            const defs: OptionDefinition[] = (cmd.options ?? []).map((opt) => ({
                name: opt.name,
                alias: opt.alias,
                type: opt.type,
            }));

            let parsed: Record<string, unknown>;

            try {
                parsed = commandLineArgs(defs, { argv: [...rest] }) as Record<string, unknown>;
            } catch (error) {
                const msg = error instanceof Error ? error.message : String(error);

                process.stderr.write(`omarsync ${cmd.name}: 参数错误 — ${msg}\n`);
                process.exitCode = 1;

                return;
            }

            await cmd.execute({ options: parsed, argv: rest });
        },
    };
}
