#!/usr/bin/env node
// 端砚皮肤管理器 - 还原工具: 用 app.asar.bak 恢复原版
// 用法: node unpatch.mjs [--app-dir <路径>]
// 注意: 若端砚已自动更新, app.asar.bak 是旧版本, 还原会导致版本回退——
//       此时无需还原, 直接重跑 patch.mjs 即可(会重新备份新版原样文件? 不会, 见 README)。
import { spawnSync } from "node:child_process";
import { existsSync, copyFileSync, statSync, unlinkSync, renameSync } from "node:fs";
import { join, resolve } from "node:path";
import { locateAppDir } from "./app-locator.mjs";

const args = process.argv.slice(2);
const i = args.indexOf("--app-dir");
const LOCATED = locateAppDir(i >= 0 ? args[i + 1] : undefined);
const APP_DIR = LOCATED.dir || resolve(i >= 0 ? args[i + 1] : ".");
const ASAR = join(APP_DIR, "resources", "app.asar");
const BAK = ASAR + ".bak";

const die = (m) => { console.error(`[unpatch][错误] ${m}`); process.exit(1); };

if (!LOCATED.found) die("未找到端砚安装目录, 可用 --app-dir 指定。");

if (!existsSync(BAK)) die("未找到备份 app.asar.bak, 无法还原。");
if (!existsSync(ASAR)) die("未找到 app.asar, 安装可能已损坏。");

const r = spawnSync("powershell", [
  "-NoProfile", "-Command",
  "if (Get-Process -Name inkstone -ErrorAction SilentlyContinue) { 'RUNNING' } else { 'STOPPED' }",
], { encoding: "utf8" });
if ((r.stdout || "").trim() !== "STOPPED") {
  die("端砚正在运行, 请先完全退出端砚(包括托盘图标)后重试。");
}

const bakTime = statSync(BAK).mtimeMs;
const curTime = statSync(ASAR).mtimeMs;
if (curTime > bakTime + 60_000) {
  console.warn(`[unpatch][警告] 当前 app.asar 比备份新 (备份 ${new Date(bakTime).toLocaleString()}, 当前 ${new Date(curTime).toLocaleString()})。`);
  console.warn("[unpatch][警告] 这通常意味着端砚已自动更新。还原旧备份会回退版本; 若只是想去掉皮肤注入, 无需还原(更新已覆盖注入), 也可删除备份文件。");
  console.warn("[unpatch][警告] 30 秒内按 Ctrl+C 可取消, 否则将继续还原。");
  const start = Date.now();
  while (Date.now() - start < 30_000) { /* 等待窗口期 */ }
}

unlinkSync(ASAR);
copyFileSync(BAK, ASAR + ".restoring");
renameSync(ASAR + ".restoring", ASAR);
console.log(`[unpatch] 已用备份还原 app.asar (${statSync(ASAR).size} 字节)。`);
console.log("[unpatch] 提示: 备份文件已保留; 确认端砚正常后可手动删除 app.asar.bak。");
