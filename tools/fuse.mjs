#!/usr/bin/env node
// 端砚 0.2.15+ 开启了 Electron 的 asar 完整性校验(熔断丝第 4 位),
// 修改过的 app.asar 会被拒绝加载。本工具在 inkstone.exe 内把该位关闭/恢复。
// 用法:
//   node tools/fuse.mjs            关闭 asar 完整性校验 (打补丁前执行一次)
//   node tools/fuse.mjs --restore  恢复为端砚默认值 (开启)
// 原理: Electron 熔断丝格式 = 哨兵串(32B) + 版本(1B) + 熔断数(1B) + 每位一字节
//   0x31='1' 开启, 0x30='0' 关闭, 0x00=移除
import { readFileSync, writeFileSync, openSync, readSync, writeSync, closeSync, statSync } from "node:fs";
import { join } from "node:path";

const RESTORE = process.argv.includes("--restore");
const SENT = Buffer.from("dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX");
const FUSE_EMBEDDED_ASAR_INTEGRITY = 4; // FuseV1Options 顺序
const EXE = "inkstone.exe";

import { locateAppDir, activeAppDir } from "./app-locator.mjs";
const located = locateAppDir(process.argv.find((a) => a === "--app-dir") ? process.argv[process.argv.indexOf("--app-dir") + 1] : undefined);
if (!located.found) { console.error("[fuse][失败] 未找到端砚安装目录"); process.exit(1); }
const ACTIVE = activeAppDir(located.dir);
const exePath = join(ACTIVE.active, EXE);
if (ACTIVE.layout === "launcher") console.log(`[fuse] 活动 exe: ${exePath}`);

const buf = readFileSync(exePath);
const i = buf.indexOf(SENT);
if (i < 0) { console.error("[fuse][失败] exe 内未找到熔断丝哨兵, 该版本可能改用了其他机制"); process.exit(1); }
const version = buf[i + 32];
const count = buf[i + 33];
if (version !== 1 || count < FUSE_EMBEDDED_ASAR_INTEGRITY + 1) {
  console.error(`[fuse][失败] 熔断丝布局不符合预期 (version=${version}, count=${count}), 不做修改`);
  process.exit(1);
}
const byteOffset = i + 34 + FUSE_EMBEDDED_ASAR_INTEGRITY;
const cur = buf[byteOffset];
const want = RESTORE ? 0x31 : 0x30;
const name = cur === 0x31 ? "开启" : cur === 0x30 ? "关闭" : `未知值 0x${cur.toString(16)}`;

if (cur === want) {
  console.log(`[fuse] asar 完整性校验已是目标状态 (${RESTORE ? "开启" : "关闭"}), 无需修改`);
  process.exit(0);
}
if (cur !== 0x31 && cur !== 0x30) {
  console.error(`[fuse][失败] 目标位是异常值 0x${cur.toString(16)}, 不做修改 (布局可能已变化)`);
  process.exit(1);
}

// 单字节原位写入
const fd = openSync(exePath, "r+");
const one = Buffer.from([want]);
const written = writeSync(fd, one, 0, 1, byteOffset);
closeSync(fd);
if (written !== 1) { console.error("[fuse][失败] 写入失败"); process.exit(1); }

console.log(`[fuse] 完成: asar 完整性校验 ${name} -> ${RESTORE ? "开启" : "关闭"} (exe 偏移 ${byteOffset}, 原值 0x${cur.toString(16)})`);
console.log("[fuse] 端砚下次自动更新会替换 inkstone.exe, 届时重新运行本工具或一键修复即可。");
