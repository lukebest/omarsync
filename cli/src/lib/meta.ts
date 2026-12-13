import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";

import { exists, isDir, isLink, realpath } from "./exec";
import { gitOutAsync } from "./git";
import { readTextFile } from "./log";
import { discardRemoteScope } from "./omarchy";
import { exportHooks, hooksSourceDir, listHooks } from "./hooks";
import { collectPackagesAsync, exportPackages } from "./packages";
import { collectPluginsSnapshotAsync, directoryContentHash, exportPlugins } from "./plugins";
import { hostnameSafe, iso8601 } from "./util";

// 元数据导出与内存级脏检测(零 mktemp / rsync / diff / cmp 外部进程)。

const HOME = homedir();

export function readCurrentState(): { themeName: string; background: string } {
    const state = `${HOME}/.local/state/omarchy/current`;
    const themeName = readTextFile(`${state}/theme.name`) ?? "";

    let record = "";
    const bg = `${state}/background`;
    const target = isLink(bg) || exists(bg) ? realpath(bg) : undefined;
    const base = `${HOME}/.config/omarchy/backgrounds`;

    if (target?.startsWith(`${base}/`)) {
        record = `rel:${target.slice(base.length + 1)}`;
    } else if (target) {
        record = `abs:${target}`;
    }

    return { themeName, background: `${record}\n` };
}

export function exportCurrent(dest: string): void {
    const { themeName, background } = readCurrentState();

    mkdirSync(`${dest}/current`, { recursive: true });
    writeFileSync(`${dest}/current/theme.name`, themeName);
    writeFileSync(`${dest}/current/background`, background);
}

export function writeMeta(dest: string, miseHead: string | undefined): void {
    let version = "unknown";
    const vf = `${process.env["OMARCHY_PATH"] ?? "/usr/share/omarchy"}/version`;
    const v = readTextFile(vf);

    if (v) {
        version = v.replaceAll(/\s+/g, "");
    }

    const data = {
        schemaVersion: 2,
        host: hostnameSafe(),
        omarchyVersion: version,
        pushedAt: iso8601(),
        miseHead: miseHead ?? null,
    };

    writeFileSync(`${dest}/omarsync.json`, `${JSON.stringify(data)}\n`);
}

export function collectInto(dest: string, miseHead: string | undefined): void {
    discardRemoteScope(dest);
    exportCurrent(dest);
    exportPackages(dest);
    exportPlugins(dest, "apply");
    exportHooks(dest);
    writeMeta(dest, miseHead);
}

/** 检测 post-apply hooks 相对镜像是否变动 */
function hooksDiffer(mirror: string): boolean {
    const srcDir = hooksSourceDir();
    const localNames = isDir(srcDir)
        ? readdirSync(srcDir, { withFileTypes: true })
              .filter((e) => e.isFile() && /^[A-Za-z0-9._-]+$/.test(e.name))
              .map((e) => e.name)
              .sort()
        : [];
    const mirrorNames = listHooks(mirror);

    if (localNames.length !== mirrorNames.length) {
        return true;
    }

    for (let i = 0; i < localNames.length; i++) {
        const name = localNames[i]!;

        if (name !== mirrorNames[i]) {
            return true;
        }

        if ((readTextFile(`${srcDir}/${name}`) ?? "") !== (readTextFile(`${mirror}/hooks/post-apply.d/${name}`) ?? "")) {
            return true;
        }
    }

    return false;
}

/** 内存级并发检查镜像是否脏(零临时目录与子进程 diff) */
export async function mirrorDirtyDetailAsync(mirror: string): Promise<{ dirty: boolean; reasons: string[] }> {
    const reasons: string[] = [];

    const current = readCurrentState();
    const [packages, pluginsSnap, gitStatus] = await Promise.all([
        collectPackagesAsync(),
        collectPluginsSnapshotAsync(),
        gitOutAsync(["-C", mirror, "status", "--porcelain"]),
    ]);

    if (
        (readTextFile(`${mirror}/current/theme.name`) ?? "") !== current.themeName ||
        (readTextFile(`${mirror}/current/background`) ?? "") !== current.background
    ) {
        reasons.push("theme");
    }

    if (
        (readTextFile(`${mirror}/packages/pacman.txt`) ?? "") !== packages.pacmanTxt ||
        (readTextFile(`${mirror}/packages/aur.txt`) ?? "") !== packages.aurTxt ||
        (readTextFile(`${mirror}/packages/flatpak.txt`) ?? "") !== packages.flatpakTxt
    ) {
        reasons.push("packages");
    }

    if (pluginsSnap.known) {
        let pluginsChanged = (readTextFile(`${mirror}/plugins.json`) ?? "") !== pluginsSnap.pluginsJson;

        if (!pluginsChanged) {
            const mirrorLocalDir = `${mirror}/plugins-local`;
            const mirrorLocalIds = isDir(mirrorLocalDir)
                ? readdirSync(mirrorLocalDir, { withFileTypes: true })
                      .filter((e) => e.isDirectory())
                      .map((e) => e.name)
                      .sort()
                : [];
            const localIds = [...pluginsSnap.localHashes.keys()].sort();

            if (mirrorLocalIds.length !== localIds.length) {
                pluginsChanged = true;
            } else {
                for (let i = 0; i < localIds.length; i++) {
                    const id = localIds[i]!;

                    if (id !== mirrorLocalIds[i] || directoryContentHash(`${mirrorLocalDir}/${id}`) !== pluginsSnap.localHashes.get(id)) {
                        pluginsChanged = true;
                        break;
                    }
                }
            }
        }

        if (pluginsChanged) {
            reasons.push("plugins");
        }
    }

    if (hooksDiffer(mirror)) {
        reasons.push("hooks");
    }

    if (gitStatus && /\S/.test(gitStatus)) {
        reasons.push("mirror");
    }

    return { dirty: reasons.length > 0, reasons };
}

export async function mirrorDirty(mirror: string): Promise<boolean> {
    const { dirty } = await mirrorDirtyDetailAsync(mirror);

    return dirty;
}
