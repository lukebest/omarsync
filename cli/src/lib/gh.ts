import { capture, captureAsync, resolveTool, run } from "./exec";
import { die } from "./log";
import { assignments } from "./proxy";

// GitHub CLI 封装(gh 是可选工具,未登录/未安装只影响 GitHub 流程)。

export function ghInstalled(): boolean {
    return resolveTool("gh") !== undefined;
}

function ghBin(): string {
    const bin = resolveTool("gh");

    if (!bin) {
        die("GitHub CLI 未安装。运行: omarchy pkg add github-cli");
    }

    return bin;
}

export function gh(args: readonly string[]): boolean {
    return run(ghBin(), args, assignments());
}

export function ghCapture(args: readonly string[]): { ok: boolean; out: string } {
    const result = capture(ghBin(), args, assignments());

    return { ok: result.code === 0, out: result.stdout };
}

export interface GhAuthInfo {
    readonly installed: boolean;
    readonly loggedIn: boolean;
    readonly user: string;
}

/** 从 `gh auth status` 本地输出解析登录态与用户名,避免每次 status 扫远程 gh api user */
export async function ghAuthInfoAsync(): Promise<GhAuthInfo> {
    const bin = resolveTool("gh");

    if (!bin) {
        return { installed: false, loggedIn: false, user: "" };
    }

    const res = await captureAsync(bin, ["auth", "status"], assignments(), 15_000);

    if (res.code !== 0) {
        return { installed: true, loggedIn: false, user: "" };
    }

    const combined = `${res.stdout}\n${res.stderr}`;
    const match =
        /Logged in to github\.com account\s+([A-Za-z0-9-]+)\b/i.exec(combined) ??
        /account\s+([A-Za-z0-9-]+)\s+\(/i.exec(combined);
    let user = match?.[1] ?? "";

    if (user === "") {
        const apiRes = await captureAsync(bin, ["api", "user", "--jq", ".login"], assignments(), 15_000);

        if (apiRes.code === 0) {
            user = apiRes.stdout.trim();
        }
    }

    return { installed: true, loggedIn: true, user };
}

export function ghLoggedIn(): boolean {
    return ghInstalled() && ghCapture(["auth", "status"]).ok;
}

export function githubUser(): string | undefined {
    if (!ghLoggedIn()) {
        return undefined;
    }

    const { ok, out } = ghCapture(["api", "user", "--jq", ".login"]);
    const user = out.trim();

    return ok && user !== "" ? user : undefined;
}
