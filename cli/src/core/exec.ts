import { spawn, spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, lstatSync, mkdtempSync, realpathSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// 可信子进程封装:只从固定系统目录解析工具(带进程内缓存),
// 同时提供同步与异步(Promise.all 并发)调用原语。

const TRUSTED_DIRS = ["/usr/bin", "/bin", "/usr/sbin", "/usr/share/omarchy/bin"];
const toolCache = new Map<string, string | undefined>();

/** 解析工具到可信目录下的真实路径;带缓存以消除重复 stat/access */
export function resolveTool(name: string): string | undefined {
    if (toolCache.has(name)) {
        return toolCache.get(name);
    }

    let resolved: string | undefined;

    for (const dir of TRUSTED_DIRS) {
        const candidate = join(dir, name);

        try {
            if (statSync(candidate).isFile()) {
                accessSync(candidate, constants.X_OK);
                resolved = candidate;
                break;
            }
        } catch {
            // 不存在或不可执行,试下一个目录
        }
    }

    toolCache.set(name, resolved);

    return resolved;
}

export interface ExecResult {
    readonly code: number;
    readonly stdout: string;
    readonly stderr: string;
}

function commandEnv(extra: readonly string[]): Record<string, string> {
    const base: Record<string, string> = {
        HOME: process.env["HOME"] ?? "",
        PATH: TRUSTED_DIRS.join(":"),
        LANG: "C.UTF-8",
    };

    for (const entry of extra) {
        const eq = entry.indexOf("=");

        if (eq > 0) {
            base[entry.slice(0, eq)] = entry.slice(eq + 1);
        }
    }

    return base;
}

/** 同步执行并捕获输出 */
export function capture(binary: string, args: readonly string[], env: readonly string[] = []): ExecResult {
    const result = spawnSync(binary, [...args], {
        env: commandEnv(env),
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
    });

    return {
        code: result.status ?? 1,
        stdout: result.stdout ?? "",
        stderr: result.stderr ?? "",
    };
}

/** 异步执行并捕获输出(用于 Promise.all 并发加速) */
export function captureAsync(
    binary: string,
    args: readonly string[],
    env: readonly string[] = [],
    timeoutMs = 120_000,
): Promise<ExecResult> {
    return new Promise((resolve) => {
        const child = spawn(binary, [...args], {
            env: commandEnv(env),
            stdio: ["ignore", "pipe", "pipe"],
        });

        const stdoutChunks: Buffer[] = [];
        const stderrChunks: Buffer[] = [];
        let totalBytes = 0;
        const maxBytes = 64 * 1024 * 1024;
        let finished = false;

        const timer =
            timeoutMs > 0
                ? setTimeout(() => {
                      if (!finished) {
                          finished = true;
                          child.kill("SIGKILL");
                          resolve({
                              code: 124,
                              stdout: Buffer.concat(stdoutChunks).toString("utf8"),
                              stderr: `${Buffer.concat(stderrChunks).toString("utf8")}\nomarsync: command timed out`,
                          });
                      }
                  }, timeoutMs)
                : undefined;

        child.stdout.on("data", (chunk: Buffer) => {
            if (totalBytes + chunk.length <= maxBytes) {
                stdoutChunks.push(chunk);
                totalBytes += chunk.length;
            }
        });

        child.stderr.on("data", (chunk: Buffer) => {
            if (totalBytes + chunk.length <= maxBytes) {
                stderrChunks.push(chunk);
                totalBytes += chunk.length;
            }
        });

        child.on("error", (err) => {
            if (timer) clearTimeout(timer);
            if (!finished) {
                finished = true;
                resolve({ code: 1, stdout: "", stderr: err.message });
            }
        });

        child.on("close", (code) => {
            if (timer) clearTimeout(timer);
            if (!finished) {
                finished = true;
                resolve({
                    code: code ?? 1,
                    stdout: Buffer.concat(stdoutChunks).toString("utf8"),
                    stderr: Buffer.concat(stderrChunks).toString("utf8"),
                });
            }
        });
    });
}

/** 同步执行并把输出透传到终端 */
export function run(binary: string, args: readonly string[], extra?: readonly string[]): boolean {
    const result = spawnSync(binary, [...args], {
        stdio: "inherit",
        env: extra === undefined ? process.env : commandEnv(extra),
    });

    return result.status === 0;
}

export function isFile(path: string): boolean {
    try {
        return statSync(path).isFile();
    } catch {
        return false;
    }
}

export function isDir(path: string): boolean {
    try {
        return statSync(path).isDirectory();
    } catch {
        return false;
    }
}

export function exists(path: string): boolean {
    return existsSync(path);
}

export function isLink(path: string): boolean {
    try {
        return lstatSync(path).isSymbolicLink();
    } catch {
        return false;
    }
}

export function realpath(path: string): string | undefined {
    try {
        return realpathSync(path);
    } catch {
        return undefined;
    }
}

export function mktempDir(): string {
    return mkdtempSync(join(tmpdir(), "omarsync-"));
}

export function rmrf(path: string): void {
    try {
        rmSync(path, { force: true, recursive: true });
    } catch {
        // 忽略
    }
}
