import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

// mtime-keyed 原子 JSON 缓存(写入同目录临时文件后 rename,避免读写竞争损坏)

export function pathMtimeKey(targetPath: string): string {
    try {
        const st = statSync(targetPath, { bigint: true });

        return `${st.mtimeNs}`;
    } catch {
        return "missing";
    }
}

export function readJsonCache<T>(cacheFile: string): T | undefined {
    try {
        return JSON.parse(readFileSync(cacheFile, "utf8")) as T;
    } catch {
        return undefined;
    }
}

export function writeJsonCache(cacheFile: string, data: unknown): void {
    try {
        mkdirSync(dirname(cacheFile), { recursive: true });

        const tmp = `${cacheFile}.tmp.${process.pid}`;

        writeFileSync(tmp, `${JSON.stringify(data)}\n`);
        renameSync(tmp, cacheFile);
    } catch {
        // 缓存写入失败不影响业务主流程
    }
}
