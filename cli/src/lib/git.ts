import { capture, captureAsync, resolveTool, run } from "./exec";
import { die } from "./log";
import { assignments } from "./proxy";

// git 包装:禁用 hooks,指定 ssh-keygen 作为签名程序(支持同步与异步并发)。

function gitBin(): string {
    const bin = resolveTool("git");

    if (!bin) {
        die("git 不可用");
    }

    return bin;
}

function baseArgs(): string[] {
    const keygen = resolveTool("ssh-keygen");

    if (!keygen) {
        die("ssh-keygen 不可用");
    }

    return ["-c", "core.hooksPath=/dev/null", "-c", `gpg.ssh.program=${keygen}`];
}

export function git(args: readonly string[]): boolean {
    return run(gitBin(), [...baseArgs(), ...args], assignments());
}

export function gitCapture(args: readonly string[]): { ok: boolean; code: number; out: string; err: string } {
    const result = capture(gitBin(), [...baseArgs(), ...args], assignments());

    return { ok: result.code === 0, code: result.code, out: result.stdout, err: result.stderr };
}

export async function gitCaptureAsync(
    args: readonly string[],
    timeoutMs = 60_000,
): Promise<{ ok: boolean; code: number; out: string; err: string }> {
    const result = await captureAsync(gitBin(), [...baseArgs(), ...args], assignments(), timeoutMs);

    return { ok: result.code === 0, code: result.code, out: result.stdout, err: result.stderr };
}

export function gitOut(args: readonly string[]): string | undefined {
    const { ok, out } = gitCapture(args);

    return ok ? out.trimEnd() : undefined;
}

export async function gitOutAsync(args: readonly string[], timeoutMs = 60_000): Promise<string | undefined> {
    const { ok, out } = await gitCaptureAsync(args, timeoutMs);

    return ok ? out.trimEnd() : undefined;
}
