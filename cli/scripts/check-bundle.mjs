import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

// 插件市场扫描拒绝超过 512 KiB 或包含超长单行的源文件
const MAX_FILE_BYTES = 512 * 1024;
const MAX_LINE_BYTES = 16 * 1024;
const dist = fileURLToPath(new URL("../dist/", import.meta.url));

function walkJs(dir) {
    const out = [];

    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);

        if (entry.isDirectory()) {
            out.push(...walkJs(full));
        } else if (entry.name.endsWith(".js")) {
            out.push(full);
        }
    }

    return out;
}

const files = walkJs(dist);

if (files.length === 0) {
    throw new Error("dist 中没有生成任何 .js 文件");
}

for (const file of files) {
    const size = statSync(file).size;

    if (size > MAX_FILE_BYTES) {
        throw new Error(`${file} 体积过大: ${size} 字节 (上限 ${MAX_FILE_BYTES})`);
    }

    const content = readFileSync(file, "utf8");

    for (const line of content.split("\n")) {
        const bytes = Buffer.byteLength(line);

        if (bytes > MAX_LINE_BYTES) {
            throw new Error(`${file} 存在过长单行: ${bytes} 字节 (上限 ${MAX_LINE_BYTES})`);
        }
    }
}
